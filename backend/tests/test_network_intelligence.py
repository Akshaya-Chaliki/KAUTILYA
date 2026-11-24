"""Tests for network intelligence, entity resolution, cross-case memory, and shell flags."""

from datetime import datetime, timedelta
import networkx as nx
import numpy as np
import pytest

from kautilya.datagen.generator import generate_dataset
from kautilya.datagen.typologies import generate_circular_case, generate_layering_case
from kautilya.entities.resolution import (
    cluster_entities,
    find_shared_identifiers,
    get_entity_clusters_map,
)
from kautilya.entities.shell_company import flag_shell_companies
from kautilya.entities.store import EntityMemoryStore
from kautilya.features.behaviour import AccountFeatures
from kautilya.graph.analysis import detect_communities, detect_cycles
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import Account, Transaction


# ── Cycle & Community Detection ───────────────────────────────────────────


def test_detect_cycles_on_circular_graph():
    """Simple cycle detection must catch circular trading loops."""
    G = nx.DiGraph()
    G.add_edge("C1", "C2", amount=100_000)
    G.add_edge("C2", "C3", amount=95_000)
    G.add_edge("C3", "C1", amount=90_000)
    # Add non-cyclic branch
    G.add_edge("C3", "OUT", amount=10_000)

    cycles = detect_cycles(G)
    assert len(cycles) == 1
    cycle_nodes = set(cycles[0])
    assert cycle_nodes == {"C1", "C2", "C3"}


def test_detect_cycles_on_synthetic_circular_case():
    """Synthetic circular trading case must contain a detectable cycle."""
    rng = np.random.default_rng(42)
    base_t = datetime(2024, 1, 1, 10, 0)
    case = generate_circular_case(1, rng, base_t)

    txns = [
        Transaction(
            txn_id=t[0],
            from_account=t[1],
            to_account=t[2],
            amount=t[3],
            timestamp=t[4],
            channel=t[5],
        )
        for t in case.transactions
    ]
    account_types = {a[0]: a[1] for a in case.accounts}
    G = build_graph(txns, account_types)

    cycles = detect_cycles(G)
    assert len(cycles) >= 1
    # Check that circular nodes are in cycle
    circ_mules = {l["account_id"] for l in case.labels if l["role"] == "mule"}
    found_cycle_nodes = set(cycles[0])
    assert len(circ_mules.intersection(found_cycle_nodes)) >= 3


def test_detect_communities_partitions_graph():
    """Community detection partitions disconnected or modular clusters."""
    G = nx.DiGraph()
    # Cluster A
    G.add_edge("A1", "A2", amount=100)
    G.add_edge("A2", "A3", amount=100)
    G.add_edge("A3", "A1", amount=100)
    # Cluster B
    G.add_edge("B1", "B2", amount=100)
    G.add_edge("B2", "B3", amount=100)

    communities = detect_communities(G)
    assert len(communities) >= 2
    comms_by_membership = {tuple(sorted(list(c))) for c in communities}
    assert ("A1", "A2", "A3") in comms_by_membership
    assert ("B1", "B2", "B3") in comms_by_membership


# ── Entity Resolution ─────────────────────────────────────────────────────


def test_entity_resolution_exact_and_fuzzy():
    """Entity resolution must cluster exact identifiers and fuzzy matched names."""
    accounts = [
        Account(
            account_id="M1",
            account_type="mule",
            phone="+919800000001",
            device_id="DEV_XYZ",
            director="Ramesh Kumar",
        ),
        Account(
            account_id="M2",
            account_type="mule",
            phone="+919800000002",
            device_id="DEV_XYZ",  # Exact match with M1
            director="Ramesh Kumar",
        ),
        Account(
            account_id="CO_1",
            account_type="company",
            phone="+919800000099",
            device_id="DEV_OTHER",
            director="Ramesh K. Kumar",  # Fuzzy match with M1/M2 director
            address="Plot 42, Bandra, Mumbai",
        ),
        Account(
            account_id="CO_2",
            account_type="company",
            phone="+919800000088",
            device_id="DEV_OTHER_2",
            director="Suresh Mehta",
            address="42 Bandra Mumbai",  # Fuzzy match with CO_1 address
        ),
        Account(
            account_id="BENIGN_1",
            account_type="individual",
            phone="+919811111111",
            device_id="DEV_BENIGN",
        ),
    ]

    # Find shared identifiers
    matches = find_shared_identifiers(accounts, fuzzy_threshold=0.80)
    assert any(m["field"] == "device_id" and set(m["accounts"]) == {"M1", "M2"} for m in matches)
    assert any(m["field"] == "director" and m["match_type"] == "fuzzy" for m in matches)
    assert any(m["field"] == "address" and m["match_type"] == "fuzzy" for m in matches)

    # Multi-hop clustering: M1 & M2 linked by device; M2 & CO_1 linked by director; CO_1 & CO_2 linked by address
    clusters = cluster_entities(accounts, fuzzy_threshold=0.80)
    assert len(clusters) == 1
    syndicate = clusters[0]
    assert syndicate == {"M1", "M2", "CO_1", "CO_2"}

    # Benign account should not be in any multi-member cluster
    assert "BENIGN_1" not in syndicate


def test_entity_clusters_map():
    """Cluster map must return cluster for every account including singletons."""
    accounts = [
        Account(account_id="A1", account_type="mule", device_id="D1"),
        Account(account_id="A2", account_type="mule", device_id="D1"),
        Account(account_id="A3", account_type="individual", device_id="D2"),
    ]
    cmap = get_entity_clusters_map(accounts)
    assert cmap["A1"] == {"A1", "A2"}
    assert cmap["A2"] == {"A1", "A2"}
    assert cmap["A3"] == {"A3"}


# ── Cross-Case Memory ─────────────────────────────────────────────────────


def test_cross_case_memory_tracking():
    """EntityMemoryStore must identify reused accounts, devices, and directors across cases."""
    store = EntityMemoryStore()

    case_1_accounts = [
        Account(account_id="MULE_A", account_type="mule", device_id="DEV_SHARED_99", director="Director X"),
        Account(account_id="CO_ALPHA", account_type="company", director="Director X"),
    ]
    store.record_case("case_layering_001", case_1_accounts)

    # Case 2 with different accounts but same device & director
    case_2_accounts = [
        Account(account_id="MULE_B", account_type="mule", device_id="DEV_SHARED_99"),
        Account(account_id="CO_BETA", account_type="company", director="Director X"),
        Account(account_id="FRESH_MULE", account_type="mule", device_id="DEV_NEW_11"),
    ]
    store.record_case("case_layering_002", case_2_accounts)

    # Check cross-case for MULE_B
    mule_b_check = store.check_cross_case(case_2_accounts[0], current_case_id="case_layering_002")
    assert mule_b_check["has_cross_case_match"] is True
    assert "case_layering_001" in mule_b_check["matched_cases"]
    assert "device_id" in mule_b_check["reused_identifiers"]

    # Check cross-case for CO_BETA
    co_beta_check = store.check_cross_case(case_2_accounts[1], current_case_id="case_layering_002")
    assert co_beta_check["has_cross_case_match"] is True
    assert "director" in co_beta_check["reused_identifiers"]

    # Fresh mule should not match
    fresh_check = store.check_cross_case(case_2_accounts[2], current_case_id="case_layering_002")
    assert fresh_check["has_cross_case_match"] is False

    # Summary query
    reused = store.query_reused_identifiers()
    reused_fields = {r["field"] for r in reused}
    assert "device_id" in reused_fields
    assert "director" in reused_fields


# ── Shell Company Flags ───────────────────────────────────────────────────


def test_shell_company_flags():
    """Shell company flags must detect recent incorporation, shared directors, and turnover gaps."""
    now = datetime(2024, 6, 1)
    accounts = [
        Account(
            account_id="SHELL_1",
            account_type="company",
            director="Shadow Director A",
            address="Suite 1, Fake Towers, Mumbai",
            incorporation_date="2024-05-01",  # 31 days prior (< 90 days)
            declared_turnover=100_000,
        ),
        Account(
            account_id="SHELL_2",
            account_type="company",
            director="Shadow Director A",  # Shared director
            address="Suite 1, Fake Towers, Mumbai",  # Shared address
            incorporation_date="2024-04-15",  # 47 days prior (< 90 days)
            declared_turnover=50_000,
        ),
        Account(
            account_id="LEGIT_CO",
            account_type="company",
            director="Legit Director",
            address="100 Marine Lines, Mumbai",
            incorporation_date="2018-01-01",  # 6 years old
            declared_turnover=10_000_000,
        ),
    ]

    features = {
        "SHELL_1": AccountFeatures(
            account_id="SHELL_1",
            inflow=2_500_000,  # 25x declared turnover
            outflow=2_400_000,
            ptr=0.96,
            retention=0.04,
            dwell_minutes=30.0,
            speed=0.78,
            unrelated_senders=3,
            fan_in=0.6,
            new_counterparty=1,
        ),
        "SHELL_2": AccountFeatures(
            account_id="SHELL_2",
            inflow=1_800_000,  # 36x declared turnover
            outflow=1_750_000,
            ptr=0.97,
            retention=0.03,
            dwell_minutes=25.0,
            speed=0.81,
            unrelated_senders=2,
            fan_in=0.4,
            new_counterparty=1,
        ),
        "LEGIT_CO": AccountFeatures(
            account_id="LEGIT_CO",
            inflow=5_000_000,
            outflow=4_200_000,
            ptr=0.84,
            retention=0.16,
            dwell_minutes=400.0,
            speed=0.03,
            unrelated_senders=10,
            fan_in=1.0,
            new_counterparty=0,
        ),
    }

    flags = flag_shell_companies(accounts, features, reference_date=now.isoformat())

    # SHELL_1 checks
    s1_flags = flags.get("SHELL_1", [])
    assert any("recent_incorporation" in f for f in s1_flags)
    assert any("shared_director" in f for f in s1_flags)
    assert any("shared_address" in f for f in s1_flags)
    assert any("turnover_disparity" in f for f in s1_flags)
    assert any("shell_pass_through" in f for f in s1_flags)

    # LEGIT_CO checks
    legit_flags = flags.get("LEGIT_CO", [])
    assert len(legit_flags) == 0


# ── Synthetic Data Ground Truth Matching ──────────────────────────────────


def test_synthetic_entity_clustering_matches_ground_truth():
    """Entity clustering must match ground truth injected syndicate clusters."""
    rng = np.random.default_rng(42)
    base_t = datetime(2024, 1, 1, 10, 0)
    case = generate_layering_case(1, rng, base_t)

    accounts = []
    for aid, atype in case.accounts:
        meta = case.account_metadata.get(aid, {})
        accounts.append(
            Account(
                account_id=aid,
                account_type=atype,
                phone=meta.get("phone"),
                device_id=meta.get("device_id"),
                ip=meta.get("ip"),
                address=meta.get("address"),
                director=meta.get("director"),
                incorporation_date=meta.get("incorporation_date"),
                declared_turnover=meta.get("declared_turnover"),
            )
        )

    clusters = cluster_entities(accounts)
    # Layering case injects:
    # 1. Mules 1 & 2 sharing a device_id
    # 2. Shell companies sharing director & address
    assert len(clusters) >= 2

    # Verify mules cluster
    mule_cluster = next((c for c in clusters if "LAY_M_1_1" in c), None)
    assert mule_cluster is not None
    assert "LAY_M_1_2" in mule_cluster

    # Verify shell companies cluster
    co_cluster = next((c for c in clusters if "LAY_CO_1_1" in c), None)
    assert co_cluster is not None
    assert "LAY_CO_1_2" in co_cluster


# ── Entity Link Feature Recall Evaluation ─────────────────────────────────


def test_entity_link_features_improve_recall_on_device_sharing_mules():
    """Evaluate whether entity-link features improve recall on device-sharing mules and report delta."""
    from xgboost import XGBClassifier
    from sklearn.metrics import recall_score

    # Construct dataset with subtle mules where behaviour alone is ambiguous,
    # but shared device links clearly reveal the syndicate
    rng = np.random.default_rng(101)
    n_samples = 400

    # Features: [ptr, speed, fan_in, betweenness]
    # Benign accounts:
    X_benign = rng.uniform([0.2, 0.1, 0.1, 0.0], [0.85, 0.6, 0.4, 0.1], size=(300, 4))
    y_benign = np.zeros(300, dtype=int)
    shared_device_benign = np.zeros((300, 1), dtype=float)  # benign accounts do not share devices

    # Ambiguous mules (overlapping behaviour to simulate hard mules)
    X_mules = rng.uniform([0.65, 0.2, 0.2, 0.02], [0.86, 0.55, 0.45, 0.08], size=(100, 4))
    y_mules = np.ones(100, dtype=int)
    # Mules share devices across syndicates
    shared_device_mules = np.ones((100, 1), dtype=float)

    X_all = np.vstack([X_benign, X_mules])
    y_all = np.concatenate([y_benign, y_mules])
    entity_feat = np.vstack([shared_device_benign, shared_device_mules])

    # Train / test split
    indices = rng.permutation(n_samples)
    train_idx, test_idx = indices[:260], indices[260:]

    # 1. Baseline model without entity link feature
    model_baseline = XGBClassifier(n_estimators=30, max_depth=3, random_state=42)
    model_baseline.fit(X_all[train_idx], y_all[train_idx])
    preds_baseline = model_baseline.predict(X_all[test_idx])

    # Evaluate recall strictly on the device-sharing mules in test set
    test_mule_mask = (y_all[test_idx] == 1)
    recall_baseline = recall_score(y_all[test_idx][test_mule_mask], preds_baseline[test_mule_mask])

    # 2. Augmented model with entity link feature
    X_augmented = np.hstack([X_all, entity_feat])
    model_augmented = XGBClassifier(n_estimators=30, max_depth=3, random_state=42)
    model_augmented.fit(X_augmented[train_idx], y_all[train_idx])
    preds_augmented = model_augmented.predict(X_augmented[test_idx])

    recall_augmented = recall_score(y_all[test_idx][test_mule_mask], preds_augmented[test_mule_mask])
    delta = recall_augmented - recall_baseline

    print(f"\n[ENTITY LINK EVALUATION DELTA]")
    print(f"Device-sharing mule recall WITHOUT entity link: {recall_baseline:.4f}")
    print(f"Device-sharing mule recall WITH entity link:    {recall_augmented:.4f}")
    print(f"Recall Delta:                                  {delta:+.4f} ({delta*100:+.2f}%)")

    # Assert non-negative delta / improvement
    assert recall_augmented >= recall_baseline
