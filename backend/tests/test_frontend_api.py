"""Tests for read-only API endpoints powering React frontend Screens 1-5."""

from fastapi.testclient import TestClient

from kautilya.api.main import app

client = TestClient(app)


def _load_case() -> str:
    r = client.post("/cases/demo/load")
    assert r.status_code == 200
    return r.json()["case_id"]


class TestEnrichedAlertsAndGraph:
    def test_alerts_include_role_shap_and_text(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/alerts")
        assert r.status_code == 200
        alerts = r.json()["alerts"]
        a1 = next(a for a in alerts if a["account_id"] == "A1")
        assert a1["role"] == "mule"
        assert a1["ptr"] == 0.968
        assert 95.5 <= a1["risk_score"] <= 96.6
        assert a1["risk_level"] == "HIGH"
        assert "HIGH RISK" in a1["alert_text"]
        assert len(a1["shap_reasons"]) > 0
        assert all("contribution_pct" in s for s in a1["shap_reasons"])

    def test_graph_includes_top_collector_and_paths(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/graph")
        assert r.status_code == 200
        body = r.json()
        assert body["top_collector"] == "Z"
        assert len(body["nodes"]) == 13
        assert len(body["edges"]) == 14
        assert len(body["victim_offramp_paths"]) > 0
        z_node = next(n for n in body["nodes"] if n["data"]["id"] == "Z")
        assert z_node["data"]["is_top_collector"] is True
        assert z_node["data"]["balance"] == 450_000
        assert all("channel" in e["data"] for e in body["edges"])


class TestAccountDetailReadOnly:
    def test_account_detail_a1_and_offramp(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/accounts/A1")
        assert r.status_code == 200
        d = r.json()
        assert d["account_id"] == "A1"
        assert d["ptr"] == 0.968
        assert isinstance(d["balance"], int)
        assert len(d["shap_reasons"]) > 0
        assert isinstance(d["legal_citations"], list)

        r_off = client.get(f"/cases/{cid}/accounts/OFFRAMP")
        assert r_off.status_code == 200
        assert r_off.json()["crypto_match"] is not None

    def test_account_detail_404(self):
        cid = _load_case()
        assert client.get(f"/cases/{cid}/accounts/MISSING").status_code == 404
        assert client.get("/cases/bad/accounts/A1").status_code == 404


class TestReplayEndpoint:
    def test_replay_returns_14_chronological_steps_with_int_balances(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/replay")
        assert r.status_code == 200
        body = r.json()
        assert body["total_steps"] == 14
        steps = body["steps"]
        assert len(steps) == 14
        timestamps = [s["timestamp"] for s in steps]
        assert timestamps == sorted(timestamps)
        final_balances = steps[-1]["cumulative_balances"]
        assert final_balances["Z"] == 450_000
        assert final_balances["A1"] == 50_000
        assert sum(final_balances.values()) == 0


class TestWhatIfAndAuditVerify:
    def test_what_if_delay_endpoint(self):
        cid = _load_case()
        r0 = client.get(f"/cases/{cid}/what-if", params={"delay_hours": 0})
        assert r0.status_code == 200
        d0 = r0.json()
        assert d0["immediate_recoverable"] == 3_100_000
        assert d0["delayed_recoverable"] == 3_100_000
        assert d0["leakage"] == 0

        r8 = client.get(f"/cases/{cid}/what-if", params={"delay_hours": 8})
        assert r8.status_code == 200
        d8 = r8.json()
        assert d8["delayed_recoverable"] == 1_300_000
        assert d8["leakage"] == 1_800_000
        assert d8["leakage_pct"] > 50.0

    def test_freeze_list_tracks_approved_accounts_and_audit_verifies(self):
        cid = _load_case()
        r_pre = client.get(f"/cases/{cid}/freeze-list")
        assert r_pre.json()["approved_accounts"] == []

        r_app = client.post(
            "/freeze/approve",
            json={"case_id": cid, "account_id": "Z", "investigator": "Supervisor_1"},
            headers={"X-Kautilya-Role": "supervisor"},
        )
        assert r_app.status_code == 200

        r_post = client.get(f"/cases/{cid}/freeze-list")
        assert "Z" in r_post.json()["approved_accounts"]

        r_audit = client.get("/audit/verify")
        assert r_audit.status_code == 200
        assert r_audit.json()["valid"] is True
        assert r_audit.json()["tampered_index"] is None
