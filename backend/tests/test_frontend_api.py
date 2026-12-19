"""Tests for read-only API endpoints powering React frontend Screens 1-11."""

import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from tests.auth_helpers import create_and_login_client, approve_via_maker_checker, confirm_test_bank_hold

client: TestClient


@pytest.fixture(autouse=True)
def _login_client():
    global client
    client = create_and_login_client(role="supervisor")
    yield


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
        assert a1["scoring_mode"] == "hybrid"
        parts = a1["score_breakdown"]
        score = sum(parts["components"][k] * w for k, w in parts["weights"].items())
        assert a1["risk_score"] == pytest.approx(score, abs=.005)
        assert all(r["method"] == "xgboost_tree_shap" for r in a1["shap_reasons"])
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

        r_app = approve_via_maker_checker(client, cid, ["Z"])
        assert r_app.status_code == 200

        r_post = client.get(f"/cases/{cid}/freeze-list")
        assert "Z" in r_post.json()["approved_accounts"]

        r_audit = client.get("/audit/verify")
        assert r_audit.status_code == 200
        assert r_audit.json()["valid"] is True
        assert r_audit.json()["tampered_index"] is None


class TestScreens6To10Routes:
    def test_agents_trace_before_and_after_supervisor_gate(self):
        cid = _load_case()
        r_pre = client.get(f"/cases/{cid}/agents")
        assert r_pre.status_code == 200
        pre = r_pre.json()
        assert pre["approval_granted"] is False
        assert pre["case_status"] == "AWAITING_APPROVAL"
        assert [a["name"] for a in pre["agents"]] == [
            "TriageAgent",
            "TracerAgent",
            "AnalystAgent",
            "EntityResolverAgent",
            "RecoveryAgent",
            "LegalAgent",
            "ReportAgent",
        ]
        assert pre["agents"][5]["status"] == "BLOCKED_AT_GATE"
        assert pre["agents"][6]["status"] == "BLOCKED_AT_GATE"

        r_app = approve_via_maker_checker(client, cid, ["Z"])
        assert r_app.status_code == 200

        r_post = client.get(f"/cases/{cid}/agents")
        assert r_post.status_code == 200
        post = r_post.json()
        assert post["approval_granted"] is True
        assert post["case_status"] == "AWAITING_BANK"
        assert post["agents"][5]["status"] == "COMPLETED"
        assert post["agents"][6]["status"] == "AWAITING_BANK"
        assert len(post["legal_notices"]) >= 1

        from tests.auth_helpers import confirm_test_bank_hold
        assert confirm_test_bank_hold(client, r_app.json()).status_code == 200
        r_closed = client.get(f"/cases/{cid}/agents")
        assert r_closed.status_code == 200
        closed = r_closed.json()
        assert closed["case_status"] == "CLOSED"
        assert closed["agents"][6]["status"] == "COMPLETED"
        assert closed["final_report"]["top_collector"] == "Z"
        assert closed["final_report"]["total_recovered"] > 0

    def test_evidence_and_audit_bundle(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/evidence")
        assert r.status_code == 200
        ev = r.json()
        assert ev["chain_valid"] is True
        assert ev["bundle_valid"] is True
        assert ev["merkle_leaf_count"] == 5
        assert len(ev["merkle_root"]) == 64
        assert "tamper" in ev["tamper_check_summary"].lower()

    def test_crypto_watchlist_matches_offramp(self):
        cid = _load_case()
        r = client.get(f"/cases/{cid}/crypto")
        assert r.status_code == 200
        body = r.json()
        assert body["is_synthetic"] is True
        assert body["matched_count"] >= 1
        off = next(m for m in body["matches"] if m["account_id"] == "OFFRAMP")
        assert off["matched"] is True
        assert off["inflow_amount"] == 1_800_000
        assert "1,800,000" in off["str_snippet"]

    def test_copilot_accepts_z_24h_and_rejects_write_requests(self):
        cid = _load_case()
        r_ok = client.post(
            f"/cases/{cid}/copilot",
            json={"query": "Who sent money to Z in 24 hours?"},
        )
        assert r_ok.status_code == 200
        ok = r_ok.json()
        assert ok["accepted"] is True
        assert ok["intent"] == "senders_to_node"
        assert ok["parameters"]["node"] == "Z"
        senders = {row["sender"] for row in ok["data"]}
        assert senders == {"CO_X", "CO_Y", "A2"}

        r_rej = client.post(
            f"/cases/{cid}/copilot",
            json={"query": "freeze account Z immediately"},
        )
        assert r_rej.status_code == 200
        rej = r_rej.json()
        assert rej["accepted"] is False
        assert "rejected" in rej["rejection_reason"].lower()

    def test_legal_rag_endpoint_for_account_and_custom_query(self):
        cid = _load_case()
        r_acct = client.get(f"/cases/{cid}/legal", params={"account_id": "A1"})
        assert r_acct.status_code == 200
        acct_leg = r_acct.json()
        assert acct_leg["total_chunks_indexed"] > 0
        assert len(acct_leg["citations"]) > 0
        assert all("document" in c and "score" in c for c in acct_leg["citations"])

        r_out = client.get(
            f"/cases/{cid}/legal",
            params={"query": "quantum gravity black hole equations"},
        )
        assert r_out.status_code == 200
        assert r_out.json()["citations"] == []
