"""Synthetic dataset generator with normal background behaviour and injected fraud typologies.

Deterministic generation using numpy.random.Generator.
"""

from __future__ import annotations

import csv
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple
import numpy as np

from kautilya.datagen.typologies import (
    CaseResult,
    generate_circular_case,
    generate_dormant_activation_case,
    generate_fan_in_out_case,
    generate_hard_negatives,
    generate_layering_case,
    generate_structuring_case,
)


def _generate_normal_traffic(
    num_accounts: int,
    target_txns: int,
    rng: np.random.Generator,
    start_time: datetime,
) -> Tuple[List[Tuple[str, str]], List[Tuple[str, str, str, int, str, str]], List[Dict[str, Any]]]:
    """Generate realistic everyday banking and UPI traffic for benign accounts."""
    num_employers = max(5, num_accounts // 100)
    num_merchants = max(20, num_accounts // 20)
    num_individuals = num_accounts - num_employers - num_merchants

    employer_ids = [f"EMP_{i+1:03d}" for i in range(num_employers)]
    merchant_ids = [f"MERCH_{i+1:03d}" for i in range(num_merchants)]
    individual_ids = [f"IND_{i+1:04d}" for i in range(num_individuals)]

    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, Any]] = []

    for eid in employer_ids:
        accounts.append((eid, "employer"))
        labels.append({"account_id": eid, "is_mule": 0, "role": "employer", "typology": "none", "case_id": "case_normal"})
    for mid in merchant_ids:
        accounts.append((mid, "merchant"))
        labels.append({"account_id": mid, "is_mule": 0, "role": "merchant", "typology": "none", "case_id": "case_normal"})
    for iid in individual_ids:
        accounts.append((iid, "individual"))
        labels.append({"account_id": iid, "is_mule": 0, "role": "normal", "typology": "none", "case_id": "case_normal"})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_id_counter = 1

    # Assign individuals to employers
    employee_map = {iid: rng.choice(employer_ids) for iid in individual_ids}

    # 1. Salary runs (monthly, Day 1 and Day 30)
    for day_offset in [1, 30]:
        salary_date = start_time + timedelta(days=day_offset, hours=9)
        for iid in individual_ids:
            emp = employee_map[iid]
            salary = int(rng.integers(25_000, 150_000))
            ts = salary_date + timedelta(minutes=int(rng.integers(0, 360)))
            transactions.append((f"NORM_{txn_id_counter:06d}", emp, iid, salary, ts.isoformat(), "NEFT"))
            txn_id_counter += 1

    # 2. Daily merchant and retail spending (UPI / IMPS)
    remaining_txns = max(0, target_txns - len(transactions))
    # Pre-generate distributions for speed
    senders = rng.choice(individual_ids, size=remaining_txns)
    receivers = rng.choice(merchant_ids + individual_ids, size=remaining_txns)
    # Ensure no self-transfers
    mask_self = senders == receivers
    receivers[mask_self] = rng.choice(merchant_ids, size=np.sum(mask_self))

    amounts = rng.integers(50, 8_000, size=remaining_txns)
    # Channel distribution: 85% UPI, 10% IMPS, 5% NEFT
    channel_choices = np.array(["UPI", "IMPS", "NEFT"])
    channel_probs = np.array([0.85, 0.10, 0.05])
    channels = rng.choice(channel_choices, size=remaining_txns, p=channel_probs)

    time_offsets_sec = rng.integers(0, 45 * 86400, size=remaining_txns)

    for i in range(remaining_txns):
        ts = start_time + timedelta(seconds=int(time_offsets_sec[i]))
        transactions.append(
            (f"NORM_{txn_id_counter:06d}", str(senders[i]), str(receivers[i]), int(amounts[i]), ts.isoformat(), str(channels[i]))
        )
        txn_id_counter += 1

    return accounts, transactions, labels


def generate_dataset(
    num_accounts: int = 2000,
    target_txns: int = 30000,
    seed: int = 42,
    out_dir: Optional[Path] = None,
    noise_level: str = "medium",
) -> Tuple[List[Tuple[str, str]], List[Tuple[str, str, str, int, str, str]], List[Dict[str, Any]], List[CaseResult]]:
    """Generate complete synthetic dataset with normal baseline + injected fraud cases.

    Returns:
        (accounts, transactions, labels, fraud_cases)
    """
    rng = np.random.default_rng(seed)
    start_time = datetime(2024, 1, 1, 8, 0, 0)

    # 1. Injected fraud typologies
    cases: List[CaseResult] = []

    # 8 Layering cases
    for i in range(8):
        t_base = start_time + timedelta(days=int(rng.integers(2, 40)), hours=int(rng.integers(9, 14)))
        cases.append(generate_layering_case(i + 1, rng, t_base, noise_level=noise_level))

    # 8 Fan-in / Fan-out cases
    for i in range(8):
        t_base = start_time + timedelta(days=int(rng.integers(2, 40)), hours=int(rng.integers(9, 14)))
        cases.append(generate_fan_in_out_case(i + 1, rng, t_base))

    # 4 Circular cases
    for i in range(4):
        t_base = start_time + timedelta(days=int(rng.integers(2, 40)), hours=int(rng.integers(9, 14)))
        cases.append(generate_circular_case(i + 1, rng, t_base))

    # 4 Structuring cases
    for i in range(4):
        t_base = start_time + timedelta(days=int(rng.integers(2, 40)), hours=int(rng.integers(9, 14)))
        cases.append(generate_structuring_case(i + 1, rng, t_base))

    # 4 Dormant activation cases
    for i in range(4):
        t_base = start_time + timedelta(days=int(rng.integers(30, 42)), hours=int(rng.integers(10, 16)))
        cases.append(generate_dormant_activation_case(i + 1, rng, t_base))

    # Hard negatives (aggregators + landlords)
    cases.append(generate_hard_negatives(num_aggregators=6, num_landlords=12, rng=rng, base_time=start_time))

    # Aggregate fraud accounts & txns
    fraud_accounts: List[Tuple[str, str]] = []
    fraud_txns: List[Tuple[str, str, str, int, str, str]] = []
    fraud_labels: List[Dict[str, Any]] = []

    for c in cases:
        fraud_accounts.extend(c.accounts)
        fraud_txns.extend(c.transactions)
        fraud_labels.extend(c.labels)

    # 2. Normal traffic
    fraud_acct_count = len({a[0] for a in fraud_accounts})
    normal_acct_count = max(500, num_accounts - fraud_acct_count)
    normal_target_txns = max(1000, target_txns - len(fraud_txns))

    norm_accounts, norm_txns, norm_labels = _generate_normal_traffic(
        normal_acct_count, normal_target_txns, rng, start_time
    )

    # 3. Combine and deduplicate
    all_accounts_dict: Dict[str, str] = {}
    for aid, atype in norm_accounts:
        all_accounts_dict[aid] = atype
    for aid, atype in fraud_accounts:
        all_accounts_dict[aid] = atype

    # Ensure all referenced accounts in txns exist in accounts dictionary
    for t in norm_txns + fraud_txns:
        if t[1] not in all_accounts_dict:
            all_accounts_dict[t[1]] = "individual"
        if t[2] not in all_accounts_dict:
            all_accounts_dict[t[2]] = "individual"

    all_accounts = sorted(all_accounts_dict.items(), key=lambda x: x[0])

    all_labels_dict: Dict[str, Dict[str, Any]] = {}
    for label_row in norm_labels:
        all_labels_dict[label_row["account_id"]] = label_row
    for label_row in fraud_labels:
        all_labels_dict[label_row["account_id"]] = label_row

    # Ensure any implicitly created account has a label
    for aid, atype in all_accounts:
        if aid not in all_labels_dict:
            all_labels_dict[aid] = {
                "account_id": aid,
                "is_mule": 0,
                "role": atype,
                "typology": "none",
                "case_id": "case_normal",
            }

    all_labels = [all_labels_dict[aid] for aid, _ in all_accounts]

    # Combine all transactions, deduplicate, and sort chronologically
    combined_txns = norm_txns + fraud_txns
    seen_txns: Set[str] = set()
    dedup_txns: List[Tuple[str, str, str, int, str, str]] = []
    for t in combined_txns:
        if t[0] not in seen_txns:
            seen_txns.add(t[0])
            dedup_txns.append(t)

    dedup_txns.sort(key=lambda t: t[4])  # sort by timestamp

    # 4. Save to files if out_dir specified
    if out_dir is not None:
        out_dir = Path(out_dir)
        out_dir.mkdir(parents=True, exist_ok=True)

        all_account_metadata: Dict[str, Dict[str, Any]] = {}
        for c in cases:
            all_account_metadata.update(c.account_metadata)

        with open(out_dir / "accounts.csv", "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "account_id",
                "account_type",
                "phone",
                "device_id",
                "ip",
                "address",
                "director",
                "incorporation_date",
                "declared_turnover",
            ])
            for aid, atype in all_accounts:
                meta = all_account_metadata.get(aid, {})
                writer.writerow([
                    aid,
                    atype,
                    meta.get("phone", ""),
                    meta.get("device_id", ""),
                    meta.get("ip", ""),
                    meta.get("address", ""),
                    meta.get("director", ""),
                    meta.get("incorporation_date", ""),
                    meta.get("declared_turnover", ""),
                ])

        with open(out_dir / "transactions.csv", "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["txn_id", "from_account", "to_account", "amount", "timestamp", "channel"])
            writer.writerows(dedup_txns)

        with open(out_dir / "labels.csv", "w", newline="", encoding="utf-8") as f:
            fieldnames = ["account_id", "is_mule", "role", "typology", "case_id"]
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(all_labels)

    return all_accounts, dedup_txns, all_labels, cases
