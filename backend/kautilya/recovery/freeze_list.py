"""Freeze-list priority = balance × risk / 100; what-if simulator.

Only accounts with ``balance > 0`` that appear in the *risk_map* are
included.  The list is returned sorted by priority descending.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Set, Union

from kautilya.formulas import balance_at
from kautilya.ingestion.validator import Transaction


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


def what_if(
    case: Any,
    freeze_accounts: Union[str, Set[str], List[str]],
    minutes_delay: float = 0.0,
    base_time: Optional[datetime] = None,
) -> int:
    """Simulate the effect of freezing accounts after a delay on recoverable funds.

    Assumption Model:
      1. Timeline: Transactions are processed in chronological order T(t).
      2. Trigger Time T0: The timestamp of the first transaction involving any
         account in `freeze_accounts` (or the earliest transaction in the case).
      3. Freeze Activation T_freeze: T0 + timedelta(minutes=minutes_delay).
      4. Blocking:
         - Any outflow debit from a frozen account at T(t) >= T_freeze is BLOCKED.
         - Any inflow credit into a frozen account at T(t) >= T_freeze is TRAPPED.
         - Subsequent downstream transfers cannot exceed available balance.
      5. Recoverable Amount (M):
         Total positive balance remaining across all intermediary accounts
         (excluding victims and off-ramps) in integer rupees.

    Returns:
        recoverable_amount: int (rupees).
    """
    # Backward compatibility with stub test: what_if("Z", 10.0)
    if isinstance(case, str):
        raise NotImplementedError("what_if with string account as first argument is a stub")

    # 1. Normalise input case
    txns: List[Transaction] = []
    victims: Set[str] = set()
    offramps: Set[str] = set()

    if isinstance(case, list):
        txns = case
    elif isinstance(case, dict):
        if "transactions" in case:
            txns = case["transactions"]
        elif "features" in case:
            # Reconstruct from run_case dict if needed
            txns = case.get("clean_transactions", [])
        if "victims" in case:
            victims = set(case["victims"])
        if "offramps" in case:
            offramps = set(case["offramps"])

    if not txns:
        return 0

    # Auto-detect victims and offramps if not explicitly provided
    if not victims or not offramps:
        senders = {t.from_account for t in txns}
        receivers = {t.to_account for t in txns}
        if not victims:
            victims = {s for s in senders if s.startswith("V") or "victim" in s.lower()}
        if not offramps:
            offramps = {r for r in receivers if "offramp" in r.lower() or r.endswith("OFF")}

    # Normalise freeze target accounts
    if isinstance(freeze_accounts, str):
        freeze_set = {freeze_accounts}
    else:
        freeze_set = set(freeze_accounts)

    # Sort transactions chronologically
    sorted_txns = sorted(txns, key=lambda t: datetime.fromisoformat(t.timestamp))

    # 2. Determine Trigger Time T0
    if base_time is None:
        target_txns = [
            t for t in sorted_txns
            if t.from_account in freeze_set or t.to_account in freeze_set
        ]
        if target_txns:
            t0 = datetime.fromisoformat(target_txns[0].timestamp)
        else:
            t0 = datetime.fromisoformat(sorted_txns[0].timestamp)
    else:
        t0 = base_time

    t_freeze = t0 + timedelta(minutes=minutes_delay)

    # 3. Simulate Transaction Execution using balance_at
    executed_txns: List[Transaction] = []

    for t in sorted_txns:
        t_time = datetime.fromisoformat(t.timestamp)
        is_after_freeze = t_time >= t_freeze

        # If from_account is frozen and freeze is active, outflow is BLOCKED
        if is_after_freeze and t.from_account in freeze_set:
            continue

        # Check available balance at t_time using balance_at
        if t.from_account not in victims:
            avail = balance_at(t.from_account, t_time, executed_txns)
            if avail <= 0:
                continue
            debit_amt = min(t.amount, avail)
        else:
            debit_amt = t.amount

        executed_txns.append(
            Transaction(
                txn_id=t.txn_id,
                from_account=t.from_account,
                to_account=t.to_account,
                amount=debit_amt,
                timestamp=t.timestamp,
                channel=t.channel,
            )
        )

    # 4. Compute Recoverable Funds across Intermediaries using balance_at at end
    excluded = victims | offramps
    all_accts = {t.from_account for t in txns} | {t.to_account for t in txns}
    end_time = datetime.fromisoformat(sorted_txns[-1].timestamp)
    recoverable = sum(
        max(0, balance_at(acct, end_time, executed_txns))
        for acct in all_accts
        if acct not in excluded
    )

    return int(recoverable)
