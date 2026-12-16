import json
from types import SimpleNamespace as N

from kautilya.copilot import brief, review
from tests.auth_helpers import create_and_login_client


def test_review_requires_matching_source_and_amount():
    rows = [dict(label="Reported loss", detail="₹5,00,000"),
            dict(label="Recovery estimate", detail="₹3,00,000")]
    text = "[E1] Reported loss is ₹500000.\n[E2] Estimate is INR 300000.\n[E2] Verify availability."
    assert len(review.findings(text, rows)) == 3
    for bad in ("[E3] Missing", "[E1] Loss ₹300000", "[E2] Estimate INR 300000 crore",
                "[E2] Bank confirmed the amount", "[E1] Account A3", "Uncited sentence"):
        assert not review.findings(text+"\n"+bad, rows)
    assert not review.findings(text.replace("₹500000", "₹300000"), rows)


def test_request_amounts_and_references():
    record = N(id="req", dispatched_at="today", bank_confirmation_reference="ref",
               bank_confirmation_sha256="a"*64, bank_confirmed_amounts={"Z":250000},
               target_accounts=[dict(account_id="Z", held_amount=499999)])
    rows = review.request_rows([record])
    assert "Partial hold" in rows[1]["detail"] and "₹2,49,999" in rows[2]["detail"]
    record.bank_confirmation_reference = None
    assert "Missing" in review.request_rows([record])[1]["detail"]


def test_extraction_rejects_invented_fields():
    data = dict.fromkeys(review.FIELDS)
    data["Reported loss"] = "₹500"
    assert review.complaint_fields(json.dumps(data), "నష్టం ₹500")
    data["Channel"] = "Phone"
    assert not review.complaint_fields(json.dumps(data), "నష్టం ₹500")


def test_new_tools(monkeypatch):
    client = create_and_login_client(role="investigator")
    case = client.post("/cases/demo/load").json()["case_id"]
    url = f"/cases/{case}/copilot/brief"
    monkeypatch.setattr(brief, "generate", lambda *_:"Review the ledger.")
    for task in ("bank", "report"):
        response = client.post(url, json={"task":task})
        assert response.status_code == 200 and response.json()["sources"]
    for task in ("complaint", "nexus"):
        assert client.post(url, json={"task":task}).status_code == 422
    question = "Has the bank secured funds yet?"
    response = client.post(url, json={"task":"ask","question":question}).json()
    assert response["mode"] == "ledger" and "No verified bank hold" in response["text"]
    assert client.post(url.replace("/brief","/manual"), json={"question":question}).status_code == 422
    review.remember_scan("first", N(bridge_accounts=["X"]))
    assert review.nexus_rows("first") and not review.nexus_rows("second")

def test_financial_claims():
    source = "Estimate INR 1300000. No acknowledgment."
    for outcome in ("has secured", "has frozen", "has credited", "returned", "has confirmed", "recovered"):
        text = f"The bank {outcome} INR 1300000."
        assert not brief.valid_answer(text,source,"What happened?")
        assert not review.supported(text,source)


def test_assignment_isolation_and_revocation():
    from kautilya.api.main import _cases
    from tests.auth_helpers import assign_investigator
    owner = create_and_login_client("investigator")
    other = create_and_login_client("investigator")
    supervisor = create_and_login_client("supervisor")
    case = owner.post("/cases/demo/load").json()["case_id"]
    base = "/cases/"+case
    _cases.invalidate(case)
    assert owner.get(base+"/summary").status_code == 200
    for path in ("/sources","/graph","/reports/pdf","/dispatch/outbox","/evidence","/summary"):
        assert other.get(base+path).status_code == 403
    assert other.post(base+"/copilot/brief",json={"task":"summary"}).status_code == 403
    assert other.post("/freeze-requests",json={"case_id":case}).status_code == 403
    assign_investigator(supervisor, case, other)
    _cases.invalidate(case)
    assert other.get(base+"/summary").status_code == 200
    rid = other.post("/freeze-requests",json={"case_id":case}).json()["id"]
    revoke = {"username":other.get("/auth/me").json()["username"],"grant":False}
    assert other.post(base+"/assignment",json=revoke).status_code == 403
    assert supervisor.post(base+"/assignment",json=revoke).status_code == 200
    assert other.get(base+"/summary").status_code == 403
    assert other.get("/freeze-requests/"+rid).status_code == 403
    assert other.get("/freeze-requests").json()["items"] == []
