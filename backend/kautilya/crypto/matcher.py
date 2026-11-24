"""Crypto off-ramp tracing and virtual asset service provider (VASP) watchlist matching.

Matches outbound bank transfers terminating at crypto exchange deposit gateways,
P2P escrow accounts, and OTC desks. Attaches wallet addresses, exchange labels,
and risk indicators to graph nodes and alert dossiers.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional
import networkx as nx
from pydantic import BaseModel, Field

DEFAULT_WATCHLIST_PATH = Path(__file__).resolve().parent / "watchlist.json"


class CryptoMatch(BaseModel):
    """Result of matching an account against the crypto off-ramp watchlist."""

    account_id: str
    matched: bool
    exchange_name: Optional[str] = None
    wallet_address: Optional[str] = None
    asset: Optional[str] = None
    category: Optional[str] = None
    risk_level: Optional[str] = None
    notes: Optional[str] = None


class CryptoWatchlist:
    """Watchlist matcher for identifying crypto exchange off-ramps."""

    def __init__(self, watchlist_path: Optional[Path] = None) -> None:
        self.path = Path(watchlist_path or DEFAULT_WATCHLIST_PATH)
        self.is_synthetic: bool = True
        self.entries: Dict[str, Dict[str, Any]] = {}
        self._load()

    def _load(self) -> None:
        """Load watchlist entries from JSON."""
        if not self.path.exists():
            return
        with open(self.path, "r", encoding="utf-8") as f:
            data = json.load(f)
            self.is_synthetic = data.get("is_synthetic", True)
            for item in data.get("entries", []):
                aid = item.get("account_id")
                if aid:
                    self.entries[aid] = item

    def match_account(self, account_id: str) -> CryptoMatch:
        """Check whether an account is a known crypto exchange or VASP gateway."""
        entry = self.entries.get(account_id)
        if entry:
            return CryptoMatch(
                account_id=account_id,
                matched=True,
                exchange_name=entry.get("exchange_name"),
                wallet_address=entry.get("wallet_address"),
                asset=entry.get("asset"),
                category=entry.get("category"),
                risk_level=entry.get("risk_level", "HIGH"),
                notes=entry.get("notes"),
            )
        return CryptoMatch(
            account_id=account_id,
            matched=False,
        )

    def match_accounts(self, account_ids: List[str]) -> Dict[str, CryptoMatch]:
        """Match multiple accounts, returning map of account_id -> CryptoMatch."""
        return {aid: self.match_account(aid) for aid in account_ids}

    def enrich_graph(self, G: nx.DiGraph) -> None:
        """Attach crypto off-ramp metadata directly to matching nodes in G in-place."""
        for node in G.nodes():
            match = self.match_account(node)
            if match.matched:
                G.nodes[node]["is_crypto_offramp"] = True
                G.nodes[node]["exchange_name"] = match.exchange_name
                G.nodes[node]["wallet_address"] = match.wallet_address
                G.nodes[node]["asset"] = match.asset
                G.nodes[node]["risk_level"] = match.risk_level
            else:
                G.nodes[node]["is_crypto_offramp"] = False

    def enrich_alerts(self, alerts: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Enrich alert objects with crypto off-ramp information."""
        enriched = []
        for alert in alerts:
            aid = alert.get("account_id", "")
            match = self.match_account(aid)
            item = dict(alert)
            if match.matched:
                item["crypto_offramp"] = {
                    "matched": True,
                    "exchange_name": match.exchange_name,
                    "wallet_address": match.wallet_address,
                    "asset": match.asset,
                    "risk_level": match.risk_level,
                }
            else:
                item["crypto_offramp"] = {"matched": False}
            enriched.append(item)
        return enriched

    def generate_str_snippet(self, account_id: str, amount_inr: int) -> Optional[str]:
        """Generate a Suspicious Transaction Report (STR) crypto off-ramp narrative clause."""
        match = self.match_account(account_id)
        if not match.matched:
            return None
        return (
            f"Terminal fund dissipation detected: Outbound transfer of INR {amount_inr:,} "
            f"credited to known Virtual Asset Service Provider (VASP) off-ramp '{match.exchange_name}' "
            f"(Target Wallet: {match.wallet_address}, Asset: {match.asset}). "
            f"Funds converted to digital assets to evade domestic bank freeze jurisdiction."
        )


# Global singleton instance
crypto_watchlist = CryptoWatchlist()
