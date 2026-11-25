
"""Block C tests: UPI typologies, device/SIM bipartite graph, camouflage testing."""

from datetime import datetime

import numpy as np
import pytest

from kautilya.datagen.upi_typologies import (
    generate_collect_request_scam,
    generate_digital_arrest_case,
    generate_mule_vpa_churn_case,
    generate_qr_swap_case,
    generate_refund_fraud_case,
    generate_upi_hard_negatives,
)
from kautilya.datagen.camouflage import (
    add_camouflage_noise,
    evaluate_camouflage_impact,
)
from kautilya.entities.device_sim import (
    build_device_sim_graph,
    combined_entity_links,
    flag_suspicious_devices,
    flag_suspicious_sims,
    get_device_clusters,
    get_sim_clusters,
)
from kautilya.ingestion.validator import Account


BASE_TIME = datetime(2024, 3, 15, 10, 0, 0)


# ── UPI Typologies ───────────────────────────────────────────────────


class TestCollectRequestScam:
    def test_deterministic(self):
        rng1 = np.random.default_rng(42)
        rng2 = np.random.default_rng(42)
        c1 = generate_collect_request_scam(1, rng1, BASE_TIME)
        c2 = generate_collect_request_scam(1, rng2, BASE_TIME)
        assert c1.case_id == c2.case_id
        assert len(c1.transactions) == len(c2.transactions)
        assert c1.transactions == c2.transactions

    def test_has_mules(self):
        rng = np.random.default_rng(99)
        c = generate_collect_request_scam(1, rng, BASE_TIME)
        mules = [l for l in c.labels if l["is_mule"] == 1]
        assert len(mules) >= 1

    def test_has_victims(self):
        rng = np.random.default_rng(99)
        c = generate_collect_request_scam(1, rng, BASE_TIME)
        assert len(c.victims) >= 1

    def test_money_positive(self):
        rng = np.random.default_rng(42)
        c = generate_collect_request_scam(1, rng, BASE_TIME)
        for t in c.transactions:
            assert t[3] > 0  # amount

    def test_has_vpa_metadata(self):
        rng = np.random.default_rng(42)
        c = generate_collect_request_scam(1, rng, BASE_TIME)
        mule_ids = {l["account_id"] for l in c.labels if l["is_mule"] == 1}
        for m in mule_ids:
            if m in c.account_metadata:
                assert "vpa" in c.account_metadata[m]


class TestQRSwap:
    def test_generates_case(self):
        rng = np.random.default_rng(42)
        c = generate_qr_swap_case(1, rng, BASE_TIME)
        assert c.typology == "upi_qr_swap"
        assert len(c.transactions) >= 2  # at least payment + drain

    def test_has_fake_account(self):
        rng = np.random.default_rng(42)
        c = generate_qr_swap_case(1, rng, BASE_TIME)
        mules = [l for l in c.labels if l["is_mule"] == 1]
        assert len(mules) == 1  # only the fake


class TestDigitalArrest:
    def test_repeated_transfers(self):
        rng = np.random.default_rng(42)
        c = generate_digital_arrest_case(1, rng, BASE_TIME)
        # At least 3 victim→mule transfers + 1 mule→off-ramp
        assert len(c.transactions) >= 4

    def test_typology_label(self):
        rng = np.random.default_rng(42)
        c = generate_digital_arrest_case(1, rng, BASE_TIME)
        assert c.typology == "digital_arrest"


class TestRefundFraud:
    def test_initial_small_then_larger(self):
        rng = np.random.default_rng(42)
        c = generate_refund_fraud_case(1, rng, BASE_TIME)
        # First txn should be small initial payment
        assert c.transactions[0][3] < 2001  # amount <= 2000


class TestMuleVPAChurn:
    def test_multiple_mules(self):
        rng = np.random.default_rng(42)
        c = generate_mule_vpa_churn_case(1, rng, BASE_TIME)
        mules = [l for l in c.labels if l["is_mule"] == 1]
        assert len(mules) >= 3  # multiple churned mules + collector

    def test_shared_device(self):
        rng = np.random.default_rng(42)
        c = generate_mule_vpa_churn_case(1, rng, BASE_TIME)
        devices = set()
        for m in c.account_metadata.values():
            if "device_id" in m:
                devices.add(m["device_id"])
        # Shared device among mules
        mule_meta = {k: v for k, v in c.account_metadata.items()
                     if any(l["account_id"] == k and l["is_mule"] == 1
                            for l in c.labels) and "device_id" in v}
        device_ids = [v["device_id"] for v in mule_meta.values()]
        # At least some share a device
        assert len(set(device_ids)) < len(device_ids) or len(device_ids) <= 1


class TestUPIHardNegatives:
    def test_no_mules(self):
        rng = np.random.default_rng(42)
        c = generate_upi_hard_negatives(3, rng, BASE_TIME)
        mules = [l for l in c.labels if l["is_mule"] == 1]
        assert len(mules) == 0

    def test_has_merchants(self):
        rng = np.random.default_rng(42)
        c = generate_upi_hard_negatives(3, rng, BASE_TIME)
        merchants = [a for a in c.accounts if a[1] == "merchant"]
        assert len(merchants) == 3


# ── Device/SIM bipartite graph ───────────────────────────────────────


def _make_accounts(specs):
    """Helper: specs is list of (id, device_id, sim_id)."""
    return [
        Account(
            account_id=s[0],
            account_type="mule",
            device_id=s[1] if len(s) > 1 else None,
            sim_id=s[2] if len(s) > 2 else None,
        )
        for s in specs
    ]


class TestDeviceSIMGraph:
    def test_build_graph(self):
        accs = _make_accounts([
            ("A1", "D1", "S1"),
            ("A2", "D1", "S2"),
            ("A3", "D2", "S1"),
        ])
        dev_map, sim_map = build_device_sim_graph(accs)
        assert dev_map["D1"] == {"A1", "A2"}
        assert dev_map["D2"] == {"A3"}
        assert sim_map["S1"] == {"A1", "A3"}
        assert sim_map["S2"] == {"A2"}

    def test_flag_device_threshold(self):
        accs = _make_accounts([
            ("A1", "D1", None),
            ("A2", "D1", None),
            ("A3", "D1", None),
            ("A4", "D2", None),
        ])
        flags = flag_suspicious_devices(accs, min_accounts=3)
        assert len(flags) == 1
        assert flags[0]["device_id"] == "D1"
        assert flags[0]["count"] == 3

    def test_flag_sim_threshold(self):
        accs = _make_accounts([
            ("A1", None, "S1"),
            ("A2", None, "S1"),
            ("A3", None, "S1"),
            ("A4", None, "S1"),
            ("A5", None, "S2"),
        ])
        flags = flag_suspicious_sims(accs, min_accounts=3)
        assert len(flags) == 1
        assert flags[0]["sim_id"] == "S1"
        assert flags[0]["count"] == 4

    def test_device_clusters(self):
        accs = _make_accounts([
            ("A1", "D1", None),
            ("A2", "D1", None),
            ("A3", "D2", None),
            ("A4", "D2", None),
            ("A5", "D3", None),
        ])
        clusters = get_device_clusters(accs, min_accounts=2)
        assert len(clusters) == 2

    def test_combined_links(self):
        accs = _make_accounts([
            ("A1", "D1", "S1"),
            ("A2", "D1", "S2"),
            ("A3", "D2", "S1"),
        ])
        links = combined_entity_links(accs, min_accounts=2)
        assert len(links) >= 2  # at least 1 device + 1 sim link
        types = {l["link_type"] for l in links}
        assert "device" in types
        assert "sim" in types

    def test_no_flags_below_threshold(self):
        accs = _make_accounts([
            ("A1", "D1", "S1"),
            ("A2", "D2", "S2"),
        ])
        flags = flag_suspicious_devices(accs, min_accounts=3)
        assert len(flags) == 0

    def test_empty_accounts(self):
        dev_map, sim_map = build_device_sim_graph([])
        assert dev_map == {}
        assert sim_map == {}


# ── Camouflage testing ───────────────────────────────────────────────


class TestCamouflage:
    def test_slow_forwarding_increases_time(self):
        rng = np.random.default_rng(42)
        case = generate_collect_request_scam(10, rng, BASE_TIME)
        rng2 = np.random.default_rng(99)
        noisy = add_camouflage_noise(case, rng2, noise_type="slow")
        # Mule outbound txns should have later timestamps
        mule_ids = {l["account_id"] for l in case.labels if l["is_mule"] == 1}
        for orig, noised in zip(case.transactions, noisy.transactions):
            if orig[1] in mule_ids:
                orig_ts = datetime.fromisoformat(orig[4])
                noisy_ts = datetime.fromisoformat(noised[4])
                assert noisy_ts >= orig_ts

    def test_irregular_adds_transactions(self):
        rng = np.random.default_rng(42)
        case = generate_collect_request_scam(11, rng, BASE_TIME)
        rng2 = np.random.default_rng(99)
        noisy = add_camouflage_noise(case, rng2, noise_type="irregular")
        assert len(noisy.transactions) > len(case.transactions)
        assert len(noisy.accounts) > len(case.accounts)

    def test_mixed_applies_both(self):
        rng = np.random.default_rng(42)
        case = generate_collect_request_scam(12, rng, BASE_TIME)
        rng2 = np.random.default_rng(99)
        noisy = add_camouflage_noise(case, rng2, noise_type="mixed")
        assert len(noisy.transactions) > len(case.transactions)

    def test_evaluate_impact(self):
        labels = {"A1": 1, "A2": 0, "A3": 1, "A4": 0}
        clean_scores = {"A1": 0.9, "A2": 0.1, "A3": 0.8, "A4": 0.2}
        noisy_scores = {"A1": 0.6, "A2": 0.1, "A3": 0.3, "A4": 0.2}
        result = evaluate_camouflage_impact(clean_scores, noisy_scores, labels,
                                             threshold=0.5)
        assert result["clean"]["recall"] == 1.0
        assert result["noisy"]["recall"] < result["clean"]["recall"]
        assert result["degradation"]["recall_drop"] > 0


# ── Account model vpa/sim_id fields ─────────────────────────────────


class TestAccountFields:
    def test_vpa_optional_default_none(self):
        a = Account(account_id="X", account_type="mule")
        assert a.vpa is None
        assert a.sim_id is None

    def test_vpa_set(self):
        a = Account(account_id="X", account_type="mule",
                     vpa="user@upi", sim_id="SIM123")
        assert a.vpa == "user@upi"
        assert a.sim_id == "SIM123"
