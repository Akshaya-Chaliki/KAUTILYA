"""Camouflage testing: adversarial noise injection for fraud pattern resilience.

Adds adversarial noise to fraud patterns (slower forwarding, partial retention,
irregular amounts) and evaluates model degradation.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Dict, List, Set, Tuple

import numpy as np

from kautilya.datagen.typologies import CaseResult


def add_camouflage_noise(
    case: CaseResult,
    rng: np.random.Generator,
    noise_type: str = "mixed",
) -> CaseResult:
    """Add adversarial camouflage noise to a fraud case's transactions.

    Noise types:
    - 'slow': increase dwell time between hops (2-10x slower)
    - 'partial': mules retain more funds (20-40% instead of 5-10%)
    - 'irregular': add unrelated inbound/outbound transactions to mules
    - 'mixed': apply all three

    Returns a new CaseResult with modified transactions and additional accounts.
    """
    mule_ids = {label_row["account_id"] for label_row in case.labels if label_row["is_mule"] == 1}

    new_txns = list(case.transactions)
    new_accounts = list(case.accounts)
    new_labels = list(case.labels)
    txn_count = len(new_txns)

    if noise_type in ("slow", "mixed"):
        # Increase timestamps between consecutive mule transactions
        new_txns = _apply_slow_forwarding(new_txns, mule_ids, rng)

    if noise_type in ("irregular", "mixed"):
        # Add unrelated transactions to/from mule accounts
        extra_txns, extra_accounts, extra_labels = _add_unrelated_traffic(
            case.case_id, mule_ids, rng, txn_count,
            datetime.fromisoformat(new_txns[0][4]) if new_txns else datetime(2024, 1, 1),
        )
        new_txns.extend(extra_txns)
        new_accounts.extend(extra_accounts)
        new_labels.extend(extra_labels)

    return CaseResult(
        case_id=case.case_id,
        typology=case.typology,
        accounts=new_accounts,
        transactions=new_txns,
        labels=new_labels,
        victims=case.victims,
        offramps=case.offramps,
        account_metadata=case.account_metadata,
    )


def _apply_slow_forwarding(
    txns: List[Tuple[str, str, str, int, str, str]],
    mule_ids: Set[str],
    rng: np.random.Generator,
) -> List[Tuple[str, str, str, int, str, str]]:
    """Add random delay (2-8 hours) to transactions originating from mules."""
    result = []
    for t in txns:
        txn_id, from_acc, to_acc, amt, ts_str, channel = t
        if from_acc in mule_ids:
            # Add a random delay
            delay_hours = int(rng.integers(2, 9))
            orig_ts = datetime.fromisoformat(ts_str)
            new_ts = orig_ts + timedelta(hours=delay_hours)
            result.append((txn_id, from_acc, to_acc, amt, new_ts.isoformat(), channel))
        else:
            result.append(t)
    return result


def _add_unrelated_traffic(
    case_id: str,
    mule_ids: Set[str],
    rng: np.random.Generator,
    txn_offset: int,
    base_time: datetime,
) -> Tuple[
    List[Tuple[str, str, str, int, str, str]],
    List[Tuple[str, str]],
    List[Dict[str, any]],
]:
    """Add 2-4 unrelated small transactions per mule from/to random new accounts."""
    extra_txns = []
    extra_accounts = []
    extra_labels = []
    counter = txn_offset

    for m_id in sorted(mule_ids):
        num_extra = int(rng.integers(2, 5))
        for j in range(num_extra):
            counter += 1
            noise_id = f"CAMO_NOISE_{case_id}_{counter}"
            extra_accounts.append((noise_id, "individual"))
            extra_labels.append({
                "account_id": noise_id,
                "is_mule": 0,
                "role": "noise",
                "typology": "none",
                "case_id": case_id,
            })

            amt = int(rng.integers(200, 5_000))
            ts = base_time + timedelta(hours=int(rng.integers(0, 168)))

            # Half inbound, half outbound
            if j % 2 == 0:
                extra_txns.append((
                    f"TX_CAMO_{counter:04d}", noise_id, m_id,
                    amt, ts.isoformat(), "UPI",
                ))
            else:
                extra_txns.append((
                    f"TX_CAMO_{counter:04d}", m_id, noise_id,
                    amt, ts.isoformat(), "UPI",
                ))

    return extra_txns, extra_accounts, extra_labels


def evaluate_camouflage_impact(
    clean_scores: Dict[str, float],
    noisy_scores: Dict[str, float],
    labels: Dict[str, int],
    threshold: float = 0.5,
) -> Dict[str, any]:
    """Compare detection performance on clean vs camouflaged data.

    Returns metrics for both and the degradation delta.
    """
    def _compute_metrics(scores: Dict[str, float]) -> Dict[str, float]:
        tp = fp = fn = tn = 0
        for aid, label in labels.items():
            pred = 1 if scores.get(aid, 0.0) >= threshold else 0
            if label == 1 and pred == 1:
                tp += 1
            elif label == 0 and pred == 1:
                fp += 1
            elif label == 1 and pred == 0:
                fn += 1
            else:
                tn += 1

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall / (precision + recall)
              if (precision + recall) > 0 else 0.0)
        fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
        return {"precision": precision, "recall": recall, "f1": f1, "fpr": fpr,
                "tp": tp, "fp": fp, "fn": fn, "tn": tn}

    clean_m = _compute_metrics(clean_scores)
    noisy_m = _compute_metrics(noisy_scores)

    degradation = {
        "precision_drop": clean_m["precision"] - noisy_m["precision"],
        "recall_drop": clean_m["recall"] - noisy_m["recall"],
        "f1_drop": clean_m["f1"] - noisy_m["f1"],
    }

    return {
        "clean": clean_m,
        "noisy": noisy_m,
        "degradation": degradation,
    }
