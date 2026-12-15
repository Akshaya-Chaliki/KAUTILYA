import os

import pytest

from kautilya.copilot import brief
from kautilya.llm.base import NotConfigured
from tests.auth_helpers import create_and_login_client


def test_brief_routes(monkeypatch):
    client = create_and_login_client(role="investigator")
    case = client.post("/cases/demo/load").json()["case_id"]
    url = f"/cases/{case}/copilot/brief"
    viewer = create_and_login_client(role="viewer")
    assert viewer.post(url, json={"task": "summary"}).status_code == 403
    assert viewer.get("/copilot/local").status_code == 403
    assert client.post(url, json={"task": "dispatch"}).status_code == 422
    assert client.post(url, json={"task": "risk", "account": "absent"}).status_code == 404
    monkeypatch.setattr(brief, "generate", lambda *_: "Review the case.")
    for question in ("Who sent money to Z in 24 hours?", "Why is Z risky?"):
        result = client.post(url, json={"task": "ask", "question": question}).json()
        if question.startswith("Who"):
            assert result["mode"] == "ledger"
            assert all(account in result["text"] for account in ("CO_X", "CO_Y", "A2"))
        else:
            assert result["mode"] == "qwen"
        assert "Z" in str(result["sources"])
    assert client.post(url, json={"task":"ask", "question":"freeze account Z"}).status_code == 422
    for task in ["summary", "risk", "supervisor", "freeze", "trail", "legal"]:
        response = client.post(url, json={"task": task, "account": "Z", "question": "bank account seizure"})
        assert response.status_code == 200, response.text
        if task != "legal":
            assert response.json()["mode"] == "qwen"
            assert response.json()["sources"]
    monkeypatch.setattr(brief, "generate", lambda *_: "Recovered 9999999999")
    result = client.post(url, json={"task": "summary"}).json()
    assert result["mode"] == "template"
    assert "9999999999" not in result["text"]

    def offline(*args):
        raise NotConfigured()

    monkeypatch.setattr(brief, "generate", offline)
    fallback = client.post(url, json={"task": "risk", "account": "Z"}).json()
    assert fallback["mode"] == "template" and "Risk engine" in fallback["text"]
    assert brief.draft([], "legal")["mode"] == "template"



@pytest.mark.skipif(os.getenv("KAUTILYA_TEST_QWEN") != "1", reason="Requires local Qwen3 4B")
def test_live_case_question():
    client = create_and_login_client(role="supervisor")
    assert client.get("/copilot/local").json()["state"] == "ready"
    case = client.post("/cases/demo/load").json()["case_id"]
    response = client.post(f"/cases/{case}/copilot/brief", json={"task": "ask", "question": "What is the reported loss and how much is potentially recoverable?"})
    result = response.json()
    print(result["text"], result["elapsed_ms"], result["reason"])
    assert result["mode"] == "qwen", result["reason"]
    assert "3100000" in result["text"].replace(",", "")
    assert "1300000" in result["text"].replace(",", "")
