"""Dedup, format checks, and money-conservation test.

Pydantic models for Account and Transaction, plus helpers that clean
incoming data and verify that money is conserved across the case.
"""

from __future__ import annotations

from pydantic import BaseModel, field_validator
from typing import List, Optional, Set


# ── Pydantic domain models ──────────────────────────────────────────


class Account(BaseModel):
    """Bank account in the investigation."""

    account_id: str
    account_type: str  # victim | mule | company | control | offramp
    phone: Optional[str] = None
    device_id: Optional[str] = None
    ip: Optional[str] = None
    address: Optional[str] = None
    director: Optional[str] = None
    incorporation_date: Optional[str] = None
    declared_turnover: Optional[int] = None
    vpa: Optional[str] = None           # UPI Virtual Payment Address
    sim_id: Optional[str] = None        # SIM card identifier


class Transaction(BaseModel):
    """Single money transfer between two accounts (amount in integer rupees)."""

    txn_id: str
    from_account: str
    to_account: str
    amount: int
    timestamp: str  # ISO-8601
    channel: str

    @field_validator("amount")
    @classmethod
    def _amount_positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("amount must be positive")
        return v


class ConservationResult(BaseModel):
    """Result of the money-conservation check."""

    victim_outflow: int
    offramp_inflow: int
    intermediary_balances: int
    conserved: bool


# ── Cleaning helpers ─────────────────────────────────────────────────


def remove_duplicates(txns: List[Transaction]) -> List[Transaction]:
    """Remove duplicate ``txn_id``s, keeping the first occurrence."""
    seen: set[str] = set()
    out: list[Transaction] = []
    for t in txns:
        if t.txn_id not in seen:
            seen.add(t.txn_id)
            out.append(t)
    return out


def reject_non_positive(txns: List[Transaction]) -> List[Transaction]:
    """Drop transactions whose amount is not positive."""
    return [t for t in txns if t.amount > 0]


def flag_unknown_accounts(
    txns: List[Transaction], known: Set[str]
) -> List[str]:
    """Return *sorted* account IDs referenced in *txns* but absent from *known*."""
    referenced: set[str] = set()
    for t in txns:
        referenced.add(t.from_account)
        referenced.add(t.to_account)
    return sorted(referenced - known)


# ── Conservation check ───────────────────────────────────────────────


def money_conservation(
    txns: List[Transaction],
    victims: Set[str],
    offramps: Set[str],
) -> ConservationResult:
    """Check: victim outflow == offramp inflow + positive intermediary balances.

    *Intermediary* means every account that is neither a victim nor an
    off-ramp.
    """
    victim_outflow = sum(t.amount for t in txns if t.from_account in victims)
    offramp_inflow = sum(t.amount for t in txns if t.to_account in offramps)

    excluded = victims | offramps
    bal: dict[str, int] = {}
    for t in txns:
        if t.to_account not in excluded:
            bal[t.to_account] = bal.get(t.to_account, 0) + t.amount
        if t.from_account not in excluded:
            bal[t.from_account] = bal.get(t.from_account, 0) - t.amount

    intermediary_balances = sum(max(0, b) for b in bal.values())
    conserved = victim_outflow == offramp_inflow + intermediary_balances

    return ConservationResult(
        victim_outflow=victim_outflow,
        offramp_inflow=offramp_inflow,
        intermediary_balances=intermediary_balances,
        conserved=conserved,
    )
