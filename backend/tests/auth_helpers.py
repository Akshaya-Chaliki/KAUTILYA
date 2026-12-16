from __future__ import annotations

import uuid

import pyotp
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.auth.service import get_auth_service


def create_and_login_client(
    role: str = "supervisor",
    username: str | None = None,
    display_name: str | None = None,
) -> TestClient:
    svc = get_auth_service()
    uname = username or f"{role}_{uuid.uuid4().hex[:8]}"
    password = f"Pass!{uuid.uuid4().hex[:12]}"
    dname = display_name or f"Test {role.title()}"
    svc.create_user(
        username=uname,
        password=password,
        role=role,
        display_name=dname,
        badge_id=f"BADGE-{role[:3].upper()}",
    )

    c = TestClient(app)
    r1 = c.post("/auth/login", json={"username": uname, "password": password})
    assert r1.status_code == 200, r1.text
    pending = r1.json()["pending_token"]

    r_start = c.post("/auth/enroll/start", json={"pending_token": pending})
    assert r_start.status_code == 200, r_start.text
    secret = r_start.json()["manual_key"]

    code = pyotp.TOTP(secret).now()
    r_conf = c.post(
        "/auth/enroll/confirm",
        json={"pending_token": pending, "code": code},
    )
    assert r_conf.status_code == 200, r_conf.text
    csrf = r_conf.json()["csrf_token"]
    c.headers["X-CSRF-Token"] = csrf
    return c


def assign_investigator(supervisor, case_id, investigator):
    username = investigator.get("/auth/me").json()["username"]
    response = supervisor.post(f"/cases/{case_id}/assignment", json={"username": username, "grant": True})
    assert response.status_code == 200, response.text


def approve_via_maker_checker(supervisor, case_id, account_ids=None):
    """Exercise independent authenticated submission, review, and signing."""
    investigator = create_and_login_client(role="investigator")
    assign_investigator(supervisor, case_id, investigator)
    created = investigator.post("/freeze-requests", json={"case_id": case_id, "account_ids": account_ids})
    assert created.status_code == 200, created.text
    rid = created.json()["id"]
    submitted = investigator.post(f"/freeze-requests/{rid}/submit", json={})
    assert submitted.status_code == 200, submitted.text
    reviewed = supervisor.post(f"/freeze-requests/{rid}/start-review", json={})
    assert reviewed.status_code == 200, reviewed.text
    approved = supervisor.post(f"/freeze-requests/{rid}/approve", json={"reason": "Independent review of sealed evidence"})
    assert approved.status_code == 200, approved.text
    return approved


def confirm_test_bank_hold(supervisor, request):
    """Explicit test bank acknowledgment, separate from request approval."""
    import base64
    import io
    from datetime import datetime, timezone
    from reportlab.pdfgen.canvas import Canvas
    buffer = io.BytesIO()
    canvas = Canvas(buffer)
    canvas.drawString(50, 750, "SYNTHETIC BANK ACKNOWLEDGMENT - TEST ONLY")
    canvas.save()
    rid = request["id"]
    if request["status"] == "LETTERS_SIGNED":
        queued = supervisor.post(f"/freeze-requests/{rid}/dispatch", json={})
        assert queued.status_code == 200, queued.text
    return supervisor.post(f"/freeze-requests/{rid}/confirm-hold", json={
        "reference": "TEST-BANK-ACK-001", "confirmed_on": datetime.now(timezone.utc).date().isoformat(),
        "amounts": {t["account_id"]: t["held_amount"] for t in request["target_accounts"]},
        "evidence_pdf_base64": base64.b64encode(buffer.getvalue()).decode(),
    })
