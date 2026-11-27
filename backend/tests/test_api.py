"""Tests for the FastAPI endpoints via TestClient."""

import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from tests.auth_helpers import create_and_login_client


@pytest.fixture()
def sup_client() -> TestClient:
    return create_and_login_client(role="supervisor")


class TestHealth:
    def test_ok(self):
        c = TestClient(app)
        r = c.get("/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"


class TestDemoLoad:
    def test_load_returns_case_id(self, sup_client):
        r = sup_client.post("/cases/demo/load")
        assert r.status_code == 200
        body = r.json()
        assert "case_id" in body
        assert body["num_transactions"] == 14
        assert body["num_accounts"] == 13


@pytest.fixture()
def case_id(sup_client) -> str:
    r = sup_client.post("/cases/demo/load")
    return r.json()["case_id"]


class TestAlerts:
    def test_alerts_200(self, sup_client, case_id):
        r = sup_client.get(f"/cases/{case_id}/alerts")
        assert r.status_code == 200
        alerts = r.json()["alerts"]
        assert len(alerts) > 0

    def test_alerts_sorted_desc(self, sup_client, case_id):
        r = sup_client.get(f"/cases/{case_id}/alerts")
        scores = [a["risk_score"] for a in r.json()["alerts"]]
        assert scores == sorted(scores, reverse=True)

    def test_404_missing_case(self, sup_client):
        r = sup_client.get("/cases/nonexistent/alerts")
        assert r.status_code == 404


class TestGraph:
    def test_graph_200(self, sup_client, case_id):
        r = sup_client.get(f"/cases/{case_id}/graph")
        assert r.status_code == 200
        body = r.json()
        assert len(body["nodes"]) == 13
        assert len(body["edges"]) == 14

    def test_node_has_id_and_type(self, sup_client, case_id):
        r = sup_client.get(f"/cases/{case_id}/graph")
        for node in r.json()["nodes"]:
            assert "id" in node["data"]
            assert "type" in node["data"]


class TestFreezeList:
    def test_freeze_list_200(self, sup_client, case_id):
        r = sup_client.get(f"/cases/{case_id}/freeze-list")
        assert r.status_code == 200
        body = r.json()
        assert body["total_recoverable"] == 1_300_000
        assert body["recovery_share"] == pytest.approx(0.419, abs=0.001)
        assert len(body["freeze_list"]) > 0


class TestFreezeApproval:
    def test_approve_records(self, sup_client, case_id):
        r = sup_client.post("/freeze/approve", json={
            "case_id": case_id,
            "account_id": "Z",
            "investigator": "Inspector Sharma",
        })
        assert r.status_code == 200
        body = r.json()
        assert body["account_id"] == "Z"
        assert body["investigator"] == "Inspector Sharma"
        assert "approved_at" in body

    def test_approve_404_bad_case(self, sup_client):
        r = sup_client.post("/freeze/approve", json={
            "case_id": "nonexistent",
            "account_id": "Z",
            "investigator": "test",
        })
        assert r.status_code == 404
