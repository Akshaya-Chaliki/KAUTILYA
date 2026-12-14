from fastapi.testclient import TestClient
from kautilya.api.main import app
from kautilya.features.behaviour import _compute_dwell
from kautilya.ingestion.validator import Transaction
from tests.auth_helpers import create_and_login_client


def test_split_debits_and_later_credit():
    def txn(minute, amount):
        return Transaction(txn_id=str(minute), from_account="A", to_account="B",
                           amount=amount, timestamp=f"2025-01-01T10:{minute:02d}:00", channel="UPI")
    assert _compute_dwell([txn(5, 80), txn(45, 20)], [txn(1, 100), txn(10, 25), txn(20, 25)], 100) == 15


def test_officer_permissions_and_delay_curve(monkeypatch):
    from unittest.mock import Mock
    from kautilya.api import main
    assert TestClient(app).get("/db/status").status_code in (401, 403)
    viewer = create_and_login_client("viewer")
    assert viewer.get("/db/status").status_code == 403
    assert viewer.post("/cases/demo/load").status_code == 403
    client = create_and_login_client("investigator")
    case_id = client.post("/cases/demo/load").json()["case_id"]
    path = f"/cases/{case_id}/what-if"
    simulate = Mock(wraps=main.what_if)
    monkeypatch.setattr(main, "what_if", simulate)
    curve = client.get(path + "/curve").json()
    assert simulate.call_count == 5
    assert curve == [
        client.get(path, params={"delay_hours": delay}).json() for delay in (0, 2, 4, 6, 8)]
    assert client.post("/reports/verify", content=b"x" * (10 * 1024**2 + 1)).status_code == 413
    assert client.post("/reports/verify", json={"pdf_base64": "!"}).status_code == 400
    client.headers.pop("X-CSRF-Token")
    assert client.post(f"/cases/{case_id}/legal/citations", json={"chunk_id": "sample"}).status_code == 403
