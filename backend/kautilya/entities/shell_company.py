"""Shell company indicators and heuristic flags.

Detects corporate layering vehicles using:
1. Recent incorporation (<90 days before transaction activity)
2. Shared directors or registered office addresses with other entities
3. Declared turnover vs actual flow disparity (e.g. flow >> declared turnover)
4. High pass-through ratio (PTR >= 0.90)
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional

from kautilya.ingestion.validator import Account


def flag_shell_companies(
    accounts: List[Account],
    features: Optional[Dict[str, Any]] = None,
    reference_date: Optional[str] = None,
) -> Dict[str, List[str]]:
    """Evaluate accounts for shell company flags.

    Args:
        accounts: List of account models.
        features: Optional mapping from account_id to AccountFeatures.
        reference_date: Reference ISO date (e.g. transaction date) for incorporation age check.
            If None, defaults to current date.

    Returns:
        Mapping from account_id to list of triggered shell company flags with explanations.
    """
    flags: Dict[str, List[str]] = defaultdict(list)

    # Filter to corporate entities or evaluate all accounts
    company_accounts = [a for a in accounts if a.account_type in {"company", "control", "mule"}]

    # 1. Parse reference date
    ref_dt = datetime.fromisoformat(reference_date) if reference_date else datetime.now()

    # 2. Shared directors among companies
    director_map: Dict[str, List[str]] = defaultdict(list)
    for a in company_accounts:
        if a.director:
            director_map[a.director.strip().lower()].append(a.account_id)

    # 3. Shared addresses among companies
    address_map: Dict[str, List[str]] = defaultdict(list)
    for a in company_accounts:
        if a.address:
            address_map[a.address.strip().lower()].append(a.account_id)

    # Evaluate each account
    for a in accounts:
        aid = a.account_id

        # Flag A: Recent incorporation (< 90 days)
        if a.incorporation_date:
            try:
                inc_dt = datetime.fromisoformat(a.incorporation_date)
                age_days = (ref_dt.date() - inc_dt.date()).days
                if 0 <= age_days < 90:
                    flags[aid].append(
                        f"recent_incorporation: incorporated {age_days} days before transaction activity (<90 days)"
                    )
            except ValueError:
                pass

        # Flag B: Shared director across multiple companies
        if a.director:
            d_norm = a.director.strip().lower()
            shared_with = [other for other in director_map[d_norm] if other != aid]
            if shared_with:
                flags[aid].append(
                    f"shared_director: shares director '{a.director}' with {', '.join(sorted(shared_with))}"
                )

        # Flag C: Shared registered address across multiple companies
        if a.address:
            addr_norm = a.address.strip().lower()
            shared_with = [other for other in address_map[addr_norm] if other != aid]
            if shared_with:
                flags[aid].append(
                    f"shared_address: shares registered address '{a.address}' with {', '.join(sorted(shared_with))}"
                )

        # Flag D: Declared turnover vs actual flow disparity
        if features and aid in features:
            feat = features[aid]
            inflow = getattr(feat, "inflow", 0)
            ptr = getattr(feat, "ptr", 0.0)

            # High pass-through check for corporate accounts
            if a.account_type in {"company", "mule", "control"} and ptr >= 0.90 and inflow >= 500_000:
                flags[aid].append(
                    f"shell_pass_through: extreme pass-through ratio {ptr:.3f} on significant inflow (Rs {inflow:,})"
                )

            # Disparity with declared turnover
            if a.declared_turnover is not None and a.declared_turnover > 0:
                if inflow > 3 * a.declared_turnover:
                    ratio = inflow / a.declared_turnover
                    flags[aid].append(
                        f"turnover_disparity: actual inflow (Rs {inflow:,}) is {ratio:.1f}x higher than declared turnover (Rs {a.declared_turnover:,})"
                    )
            elif a.declared_turnover == 0 and inflow > 500_000:
                flags[aid].append(
                    f"turnover_disparity: zero declared turnover with high actual flow (Rs {inflow:,})"
                )

    return dict(flags)
