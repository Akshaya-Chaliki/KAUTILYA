"""UPI-specific fraud typologies and synthetic case generators.

Typologies:
(a) Collect-request scam: fraudster sends UPI collect requests to victims.
(b) QR-swap: victim scans a tampered QR, pays fraudster instead of merchant.
(c) Digital-arrest single-victim extortion: victim coerced into repeated transfers.
(d) Refund fraud: fake "refund" collect requests that actually debit the victim.
(e) Mule-VPA churn: VPA active <7 days, high volume, then abandoned.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Dict, List, Set, Tuple

import numpy as np

from kautilya.datagen.typologies import CaseResult


def generate_collect_request_scam(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Collect-request scam: fraudster sends UPI collect requests to victims.

    Flow: Victims accept collect requests → Funds arrive at mule VPA →
    Mule forwards to collector → Collector to off-ramp.
    """
    case_id = f"case_upi_collect_{case_num:03d}"
    num_victims = int(rng.integers(4, 8))

    v_ids = [f"UPI_COL_V_{case_num}_{i+1}" for i in range(num_victims)]
    mule_id = f"UPI_COL_M_{case_num}"
    col_id = f"UPI_COL_C_{case_num}"
    off_id = f"UPI_COL_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []
    meta: Dict[str, Dict[str, any]] = {}

    mule_vpa = f"mule{case_num}@fastpay"
    col_vpa = f"collect{case_num}@paynow"

    for v in v_ids:
        accounts.append((v, "victim"))
        labels.append({"account_id": v, "is_mule": 0, "role": "victim",
                        "typology": "upi_collect_scam", "case_id": case_id})
        meta[v] = {"vpa": f"victim{case_num}_{v[-1]}@upi"}

    accounts.append((mule_id, "mule"))
    labels.append({"account_id": mule_id, "is_mule": 1, "role": "mule",
                    "typology": "upi_collect_scam", "case_id": case_id})
    meta[mule_id] = {
        "vpa": mule_vpa,
        "device_id": f"DEV_UPI_COL_{case_num}",
        "sim_id": f"SIM_UPI_COL_{case_num}",
    }

    accounts.append((col_id, "control"))
    labels.append({"account_id": col_id, "is_mule": 1, "role": "collector",
                    "typology": "upi_collect_scam", "case_id": case_id})
    meta[col_id] = {"vpa": col_vpa}

    accounts.append((off_id, "offramp"))
    labels.append({"account_id": off_id, "is_mule": 0, "role": "offramp",
                    "typology": "upi_collect_scam", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Victims pay via collect request
    mule_in = 0
    for v in v_ids:
        amt = int(rng.integers(5_000, 50_000))
        mule_in += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", v, mule_id,
                              amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(2, 15)))

    # Mule → Collector (rapid, within 20 min)
    t_step += timedelta(minutes=int(rng.integers(5, 20)))
    fwd = int(mule_in * rng.uniform(0.92, 0.98))
    txn_count += 1
    transactions.append((f"TX_{case_id}_{txn_count:03d}", mule_id, col_id,
                          fwd, t_step.isoformat(), "UPI"))

    # Collector → Off-ramp
    t_step += timedelta(minutes=int(rng.integers(30, 90)))
    off_amt = int(fwd * rng.uniform(0.80, 0.90))
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", col_id, off_id,
                              off_amt, t_step.isoformat(), "IMPS"))

    return CaseResult(
        case_id=case_id,
        typology="upi_collect_scam",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims=set(v_ids),
        offramps={off_id},
        account_metadata=meta,
    )


def generate_qr_swap_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """QR-swap: victim scans tampered QR, funds go to fraudster instead of merchant."""
    case_id = f"case_upi_qrswap_{case_num:03d}"
    victim_id = f"UPI_QR_V_{case_num}"
    real_merch = f"UPI_QR_MERCH_{case_num}"
    fake_id = f"UPI_QR_FAKE_{case_num}"
    off_id = f"UPI_QR_OFF_{case_num}"

    accounts = [
        (victim_id, "victim"),
        (real_merch, "merchant"),
        (fake_id, "mule"),
        (off_id, "offramp"),
    ]
    labels = [
        {"account_id": victim_id, "is_mule": 0, "role": "victim",
         "typology": "upi_qr_swap", "case_id": case_id},
        {"account_id": real_merch, "is_mule": 0, "role": "merchant",
         "typology": "none", "case_id": case_id},
        {"account_id": fake_id, "is_mule": 1, "role": "mule",
         "typology": "upi_qr_swap", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp",
         "typology": "upi_qr_swap", "case_id": case_id},
    ]
    meta: Dict[str, Dict[str, any]] = {
        fake_id: {
            "vpa": f"qrswap{case_num}@fakepay",
            "device_id": f"DEV_QR_{case_num}",
            "sim_id": f"SIM_QR_{case_num}",
        },
        real_merch: {"vpa": f"realshop{case_num}@upi"},
    }

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    t_step = base_time
    txn_count = 0

    # Victim pays via tampered QR (thinks they're paying real_merch)
    num_payments = int(rng.integers(1, 4))
    total_in = 0
    for _ in range(num_payments):
        amt = int(rng.integers(2_000, 20_000))
        total_in += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", victim_id,
                              fake_id, amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(1, 5)))

    # Fake → Off-ramp
    t_step += timedelta(minutes=int(rng.integers(10, 30)))
    off_amt = int(total_in * rng.uniform(0.90, 0.98))
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", fake_id, off_id,
                              off_amt, t_step.isoformat(), "UPI"))

    return CaseResult(
        case_id=case_id,
        typology="upi_qr_swap",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={victim_id},
        offramps={off_id},
        account_metadata=meta,
    )


def generate_digital_arrest_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Digital-arrest extortion: victim coerced into repeated transfers."""
    case_id = f"case_upi_arrest_{case_num:03d}"
    victim_id = f"UPI_ARR_V_{case_num}"
    mule_id = f"UPI_ARR_M_{case_num}"
    off_id = f"UPI_ARR_OFF_{case_num}"

    accounts = [
        (victim_id, "victim"),
        (mule_id, "mule"),
        (off_id, "offramp"),
    ]
    labels = [
        {"account_id": victim_id, "is_mule": 0, "role": "victim",
         "typology": "digital_arrest", "case_id": case_id},
        {"account_id": mule_id, "is_mule": 1, "role": "mule",
         "typology": "digital_arrest", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp",
         "typology": "digital_arrest", "case_id": case_id},
    ]
    meta = {
        mule_id: {
            "vpa": f"arrest{case_num}@darkpay",
            "device_id": f"DEV_ARR_{case_num}",
            "sim_id": f"SIM_ARR_{case_num}",
        }
    }

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Victim coerced into 3-6 transfers over hours
    num_transfers = int(rng.integers(3, 7))
    total_in = 0
    for _ in range(num_transfers):
        amt = int(rng.integers(10_000, 100_000))
        total_in += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", victim_id,
                              mule_id, amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(20, 60)))

    # Mule drains to off-ramp
    t_step += timedelta(minutes=int(rng.integers(10, 30)))
    off_amt = int(total_in * rng.uniform(0.90, 0.95))
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", mule_id, off_id,
                              off_amt, t_step.isoformat(), "IMPS"))

    return CaseResult(
        case_id=case_id,
        typology="digital_arrest",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={victim_id},
        offramps={off_id},
        account_metadata=meta,
    )


def generate_refund_fraud_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Refund fraud: fraudster sends "refund" collect that actually debits victim."""
    case_id = f"case_upi_refund_{case_num:03d}"
    victim_id = f"UPI_REF_V_{case_num}"
    fraud_id = f"UPI_REF_F_{case_num}"
    off_id = f"UPI_REF_OFF_{case_num}"

    accounts = [
        (victim_id, "victim"),
        (fraud_id, "mule"),
        (off_id, "offramp"),
    ]
    labels = [
        {"account_id": victim_id, "is_mule": 0, "role": "victim",
         "typology": "upi_refund_fraud", "case_id": case_id},
        {"account_id": fraud_id, "is_mule": 1, "role": "mule",
         "typology": "upi_refund_fraud", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp",
         "typology": "upi_refund_fraud", "case_id": case_id},
    ]
    meta = {
        fraud_id: {
            "vpa": f"refund{case_num}@scampay",
            "device_id": f"DEV_REF_{case_num}",
            "sim_id": f"SIM_REF_{case_num}",
        }
    }

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Initial small "real" payment victim → fraud (looks like a purchase)
    small_amt = int(rng.integers(500, 2000))
    txn_count += 1
    transactions.append((f"TX_{case_id}_{txn_count:03d}", victim_id, fraud_id,
                          small_amt, t_step.isoformat(), "UPI"))

    # Then fraudster sends "refund" collect requests that actually debit
    t_step += timedelta(minutes=int(rng.integers(5, 15)))
    total_refund = 0
    for _ in range(int(rng.integers(2, 5))):
        amt = int(rng.integers(5_000, 30_000))
        total_refund += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", victim_id,
                              fraud_id, amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(1, 5)))

    # Fraud → Off-ramp
    t_step += timedelta(minutes=int(rng.integers(10, 25)))
    total_in = small_amt + total_refund
    off_amt = int(total_in * rng.uniform(0.92, 0.98))
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", fraud_id, off_id,
                              off_amt, t_step.isoformat(), "IMPS"))

    return CaseResult(
        case_id=case_id,
        typology="upi_refund_fraud",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={victim_id},
        offramps={off_id},
        account_metadata=meta,
    )


def generate_mule_vpa_churn_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Mule-VPA churn: VPA active <7 days, high volume, then abandoned.

    Multiple short-lived mule VPAs used in rapid succession, each forwarding
    funds to a persistent collector.
    """
    case_id = f"case_upi_churn_{case_num:03d}"
    num_mules = int(rng.integers(3, 6))
    num_victims = int(rng.integers(5, 10))

    v_ids = [f"UPI_CHR_V_{case_num}_{i+1}" for i in range(num_victims)]
    m_ids = [f"UPI_CHR_M_{case_num}_{i+1}" for i in range(num_mules)]
    col_id = f"UPI_CHR_COL_{case_num}"
    off_id = f"UPI_CHR_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []
    meta: Dict[str, Dict[str, any]] = {}

    shared_device = f"DEV_CHURN_{case_num}"

    for v in v_ids:
        accounts.append((v, "victim"))
        labels.append({"account_id": v, "is_mule": 0, "role": "victim",
                        "typology": "mule_vpa_churn", "case_id": case_id})

    for idx, m in enumerate(m_ids):
        accounts.append((m, "mule"))
        labels.append({"account_id": m, "is_mule": 1, "role": "mule",
                        "typology": "mule_vpa_churn", "case_id": case_id})
        meta[m] = {
            "vpa": f"churn{case_num}_{idx+1}@tempay",
            "device_id": shared_device,
            "sim_id": f"SIM_CHURN_{case_num}_{idx+1}",
        }

    accounts.append((col_id, "control"))
    labels.append({"account_id": col_id, "is_mule": 1, "role": "collector",
                    "typology": "mule_vpa_churn", "case_id": case_id})
    meta[col_id] = {"vpa": f"collect_churn{case_num}@paynow"}

    accounts.append((off_id, "offramp"))
    labels.append({"account_id": off_id, "is_mule": 0, "role": "offramp",
                    "typology": "mule_vpa_churn", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Each mule active for 1-3 days, processes victims, forwards to collector
    col_total = 0
    for idx, m in enumerate(m_ids):
        m_start = t_step + timedelta(days=idx * 2)
        m_inflow = 0
        # 2-3 victims per mule
        assigned_victims = rng.choice(v_ids, size=min(3, len(v_ids)),
                                       replace=False)
        for v in assigned_victims:
            amt = int(rng.integers(5_000, 40_000))
            m_inflow += amt
            txn_count += 1
            ts = m_start + timedelta(hours=int(rng.integers(1, 48)))
            transactions.append((f"TX_{case_id}_{txn_count:03d}", v, m,
                                  amt, ts.isoformat(), "UPI"))

        # Mule → Collector (within hours)
        fwd_ts = m_start + timedelta(hours=int(rng.integers(48, 72)))
        fwd = int(m_inflow * rng.uniform(0.90, 0.98))
        col_total += fwd
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", m, col_id,
                              fwd, fwd_ts.isoformat(), "UPI"))

    # Collector → Off-ramp
    final_ts = t_step + timedelta(days=num_mules * 2 + 1)
    off_amt = int(col_total * rng.uniform(0.80, 0.90))
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", col_id, off_id,
                              off_amt, final_ts.isoformat(), "IMPS"))

    return CaseResult(
        case_id=case_id,
        typology="mule_vpa_churn",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims=set(v_ids),
        offramps={off_id},
        account_metadata=meta,
    )


def generate_upi_hard_negatives(
    num_merchants: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Legitimate merchants with VPAs and high UPI volume (hard negatives)."""
    case_id = "case_upi_hard_negatives"
    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []
    transactions: List[Tuple[str, str, str, int, str, str]] = []
    meta: Dict[str, Dict[str, any]] = {}
    txn_count = 0

    for i in range(num_merchants):
        merch_id = f"UPI_HN_MERCH_{i+1}"
        accounts.append((merch_id, "merchant"))
        labels.append({"account_id": merch_id, "is_mule": 0, "role": "merchant",
                        "typology": "hard_negative", "case_id": case_id})
        meta[merch_id] = {"vpa": f"legit_shop_{i+1}@upi"}

        # Many small payments from customers
        num_cust = int(rng.integers(10, 25))
        total_in = 0
        for c in range(num_cust):
            cust_id = f"UPI_HN_CUST_{i+1}_{c+1}"
            accounts.append((cust_id, "individual"))
            labels.append({"account_id": cust_id, "is_mule": 0, "role": "normal",
                            "typology": "none", "case_id": case_id})
            amt = int(rng.integers(100, 5_000))
            total_in += amt
            txn_count += 1
            ts = base_time + timedelta(hours=int(rng.integers(0, 168)))
            transactions.append((f"TX_{case_id}_{txn_count:04d}", cust_id,
                                  merch_id, amt, ts.isoformat(), "UPI"))

        # Merchant settles to bank (legitimate refund-like flow)
        settle_id = f"UPI_HN_BANK_{i+1}"
        accounts.append((settle_id, "company"))
        labels.append({"account_id": settle_id, "is_mule": 0, "role": "bank",
                        "typology": "none", "case_id": case_id})
        settle_amt = int(total_in * 0.97)
        txn_count += 1
        ts = base_time + timedelta(days=7)
        transactions.append((f"TX_{case_id}_{txn_count:04d}", merch_id,
                              settle_id, settle_amt, ts.isoformat(), "NEFT"))

    return CaseResult(
        case_id=case_id,
        typology="upi_hard_negative",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        account_metadata=meta,
    )
