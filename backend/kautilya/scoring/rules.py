"""Deterministic risk flags — many-to-one, fast forwarding, high pass-through, collector node.

Each rule inspects a single account's :class:`AccountFeatures` and returns
a :class:`RuleFlag` with a plain-text reason, or ``None`` if it does not fire.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional

from kautilya.features.behaviour import AccountFeatures


@dataclass
class RuleFlag:
    """A fired rule — name plus a human-readable reason string."""

    name: str
    reason: str


def many_to_one(f: AccountFeatures) -> Optional[RuleFlag]:
    """Flag accounts that receive from ≥ 2 distinct senders."""
    if f.unrelated_senders >= 2:
        return RuleFlag(
            name="many_to_one",
            reason=(
                f"{f.account_id} received funds from "
                f"{f.unrelated_senders} distinct senders"
            ),
        )
    return None


def fast_forwarding(f: AccountFeatures) -> Optional[RuleFlag]:
    """Flag accounts that forward funds within 120 minutes of receipt."""
    if f.dwell_minutes is not None and f.dwell_minutes < 120:
        return RuleFlag(
            name="fast_forwarding",
            reason=(
                f"{f.account_id} forwarded funds within "
                f"{f.dwell_minutes:.0f} minutes"
            ),
        )
    return None


def high_pass_through(f: AccountFeatures) -> Optional[RuleFlag]:
    """Flag accounts whose pass-through ratio ≥ 0.85."""
    if f.ptr >= 0.85:
        return RuleFlag(
            name="high_pass_through",
            reason=(
                f"{f.account_id} pass-through ratio "
                f"{f.ptr:.2%} meets the 85% threshold"
            ),
        )
    return None


def collector_node(f: AccountFeatures) -> Optional[RuleFlag]:
    """Flag accounts that collect from ≥ 3 distinct sources."""
    if f.unrelated_senders >= 3:
        return RuleFlag(
            name="collector_node",
            reason=(
                f"{f.account_id} collects from "
                f"{f.unrelated_senders} sources"
            ),
        )
    return None


ALL_RULES = [many_to_one, fast_forwarding, high_pass_through, collector_node]


def apply_rules(f: AccountFeatures) -> List[RuleFlag]:
    """Run every deterministic rule and return the list of fired flags."""
    return [flag for rule in ALL_RULES if (flag := rule(f)) is not None]
