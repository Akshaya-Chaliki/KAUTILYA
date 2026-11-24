"""Fraud typologies and synthetic case generators with ground truth.

Typologies:
(a) Mule-and-shell layering (Victims -> Mules -> Companies -> Collector -> Off-ramp)
(b) Fan-in / fan-out (Multiple victims -> Aggregator mule -> Multiple sub-mules/off-ramps)
(c) Circular trading (Cyclic flow between accounts to obscure origins)
(d) Structuring (Smurfing transactions just below detection limits)
(e) Dormant account activation (Sudden burst of rapid forwarding on an idle account)
(f) Hard negatives (Aggregators, landlords, traders with legitimate high PTR/fan-in)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Dict, List, Set, Tuple
import numpy as np


@dataclass
class CaseResult:
    """Result of generating a single synthetic case."""

    case_id: str
    typology: str
    accounts: List[Tuple[str, str]]  # (account_id, account_type)
    transactions: List[Tuple[str, str, str, int, str, str]]  # (txn_id, from, to, amount, timestamp, channel)
    labels: List[Dict[str, any]]  # account_id, is_mule, role, typology, case_id
    victims: Set[str] = field(default_factory=set)
    offramps: Set[str] = field(default_factory=set)
    account_metadata: Dict[str, Dict[str, any]] = field(default_factory=dict)


def generate_layering_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
    noise_level: str = "medium",
) -> CaseResult:
    """Generate a mule-and-shell layering case (like the demo case).

    Victims -> Mules -> Shell Companies -> Collector -> Offramp.
    Preserves money conservation: victim outflow == offramp inflow + intermediary balances.
    Supports noise levels: 'easy', 'medium', 'hard' (partial retention, slower forwarding).
    """
    case_id = f"case_layering_{case_num:03d}"
    num_victims = rng.integers(3, 6)
    num_mules = rng.integers(2, 5)
    num_companies = rng.integers(1, 3)

    v_ids = [f"LAY_V_{case_num}_{i+1}" for i in range(num_victims)]
    m_ids = [f"LAY_M_{case_num}_{i+1}" for i in range(num_mules)]
    co_ids = [f"LAY_CO_{case_num}_{i+1}" for i in range(num_companies)]
    col_id = f"LAY_COL_{case_num}"
    off_id = f"LAY_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []

    for v in v_ids:
        accounts.append((v, "victim"))
        labels.append({"account_id": v, "is_mule": 0, "role": "victim", "typology": "layering", "case_id": case_id})
    for m in m_ids:
        accounts.append((m, "mule"))
        labels.append({"account_id": m, "is_mule": 1, "role": "mule", "typology": "layering", "case_id": case_id})
    for co in co_ids:
        accounts.append((co, "company"))
        labels.append({"account_id": co, "is_mule": 1, "role": "company", "typology": "layering", "case_id": case_id})
    accounts.append((col_id, "control"))
    labels.append({"account_id": col_id, "is_mule": 1, "role": "collector", "typology": "layering", "case_id": case_id})
    accounts.append((off_id, "offramp"))
    labels.append({"account_id": off_id, "is_mule": 0, "role": "offramp", "typology": "layering", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0

    # 1. Victims -> Mules
    mule_inflows: Dict[str, int] = {m: 0 for m in m_ids}
    t_step = base_time
    for v in v_ids:
        target_mule = rng.choice(m_ids)
        amt = int(rng.integers(300_000, 1_000_000, endpoint=True))
        mule_inflows[target_mule] += amt
        txn_count += 1
        t_str = t_step.isoformat()
        transactions.append((f"TX_{case_id}_{txn_count:03d}", v, target_mule, amt, t_str, "UPI"))
        t_step += timedelta(minutes=int(rng.integers(1, 10)))

    # Ensure every mule has at least some inflow
    for m in m_ids:
        if mule_inflows[m] == 0:
            extra_v = rng.choice(v_ids)
            amt = int(rng.integers(200_000, 500_000))
            mule_inflows[m] += amt
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:03d}", extra_v, m, amt, t_step.isoformat(), "UPI"))
            t_step += timedelta(minutes=5)

    # 2. Mules -> Companies
    # Adjust forwarding ratio and dwell time based on noise_level
    if noise_level == "easy":
        fwd_min, fwd_max = 0.94, 0.98
        dwell_min_base, dwell_max_base = 15, 35
    elif noise_level == "hard":
        # Noisy cases: partial retention (mules retain up to 30%), slower forwarding (dwell > 150 min)
        fwd_min, fwd_max = 0.70, 0.85
        dwell_min_base, dwell_max_base = 120, 240
    else:  # medium
        fwd_min, fwd_max = 0.88, 0.95
        dwell_min_base, dwell_max_base = 25, 75

    t_step += timedelta(minutes=int(rng.integers(dwell_min_base, dwell_max_base)))
    co_inflows: Dict[str, int] = {co: 0 for co in co_ids}
    for m in m_ids:
        tot = mule_inflows[m]
        forward_amt = int(tot * rng.uniform(fwd_min, fwd_max))
        if forward_amt <= 0:
            continue
        split_co = rng.choice(co_ids)
        co_inflows[split_co] += forward_amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", m, split_co, forward_amt, t_step.isoformat(), "NEFT"))
        t_step += timedelta(minutes=int(rng.integers(5, 20)))

    # 3. Companies -> Collector (aggregate funds)
    co_delay = 180 if noise_level == "hard" else 60
    t_step += timedelta(minutes=int(rng.integers(30, co_delay)))
    col_inflow = 0
    for co in co_ids:
        tot = co_inflows[co]
        if tot <= 0:
            continue
        co_fwd = rng.uniform(0.75, 0.90) if noise_level == "hard" else rng.uniform(0.90, 0.96)
        forward_amt = int(tot * co_fwd)
        col_inflow += forward_amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", co, col_id, forward_amt, t_step.isoformat(), "RTGS"))
        t_step += timedelta(minutes=int(rng.integers(10, 25)))

    # 4. Collector -> Offramp
    t_step += timedelta(minutes=int(rng.integers(60, 180)))
    off_fwd = rng.uniform(0.60, 0.75) if noise_level == "hard" else rng.uniform(0.70, 0.85)
    off_amt = int(col_inflow * off_fwd)
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", col_id, off_id, off_amt, t_step.isoformat(), "RTGS"))

    # Entity metadata for network intelligence
    meta: Dict[str, Dict[str, any]] = {}
    shared_device = f"DEV_LAYER_{case_num}"
    shared_ip = f"192.168.{case_num % 250}.10"
    for idx, m in enumerate(m_ids):
        dev = shared_device if idx < 2 else f"DEV_M_{case_num}_{idx}"
        meta[m] = {
            "device_id": dev,
            "ip": shared_ip,
            "phone": f"+9198{case_num:02d}{idx:02d}1234",
            "address": f"Flat {idx+1}, Mule Colony, Mumbai",
        }

    shared_director = f"Director_Layer_{case_num}"
    shared_addr = f"Unit 40{case_num}, Shell Plaza, Mumbai"
    inc_date = (base_time - timedelta(days=int(rng.integers(20, 60)))).strftime("%Y-%m-%d")
    for co in co_ids:
        meta[co] = {
            "director": shared_director,
            "address": shared_addr,
            "incorporation_date": inc_date,
            "declared_turnover": int(rng.integers(100_000, 250_000)),
        }

    return CaseResult(
        case_id=case_id,
        typology="layering",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims=set(v_ids),
        offramps={off_id},
        account_metadata=meta,
    )


def generate_fan_in_out_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Generate a fan-in/fan-out case.

    Many victims -> Aggregator Mule -> Many Sub-mules/Off-ramps.
    """
    case_id = f"case_fan_{case_num:03d}"
    num_sources = rng.integers(5, 9)
    num_outlets = rng.integers(3, 6)

    agg_id = f"FAN_AGG_{case_num}"
    src_ids = [f"FAN_SRC_{case_num}_{i+1}" for i in range(num_sources)]
    out_ids = [f"FAN_OUT_{case_num}_{i+1}" for i in range(num_outlets)]
    off_id = f"FAN_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []

    for s in src_ids:
        accounts.append((s, "victim"))
        labels.append({"account_id": s, "is_mule": 0, "role": "victim", "typology": "fan_in_out", "case_id": case_id})
    accounts.append((agg_id, "mule"))
    labels.append({"account_id": agg_id, "is_mule": 1, "role": "mule", "typology": "fan_in_out", "case_id": case_id})
    for out in out_ids:
        accounts.append((out, "mule"))
        labels.append({"account_id": out, "is_mule": 1, "role": "mule", "typology": "fan_in_out", "case_id": case_id})
    accounts.append((off_id, "offramp"))
    labels.append({"account_id": off_id, "is_mule": 0, "role": "offramp", "typology": "fan_in_out", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Fan-in: sources -> agg
    tot_inflow = 0
    for s in src_ids:
        amt = int(rng.integers(50_000, 250_000))
        tot_inflow += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", s, agg_id, amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(2, 8)))

    # Fan-out: agg -> outlets (dwell < 30 min)
    t_step += timedelta(minutes=int(rng.integers(10, 25)))
    forward_pool = int(tot_inflow * 0.95)
    slice_amt = forward_pool // num_outlets

    for out in out_ids:
        if slice_amt > 0:
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:03d}", agg_id, out, slice_amt, t_step.isoformat(), "IMPS"))
            t_step += timedelta(minutes=2)

    # Outlets forward to offramp
    t_step += timedelta(minutes=15)
    for out in out_ids:
        out_forward = int(slice_amt * 0.90)
        if out_forward > 0:
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:03d}", out, off_id, out_forward, t_step.isoformat(), "UPI"))

    return CaseResult(
        case_id=case_id,
        typology="fan_in_out",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims=set(src_ids),
        offramps={off_id},
    )


def generate_circular_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Generate a circular trading case (A -> B -> C -> D -> A)."""
    case_id = f"case_circular_{case_num:03d}"
    cycle_size = rng.integers(3, 6)
    nodes = [f"CIRC_{case_num}_{i+1}" for i in range(cycle_size)]
    src_id = f"CIRC_SRC_{case_num}"
    off_id = f"CIRC_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = [(src_id, "victim"), (off_id, "offramp")]
    labels: List[Dict[str, any]] = [
        {"account_id": src_id, "is_mule": 0, "role": "victim", "typology": "circular", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp", "typology": "circular", "case_id": case_id},
    ]

    for node in nodes:
        accounts.append((node, "company"))
        labels.append({"account_id": node, "is_mule": 1, "role": "mule", "typology": "circular", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Seed injection
    seed_amt = int(rng.integers(500_000, 1_500_000))
    txn_count += 1
    transactions.append((f"TX_{case_id}_{txn_count:03d}", src_id, nodes[0], seed_amt, t_step.isoformat(), "RTGS"))
    t_step += timedelta(minutes=30)

    # Cycle round 1 & 2
    curr_amt = seed_amt
    for loop in range(2):
        for i in range(cycle_size):
            next_node = nodes[(i + 1) % cycle_size]
            curr_node = nodes[i]
            # Small decay each hop
            send_amt = int(curr_amt * rng.uniform(0.96, 0.99))
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:03d}", curr_node, next_node, send_amt, t_step.isoformat(), "NEFT"))
            curr_amt = send_amt
            t_step += timedelta(minutes=int(rng.integers(20, 60)))

    # Off-ramp exit
    exit_amt = int(curr_amt * 0.70)
    if exit_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", nodes[-1], off_id, exit_amt, t_step.isoformat(), "RTGS"))

    # Entity metadata for circular trading companies
    meta: Dict[str, Dict[str, any]] = {}
    shared_circ_dir = f"Director_Circ_{case_num}"
    shared_circ_addr = f"Plot 10{case_num}, Circular Heights, Delhi"
    for n in nodes:
        meta[n] = {
            "director": shared_circ_dir,
            "address": shared_circ_addr,
            "incorporation_date": (base_time - timedelta(days=int(rng.integers(15, 45)))).strftime("%Y-%m-%d"),
            "declared_turnover": int(rng.integers(200_000, 400_000)),
        }

    return CaseResult(
        case_id=case_id,
        typology="circular",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={src_id},
        offramps={off_id},
        account_metadata=meta,
    )


def generate_structuring_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Generate structuring / smurfing below threshold (e.g. 50,000 INR limit)."""
    case_id = f"case_struct_{case_num:03d}"
    src_id = f"STRUCT_SRC_{case_num}"
    num_mules = rng.integers(3, 6)
    mule_ids = [f"STRUCT_M_{case_num}_{i+1}" for i in range(num_mules)]
    col_id = f"STRUCT_COL_{case_num}"
    off_id = f"STRUCT_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = [
        (src_id, "victim"),
        (col_id, "control"),
        (off_id, "offramp"),
    ]
    labels: List[Dict[str, any]] = [
        {"account_id": src_id, "is_mule": 0, "role": "victim", "typology": "structuring", "case_id": case_id},
        {"account_id": col_id, "is_mule": 1, "role": "collector", "typology": "structuring", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp", "typology": "structuring", "case_id": case_id},
    ]

    for m in mule_ids:
        accounts.append((m, "mule"))
        labels.append({"account_id": m, "is_mule": 1, "role": "mule", "typology": "structuring", "case_id": case_id})

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0
    t_step = base_time

    # Split into 15-30 txns just under 50,000 (e.g. 45,000 - 49,500)
    mule_inflows: Dict[str, int] = {m: 0 for m in mule_ids}
    num_txns = rng.integers(15, 30)
    for _ in range(num_txns):
        m = rng.choice(mule_ids)
        amt = int(rng.integers(46_000, 49_800))
        mule_inflows[m] += amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", src_id, m, amt, t_step.isoformat(), "UPI"))
        t_step += timedelta(minutes=int(rng.integers(5, 20)))

    # Mules forward to collector
    t_step += timedelta(minutes=30)
    col_inflow = 0
    for m in mule_ids:
        tot = mule_inflows[m]
        if tot <= 0:
            continue
        forward_amt = int(tot * 0.95)
        col_inflow += forward_amt
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", m, col_id, forward_amt, t_step.isoformat(), "IMPS"))
        t_step += timedelta(minutes=10)

    # Collector to offramp
    t_step += timedelta(minutes=45)
    off_amt = int(col_inflow * 0.85)
    if off_amt > 0:
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:03d}", col_id, off_id, off_amt, t_step.isoformat(), "RTGS"))

    return CaseResult(
        case_id=case_id,
        typology="structuring",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={src_id},
        offramps={off_id},
    )


def generate_dormant_activation_case(
    case_num: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Generate dormant account activation case."""
    case_id = f"case_dormant_{case_num:03d}"
    dormant_id = f"DORM_M_{case_num}"
    src_id = f"DORM_V_{case_num}"
    off_id = f"DORM_OFF_{case_num}"

    accounts: List[Tuple[str, str]] = [
        (src_id, "victim"),
        (dormant_id, "mule"),
        (off_id, "offramp"),
    ]
    labels: List[Dict[str, any]] = [
        {"account_id": src_id, "is_mule": 0, "role": "victim", "typology": "dormant", "case_id": case_id},
        {"account_id": dormant_id, "is_mule": 1, "role": "mule", "typology": "dormant", "case_id": case_id},
        {"account_id": off_id, "is_mule": 0, "role": "offramp", "typology": "dormant", "case_id": case_id},
    ]

    transactions: List[Tuple[str, str, str, int, str, str]] = []
    # Inactive period: long time before base_time, e.g. 60 days before
    t_old = base_time - timedelta(days=60)
    transactions.append((f"TX_{case_id}_001", dormant_id, f"UTILITY_{case_num}", 150, t_old.isoformat(), "UPI"))

    # Sudden burst at base_time
    burst_amt = int(rng.integers(600_000, 1_200_000))
    transactions.append((f"TX_{case_id}_002", src_id, dormant_id, burst_amt, base_time.isoformat(), "IMPS"))

    # Rapid drain within 20 mins
    drain_time = base_time + timedelta(minutes=int(rng.integers(10, 25)))
    drain_amt = int(burst_amt * 0.95)
    transactions.append((f"TX_{case_id}_003", dormant_id, off_id, drain_amt, drain_time.isoformat(), "NEFT"))

    return CaseResult(
        case_id=case_id,
        typology="dormant",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
        victims={src_id},
        offramps={off_id},
    )


def generate_hard_negatives(
    num_aggregators: int,
    num_landlords: int,
    rng: np.random.Generator,
    base_time: datetime,
) -> CaseResult:
    """Generate legitimate accounts with high pass-through or high fan-in (hard negatives)."""
    case_id = "case_hard_negatives"
    accounts: List[Tuple[str, str]] = []
    labels: List[Dict[str, any]] = []
    transactions: List[Tuple[str, str, str, int, str, str]] = []
    txn_count = 0

    # 1. Payment Aggregators (high PTR ~0.95, high fan-in, spread across days)
    for i in range(num_aggregators):
        agg_id = f"HN_AGG_{i+1}"
        accounts.append((agg_id, "merchant"))
        labels.append({"account_id": agg_id, "is_mule": 0, "role": "aggregator", "typology": "hard_negative", "case_id": case_id})

        # Many retail customers
        num_cust = rng.integers(15, 30)
        tot = 0
        for c in range(num_cust):
            cust_id = f"HN_CUST_{i+1}_{c+1}"
            accounts.append((cust_id, "individual"))
            labels.append({"account_id": cust_id, "is_mule": 0, "role": "normal", "typology": "none", "case_id": case_id})
            amt = int(rng.integers(500, 25_000))
            tot += amt
            t_ts = base_time + timedelta(hours=int(rng.integers(1, 100)))
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:04d}", cust_id, agg_id, amt, t_ts.isoformat(), "UPI"))

        # Daily settlement to merchant account
        merch_id = f"HN_MERCH_{i+1}"
        accounts.append((merch_id, "company"))
        labels.append({"account_id": merch_id, "is_mule": 0, "role": "merchant", "typology": "none", "case_id": case_id})
        settle_amt = int(tot * 0.98)  # Aggregator keeps 2% fee
        t_settle = base_time + timedelta(hours=120)
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:04d}", agg_id, merch_id, settle_amt, t_settle.isoformat(), "NEFT"))

    # 2. Landlords (receives from 10-15 tenants, holds money, slow dwell)
    for i in range(num_landlords):
        ll_id = f"HN_LL_{i+1}"
        accounts.append((ll_id, "individual"))
        labels.append({"account_id": ll_id, "is_mule": 0, "role": "landlord", "typology": "hard_negative", "case_id": case_id})

        num_tenants = rng.integers(6, 12)
        tot_rent = 0
        for t in range(num_tenants):
            tenant_id = f"HN_TEN_{i+1}_{t+1}"
            accounts.append((tenant_id, "individual"))
            labels.append({"account_id": tenant_id, "is_mule": 0, "role": "normal", "typology": "none", "case_id": case_id})
            rent = int(rng.integers(15_000, 45_000))
            tot_rent += rent
            t_rent = base_time + timedelta(days=int(rng.integers(0, 3)), hours=int(rng.integers(9, 18)))
            txn_count += 1
            transactions.append((f"TX_{case_id}_{txn_count:04d}", tenant_id, ll_id, rent, t_rent.isoformat(), "UPI"))

        # Landlord pays maintenance or investment after 15 days (slow dwell)
        t_spend = base_time + timedelta(days=15)
        spend_amt = int(tot_rent * 0.40)
        txn_count += 1
        transactions.append((f"TX_{case_id}_{txn_count:04d}", ll_id, f"HN_INVEST_{i+1}", spend_amt, t_spend.isoformat(), "NEFT"))

    return CaseResult(
        case_id=case_id,
        typology="hard_negative",
        accounts=accounts,
        transactions=transactions,
        labels=labels,
    )
