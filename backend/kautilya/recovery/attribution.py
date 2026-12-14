from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from fractions import Fraction
from typing import Dict, List, Optional, Set, Tuple

from kautilya.ingestion.validator import Transaction


@dataclass
class HoldingAccountShare:
    account_id: str
    amount: int


@dataclass
class VictimAttribution:
    victim_id: str
    loss: int
    proposed_share: int
    share_pct: float
    loss_recovery_pct: float = 0.0
    holding_accounts: List[HoldingAccountShare] = field(default_factory=list)
    paths: List[List[str]] = field(default_factory=list)


@dataclass
class AttributionResult:
    method: str
    total_victim_loss: int
    total_held: int
    unattributed_amount: int
    victims: List[VictimAttribution]
    warnings: List[str] = field(default_factory=list)


def _sort_key(txn: Transaction) -> Tuple[int, str, str]:
    try:
        dt = datetime.fromisoformat(txn.timestamp)
        return (0, dt.isoformat(), txn.txn_id)
    except ValueError:
        return (1, txn.timestamp, txn.txn_id)


def largest_remainder_round(
    exact: Dict[str, Fraction],
    target_total: Optional[int] = None,
) -> Dict[str, int]:
    if not exact:
        return {}
    total = target_total if target_total is not None else int(sum(exact.values(), Fraction(0)))
    floors = {k: int(v) for k, v in exact.items()}
    remainder = total - sum(floors.values())
    if remainder <= 0:
        return floors
    order = sorted(
        exact.keys(),
        key=lambda k: (exact[k] - floors[k], k),
        reverse=True,
    )
    for key in order[:remainder]:
        floors[key] += 1
    return floors


def _find_simple_paths(
    edges: Set[Tuple[str, str]],
    start: str,
    targets: Set[str],
    max_paths: int = 12,
) -> List[List[str]]:
    if not targets:
        return []
    adj: Dict[str, List[str]] = {}
    for src, dst in sorted(edges):
        adj.setdefault(src, []).append(dst)

    found: List[List[str]] = []
    queue: deque[List[str]] = deque([[start]])
    expanded = 0
    while queue and len(found) < max_paths and expanded < 10000:
        expanded += 1
        path = queue.popleft()
        curr = path[-1]
        if curr in targets and len(path) > 1:
            found.append(path)
        for nxt in adj.get(curr, []):
            if nxt not in path and len(path) < 12 and len(queue) < 10000:
                queue.append(path + [nxt])
    return found


def attribute_victim_funds(
    transactions: List[Transaction],
    victims: Set[str],
    offramps: Set[str],
    method: str = "traced",
    limits: dict[str, int] | None = None,
) -> AttributionResult:
    if method not in ("traced", "loss_pro_rata"):
        raise ValueError(f"Unsupported attribution method: {method}")

    sorted_txns = sorted(transactions, key=_sort_key)
    victim_losses: Dict[str, int] = {v: 0 for v in sorted(victims)}
    shares: Dict[str, Dict[str, Fraction]] = {}
    edges_by_victim: Dict[str, Set[Tuple[str, str]]] = {v: set() for v in victims}
    warnings: List[str] = []

    for t in sorted_txns:
        if t.from_account == t.to_account:
            continue
        amt = Fraction(t.amount)
        src = shares.setdefault(t.from_account, {})
        total_bal = sum(src.values(), Fraction(0))
        if t.from_account in victims and total_bal < amt:
            # Returned proceeds retain their original provenance when sent again.
            # Only genuinely new victim funds increase the loss pool.
            fresh = amt - total_bal
            src[t.from_account] = src.get(t.from_account, Fraction(0)) + fresh
            victim_losses[t.from_account] += int(fresh)
            total_bal += fresh
        dst = shares.setdefault(t.to_account, {})

        if total_bal <= 0:
            warnings.append(
                f"Account {t.from_account} sent {t.amount} in {t.txn_id} with zero known balance; shortfall treated as unattributed."
            )
            dst["unattributed"] = dst.get("unattributed", Fraction(0)) + amt
        elif total_bal < amt:
            shortfall = amt - total_bal
            warnings.append(
                f"Account {t.from_account} sent {t.amount} in {t.txn_id} exceeding known balance {int(total_bal)}; shortfall {int(shortfall)} treated as unattributed."
            )
            for key, val in list(src.items()):
                if val > 0:
                    dst[key] = dst.get(key, Fraction(0)) + val
                    src[key] = Fraction(0)
                    if key in victims:
                        edges_by_victim.setdefault(key, set()).add((t.from_account, t.to_account))
            dst["unattributed"] = dst.get("unattributed", Fraction(0)) + shortfall
        else:
            for key, val in list(src.items()):
                if val > 0:
                    moved = amt * val / total_bal
                    src[key] = val - moved
                    dst[key] = dst.get(key, Fraction(0)) + moved
                    if key in victims:
                        edges_by_victim.setdefault(key, set()).add((t.from_account, t.to_account))

    excluded = victims | offramps
    held_accounts = sorted(
        acct
        for acct, sdict in shares.items()
        if acct not in excluded and sum(sdict.values(), Fraction(0)) > 0
    )
    acct_totals: Dict[str, Fraction] = {
        acct: sum(shares[acct].values(), Fraction(0)) for acct in held_accounts
    }
    if limits is not None:
        for acct, balance in acct_totals.items():
            cap = min(balance, max(0, limits.get(acct, 0)))
            if balance:
                shares[acct] = {k: v * cap / balance for k, v in shares[acct].items()}
            acct_totals[acct] = cap
        held_accounts = [a for a in held_accounts if acct_totals[a] > 0]
    total_held = int(sum(acct_totals.values(), Fraction(0)))
    total_victim_loss = sum(victim_losses.values())

    if total_held == 0:
        rows = [
            VictimAttribution(
                victim_id=v,
                loss=victim_losses[v],
                proposed_share=0,
                share_pct=0.0,
                loss_recovery_pct=0.0,
                holding_accounts=[],
                paths=_find_simple_paths(edges_by_victim.get(v, set()), v, set(held_accounts)),
            )
            for v in sorted(victim_losses.keys())
        ]
        return AttributionResult(
            method=method,
            total_victim_loss=total_victim_loss,
            total_held=0,
            unattributed_amount=0,
            victims=rows,
            warnings=warnings,
        )

    if method == "traced":
        exact_totals: Dict[str, Fraction] = {v: Fraction(0) for v in sorted(victim_losses.keys())}
        unattributed_exact = Fraction(0)
        for acct in held_accounts:
            for key, val in shares[acct].items():
                if val <= 0:
                    continue
                if key == "unattributed":
                    unattributed_exact += val
                else:
                    exact_totals[key] = exact_totals.get(key, Fraction(0)) + val
        if unattributed_exact > 0:
            exact_totals["unattributed"] = unattributed_exact

        rounded = largest_remainder_round(exact_totals, target_total=total_held)
        unattributed_amount = rounded.get("unattributed", 0)

        rows: List[VictimAttribution] = []
        for v in sorted(victim_losses.keys()):
            proposed = rounded.get(v, 0)
            per_acct_exact = {
                acct: shares[acct].get(v, Fraction(0))
                for acct in held_accounts
                if shares[acct].get(v, Fraction(0)) > 0
            }
            per_acct_rounded = (
                largest_remainder_round(per_acct_exact, target_total=proposed)
                if per_acct_exact and proposed > 0
                else {}
            )
            holding = [
                HoldingAccountShare(account_id=acct, amount=amt)
                for acct, amt in sorted(per_acct_rounded.items())
                if amt > 0
            ]
            target_set = {h.account_id for h in holding}
            paths = _find_simple_paths(edges_by_victim.get(v, set()), v, target_set)
            pct = round((proposed / total_held) * 100.0, 2) if total_held > 0 else 0.0
            loss_pct = round((proposed / victim_losses[v]) * 100.0, 2) if victim_losses[v] > 0 else 0.0
            rows.append(
                VictimAttribution(
                    victim_id=v,
                    loss=victim_losses[v],
                    proposed_share=proposed,
                    share_pct=pct,
                    loss_recovery_pct=loss_pct,
                    holding_accounts=holding,
                    paths=paths,
                )
            )
        return AttributionResult(
            method=method,
            total_victim_loss=total_victim_loss,
            total_held=total_held,
            unattributed_amount=unattributed_amount,
            victims=rows,
            warnings=warnings,
        )

    if total_victim_loss <= 0:
        rows = [
            VictimAttribution(
                victim_id=v,
                loss=0,
                proposed_share=0,
                share_pct=0.0,
                holding_accounts=[],
                paths=[],
            )
            for v in sorted(victim_losses.keys())
        ]
        return AttributionResult(
            method=method,
            total_victim_loss=0,
            total_held=total_held,
            unattributed_amount=total_held,
            victims=rows,
            warnings=warnings,
        )

    attributable_by_account = {
        acct: sum((value for owner, value in shares[acct].items() if owner in victims), Fraction(0))
        for acct in held_accounts
    }
    allocatable = min(total_victim_loss, int(sum(attributable_by_account.values(), Fraction(0))))
    exact_loss_shares = {
        v: Fraction(allocatable * victim_losses[v], total_victim_loss)
        for v in sorted(victim_losses.keys())
    }
    rounded_loss = largest_remainder_round(exact_loss_shares, target_total=allocatable)
    rows = []
    for v in sorted(victim_losses.keys()):
        proposed = rounded_loss.get(v, 0)
        per_acct_exact = (
            {
                acct: Fraction(proposed) * attributable_by_account[acct] / sum(attributable_by_account.values(), Fraction(0))
                for acct in held_accounts
            }
            if proposed > 0
            else {}
        )
        per_acct_rounded = (
            largest_remainder_round(per_acct_exact, target_total=proposed)
            if per_acct_exact
            else {}
        )
        holding = [
            HoldingAccountShare(account_id=acct, amount=amt)
            for acct, amt in sorted(per_acct_rounded.items())
            if amt > 0
        ]
        paths = _find_simple_paths(edges_by_victim.get(v, set()), v, set(held_accounts))
        pct = round((proposed / total_held) * 100.0, 2) if total_held > 0 else 0.0
        loss_pct = round((proposed / victim_losses[v]) * 100.0, 2) if victim_losses[v] > 0 else 0.0
        rows.append(
            VictimAttribution(
                victim_id=v,
                loss=victim_losses[v],
                proposed_share=proposed,
                share_pct=pct,
                loss_recovery_pct=loss_pct,
                holding_accounts=holding,
                paths=paths,
            )
        )
    return AttributionResult(
        method=method,
        total_victim_loss=total_victim_loss,
        total_held=total_held,
        unattributed_amount=total_held - allocatable,
        victims=rows,
        warnings=warnings,
    )
