"""Freeze-list priority = balance × risk / 100; what-if simulator.

Only accounts with ``balance > 0`` that appear in the *risk_map* are
included.  The list is returned sorted by priority descending.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List


@dataclass
class FreezeEntry:
    """One row in the freeze list."""

    account_id: str
    balance: int
    risk: float
    priority: float


def compute_freeze_list(
    balances: Dict[str, int],
    risk_map: Dict[str, float],
) -> List[FreezeEntry]:
    """Build a priority-sorted freeze list.

    ``priority = balance * risk / 100``.
    """
    entries: list[FreezeEntry] = []
    for acct, balance in balances.items():
        if balance > 0 and acct in risk_map:
            priority = balance * risk_map[acct] / 100.0
            entries.append(
                FreezeEntry(
                    account_id=acct,
                    balance=balance,
                    risk=risk_map[acct],
                    priority=priority,
                )
            )
    entries.sort(key=lambda e: e.priority, reverse=True)
    return entries


def what_if(freeze_account: str, minutes_from_now: float) -> None:
    """Simulate the effect of freezing *freeze_account* after a delay.

    TODO: Implement propagation model and balance recomputation.
    """
    raise NotImplementedError("what_if simulator not yet implemented")
