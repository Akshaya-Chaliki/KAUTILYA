"""Current balance estimation for accounts in the case graph.

Balance = sum(credits) − sum(debits).
Recoverable funds (M) = sum of positive balances among intermediary
accounts (excluding victims and off-ramps).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Set

from kautilya.ingestion.validator import Transaction


@dataclass
class RecoveryResult:
    """Summary of recoverable funds."""

    balances: Dict[str, int]
    total_recoverable: int   # M
    total_victim_loss: int
    recovery_share: float    # M / total_victim_loss


def compute_balances(txns: List[Transaction]) -> Dict[str, int]:
    """Return ``{account_id: balance}`` for every account in *txns*."""
    bal: dict[str, int] = {}
    for t in txns:
        bal[t.to_account] = bal.get(t.to_account, 0) + t.amount
        bal[t.from_account] = bal.get(t.from_account, 0) - t.amount
    return bal


def recovery_summary(
    txns: List[Transaction],
    victims: Set[str],
    offramps: Set[str],
) -> RecoveryResult:
    """Compute total-recoverable *M* and *recovery_share*."""
    balances = compute_balances(txns)
    excluded = victims | offramps

    total_recoverable = sum(
        max(0, b) for acct, b in balances.items() if acct not in excluded
    )
    total_victim_loss = sum(
        t.amount for t in txns if t.from_account in victims
    )
    share = (
        total_recoverable / total_victim_loss if total_victim_loss > 0 else 0.0
    )

    return RecoveryResult(
        balances=balances,
        total_recoverable=total_recoverable,
        total_victim_loss=total_victim_loss,
        recovery_share=share,
    )
