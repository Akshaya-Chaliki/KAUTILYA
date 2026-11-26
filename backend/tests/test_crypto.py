"""Tests for crypto off-ramp tracing, watchlist matching, and graph enrichment."""

import networkx as nx
import pytest

from kautilya.config import SAMPLE_DIR
from kautilya.crypto.matcher import CryptoMatch, CryptoWatchlist, crypto_watchlist
from kautilya.ingestion.parsers import parse_accounts_csv, parse_transactions_csv
from kautilya.pipeline import run_case


def test_watchlist_is_synthetic_and_loaded():
    """Crypto watchlist must load cleanly and be explicitly flagged as synthetic."""
    assert crypto_watchlist.is_synthetic is True
    assert len(crypto_watchlist.entries) >= 4
    assert "OFFRAMP" in crypto_watchlist.entries


def test_match_demo_offramp():
    """Demo off-ramp account must match synthetic exchange gateway."""
    match = crypto_watchlist.match_account("OFFRAMP")
    assert match.matched is True
    assert "CoinHaven" in match.exchange_name
    assert match.wallet_address == "0x71C...38f98A4"
    assert match.asset == "USDT (TRC-20)"
    assert match.risk_level == "CRITICAL"


def test_match_unknown_endpoint():
    """Unknown accounts must report matched=False with None fields."""
    match = crypto_watchlist.match_account("UNKNOWN_ACCOUNT_XYZ")
    assert match.matched is False
    assert match.exchange_name is None
    assert match.wallet_address is None
    assert match.asset is None


def test_enrich_graph_attributes():
    """enrich_graph must attach crypto off-ramp labels directly to graph nodes."""
    G = nx.DiGraph()
    G.add_node("Z", account_type="control")
    G.add_node("OFFRAMP", account_type="offramp")
    G.add_edge("Z", "OFFRAMP", amount=1_800_000)

    crypto_watchlist.enrich_graph(G)

    # OFFRAMP node enriched
    offramp_data = G.nodes["OFFRAMP"]
    assert offramp_data["is_crypto_offramp"] is True
    assert "CoinHaven" in offramp_data["exchange_name"]
    assert offramp_data["wallet_address"] == "0x71C...38f98A4"
    assert offramp_data["risk_level"] == "CRITICAL"

    # Control node Z not flagged as crypto offramp
    z_data = G.nodes["Z"]
    assert z_data["is_crypto_offramp"] is False


def test_enrich_alerts():
    """enrich_alerts must add crypto off-ramp metadata to alert dossiers."""
    alerts = [
        {"account_id": "A1", "risk_score": 96.1},
        {"account_id": "OFFRAMP", "risk_score": 50.0},
    ]
    enriched = crypto_watchlist.enrich_alerts(alerts)

    assert len(enriched) == 2
    assert enriched[0]["crypto_offramp"]["matched"] is False
    assert enriched[1]["crypto_offramp"]["matched"] is True
    assert "CoinHaven" in enriched[1]["crypto_offramp"]["exchange_name"]


def test_generate_str_snippet():
    """generate_str_snippet must generate compliant STR crypto dissipation narrative."""
    snippet = crypto_watchlist.generate_str_snippet("OFFRAMP", 1_800_000)
    assert snippet is not None
    assert "INR 1,800,000" in snippet
    assert "CoinHaven" in snippet
    assert "0x71C...38f98A4" in snippet
    assert "Virtual Asset Service Provider" in snippet

    # Unknown account produces None
    assert crypto_watchlist.generate_str_snippet("UNKNOWN", 100_000) is None


def test_pipeline_crypto_integration():
    """Pipeline run_case on demo data must integrate crypto matching."""
    accts_res = parse_accounts_csv(SAMPLE_DIR / "accounts.csv")
    txns_res, _ = parse_transactions_csv(SAMPLE_DIR / "transactions.csv")
    acct_types = {a.account_id: a.account_type for a in accts_res.records}

    result = run_case(txns_res, acct_types)

    # Crypto matches in pipeline output
    assert "crypto_matches" in result
    assert result["crypto_matches"]["OFFRAMP"].matched is True
    assert result["crypto_matches"]["Z"].matched is False
