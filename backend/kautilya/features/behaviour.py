"""Behavioural features — pass-through ratio, dwell time, speed score, fan-in.

Each feature is computed per account from the raw transaction list.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from typing import Dict, List, Optional

from kautilya.ingestion.validator import Transaction


@dataclass
class AccountFeatures:
    """Computed behavioural features for a single account."""

    account_id: str
    inflow: int             # sum of credits (rupees)
    outflow: int            # sum of debits (rupees)
    ptr: float              # pass-through ratio  = outflow / inflow
    retention: float        # 1 − ptr
    dwell_minutes: Optional[float]  # first-large-debit − last-credit (min)
    speed: float            # exp(−dwell / 120)
    unrelated_senders: int  # distinct accounts that sent money here
    fan_in: float           # min(unrelated_senders / 5, 1)
    new_counterparty: int   # 1 for mules and companies in the demo case


# ── Helpers ──────────────────────────────────────────────────────────


def _parse_ts(ts: str) -> datetime:
    """Parse an ISO-8601 timestamp string."""
    return datetime.fromisoformat(ts)


def _compute_dwell(
    credits: List[Transaction],
    debits: List[Transaction],
    inflow: int,
) -> Optional[float]:
    """Return dwell in minutes, or *None* if it cannot be computed.

    Dwell = time of the first *large* debit − time of the last credit.
    A debit is *large* when its amount ≥ 50 % of the account's inflow.
    """
    if not credits or not debits or inflow == 0:
        return None

    threshold = inflow / 2
    large_debits = [d for d in debits if d.amount >= threshold]
    if not large_debits:
        return None

    large_debits_sorted = sorted(large_debits, key=lambda t: _parse_ts(t.timestamp))
    credits_sorted = sorted(credits, key=lambda t: _parse_ts(t.timestamp))

    first_large = _parse_ts(large_debits_sorted[0].timestamp)
    last_credit = _parse_ts(credits_sorted[-1].timestamp)
    delta_min = (first_large - last_credit).total_seconds() / 60.0
    return max(delta_min, 0.0)


# ── Public API ───────────────────────────────────────────────────────


def compute_account_features(
    account_id: str,
    transactions: List[Transaction],
    account_types: Dict[str, str],
) -> AccountFeatures:
    """Compute all behavioural features for *account_id*."""
    credits = [t for t in transactions if t.to_account == account_id]
    debits = [t for t in transactions if t.from_account == account_id]

    inflow = sum(t.amount for t in credits)
    outflow = sum(t.amount for t in debits)
    ptr = outflow / inflow if inflow > 0 else 0.0
    retention = 1.0 - ptr

    dwell = _compute_dwell(credits, debits, inflow)
    speed = math.exp(-dwell / 120.0) if dwell is not None else 0.0

    senders = {t.from_account for t in credits}
    unrelated_senders = len(senders)
    fan_in = min(unrelated_senders / 5.0, 1.0)

    acct_type = account_types.get(account_id, "unknown")
    new_counterparty = 1 if acct_type in ("mule", "company") else 0

    return AccountFeatures(
        account_id=account_id,
        inflow=inflow,
        outflow=outflow,
        ptr=ptr,
        retention=retention,
        dwell_minutes=dwell,
        speed=speed,
        unrelated_senders=unrelated_senders,
        fan_in=fan_in,
        new_counterparty=new_counterparty,
    )


def compute_all_features(
    transactions: List[Transaction],
    account_types: Dict[str, str],
) -> Dict[str, AccountFeatures]:
    """Return a dict mapping every account appearing in *transactions* to its features."""
    all_ids: set[str] = set()
    for t in transactions:
        all_ids.add(t.from_account)
        all_ids.add(t.to_account)

    return {
        aid: compute_account_features(aid, transactions, account_types)
        for aid in sorted(all_ids)
    }
