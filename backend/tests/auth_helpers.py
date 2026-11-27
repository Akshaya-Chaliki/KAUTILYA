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
