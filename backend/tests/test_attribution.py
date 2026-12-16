from __future__ import annotations

from fastapi.testclient import TestClient

from kautilya.api.main import _load_sample_data, app
from kautilya.audit.log import audit_log
from kautilya.ingestion.validator import Transaction
from kautilya.recovery.attribution import attribute_victim_funds


def test_demo_case_traced_pro_rata_matches_expected_table() -> None:
    _, txns, _, victims, offramps = _load_sample_data()
    res = attribute_victim_funds(txns, victims, offramps, method="traced")
    by_id = {v.victim_id: v.proposed_share for v in res.victims}
    assert by_id == {
        "V1": 324397,
        "V2": 304122,
        "V3": 200000,
        "V4": 268518,
        "V5": 202963,
    }
    assert sum(by_id.values()) == 1300000
    assert res.total_held == 1300000
    assert res.total_victim_loss == 3100000
    assert res.unattributed_amount == 0
    assert res.warnings == []


def test_demo_case_loss_pro_rata_matches_expected_table() -> None:
    _, txns, _, victims, offramps = _load_sample_data()
    res = attribute_victim_funds(txns, victims, offramps, method="loss_pro_rata")
    by_id = {v.victim_id: v.proposed_share for v in res.victims}
    assert by_id == {
        "V1": 335484,
        "V2": 314516,
        "V3": 251613,
        "V4": 230645,
        "V5": 167742,
    }
    assert sum(by_id.values()) == 1300000
    assert res.total_held == 1300000


def test_commingled_funds_exact_proportion() -> None:
    txns = [
        Transaction(txn_id="T1", from_account="V1", to_account="M1", amount=100, timestamp="2024-01-15T10:00:00", channel="UPI"),
        Transaction(txn_id="T2", from_account="V2", to_account="M1", amount=200, timestamp="2024-01-15T10:01:00", channel="UPI"),
        Transaction(txn_id="T3", from_account="M1", to_account="OFF", amount=150, timestamp="2024-01-15T10:05:00", channel="NEFT"),
    ]
    res = attribute_victim_funds(txns, {"V1", "V2"}, {"OFF"}, method="traced")
    by_id = {v.victim_id: v.proposed_share for v in res.victims}
    assert by_id == {"V1": 50, "V2": 100}
    assert res.total_held == 150


def test_unattributed_shortfall_and_warning() -> None:
    txns = [
        Transaction(txn_id="T1", from_account="V1", to_account="M1", amount=100, timestamp="2024-01-15T10:00:00", channel="UPI"),
        Transaction(txn_id="T2", from_account="M1", to_account="M2", amount=250, timestamp="2024-01-15T10:05:00", channel="NEFT"),
    ]
    res = attribute_victim_funds(txns, {"V1"}, set(), method="traced")
    assert len(res.warnings) == 1
    assert res.total_held == 250
    assert res.unattributed_amount == 150
    assert res.victims[0].proposed_share == 100
    assert res.victims[0].proposed_share + res.unattributed_amount == res.total_held


def test_cycles_do_not_loop_and_preserve_total() -> None:
    txns = [
        Transaction(txn_id="T1", from_account="V1", to_account="A1", amount=1000, timestamp="2024-01-15T10:00:00", channel="UPI"),
        Transaction(txn_id="T2", from_account="A1", to_account="B1", amount=600, timestamp="2024-01-15T10:05:00", channel="NEFT"),
        Transaction(txn_id="T3", from_account="B1", to_account="A1", amount=300, timestamp="2024-01-15T10:10:00", channel="NEFT"),
    ]
    res = attribute_victim_funds(txns, {"V1"}, set(), method="traced")
    assert res.total_held == 1000
    assert res.victims[0].proposed_share == 1000
    holding = {h.account_id: h.amount for h in res.victims[0].holding_accounts}
    assert holding == {"A1": 700, "B1": 300}
    assert len(res.victims[0].paths) >= 1


def test_equal_timestamps_tie_broken_by_txn_id() -> None:
    txns = [
        Transaction(txn_id="T02", from_account="M1", to_account="OFF", amount=100, timestamp="2024-01-15T10:00:00", channel="NEFT"),
        Transaction(txn_id="T01", from_account="V1", to_account="M1", amount=100, timestamp="2024-01-15T10:00:00", channel="UPI"),
    ]
    res = attribute_victim_funds(txns, {"V1"}, {"OFF"}, method="traced")
    assert res.warnings == []
    assert res.total_held == 0
    assert res.victims[0].proposed_share == 0


def test_zero_held_balance() -> None:
    txns = [
        Transaction(txn_id="T1", from_account="V1", to_account="M1", amount=500, timestamp="2024-01-15T10:00:00", channel="UPI"),
        Transaction(txn_id="T2", from_account="M1", to_account="OFF", amount=500, timestamp="2024-01-15T10:05:00", channel="RTGS"),
    ]
    for method in ("traced", "loss_pro_rata"):
        res = attribute_victim_funds(txns, {"V1"}, {"OFF"}, method=method)
        assert res.total_held == 0
        assert res.victims[0].proposed_share == 0
        assert res.victims[0].share_pct == 0.0


def test_attribution_api_viewer_masking_and_report_audit_log() -> None:
    from tests.auth_helpers import create_and_login_client

    audit_log.clear()
    sup = create_and_login_client(role="supervisor")
    viewer = create_and_login_client(role="viewer")
    inv = create_and_login_client(role="investigator")

    load_resp = sup.post("/cases/demo/load")
    assert load_resp.status_code == 200
    case_id = load_resp.json()["case_id"]
    from tests.auth_helpers import assign_investigator
    assert inv.get(f"/cases/{case_id}/attribution?method=traced").status_code == 403
    assign_investigator(sup, case_id, inv)

    sup_resp = sup.get(f"/cases/{case_id}/attribution?method=traced")
    assert sup_resp.status_code == 200
    sup_data = sup_resp.json()
    assert sup_data["total_held"] == 1300000
    assert sup_data["masked"] is False
    assert [v["victim_id"] for v in sup_data["victims"]] == ["V1", "V2", "V3", "V4", "V5"]

    viewer_resp = viewer.get(f"/cases/{case_id}/attribution?method=traced")
    assert viewer_resp.status_code == 200
    viewer_data = viewer_resp.json()
    assert viewer_data["masked"] is True
    for v in viewer_data["victims"]:
        assert not v["victim_id"].startswith("V")
        for h in v["holding_accounts"]:
            assert "*" in h["account_id"]

    before_count = len(audit_log.records)
    rep_resp = inv.post(
        f"/cases/{case_id}/attribution/report",
        json={"method": "traced", "victim_id": "V1", "actor": "Officer_Rao"},
    )
    assert rep_resp.status_code == 200
    rep_data = rep_resp.json()
    assert rep_data["evidence_hash"]
    assert len(audit_log.records) == before_count + 1
    assert audit_log.verify_integrity() is None
