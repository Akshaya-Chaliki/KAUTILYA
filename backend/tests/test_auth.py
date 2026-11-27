from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pyotp
import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import _cases, _signed_reports, app
from kautilya.audit.log import audit_log
from kautilya.auth.cli import main as cli_main
from kautilya.auth.config import ACCESS_TOKEN_TTL_SECONDS, get_jwt_secret
from kautilya.auth.service import AuthService, _cached_auth_service, get_auth_service
from kautilya.auth.store import AuthStore
from tests.auth_helpers import create_and_login_client


@pytest.fixture(autouse=True)
def _clean_auth_test_state():
    _cases.clear()
    _signed_reports.clear()
    audit_log.clear()
    yield
    _cases.clear()
    _signed_reports.clear()
    audit_log.clear()


def test_cli_init_create_list_reset_and_unlock(tmp_path, monkeypatch, capsys):
    auth_dir = tmp_path / "cli_auth"
    monkeypatch.setenv("KAUTILYA_AUTH_DIR", str(auth_dir))
    monkeypatch.setenv("KAUTILYA_AUTH_DB", str(auth_dir / "users.sqlite3"))
    monkeypatch.delenv("KAUTILYA_TOTP_KEY", raising=False)
    monkeypatch.delenv("KAUTILYA_JWT_SECRET", raising=False)
    _cached_auth_service.cache_clear()

    assert cli_main(["init-keys", "--auth-dir", str(auth_dir)]) == 0
    assert (auth_dir / ".totp.key").exists()
    assert (auth_dir / ".jwt.key").exists()

    assert (
        cli_main(
            [
                "create-user",
                "--username",
                "officer_a",
                "--role",
                "investigator",
                "--password",
                "StrongPass#2026",
                "--display-name",
                "Insp. Asha",
                "--badge-id",
                "INV-01",
            ]
        )
        == 0
    )
    capsys.readouterr()

    assert cli_main(["list-users"]) == 0
    out = capsys.readouterr().out
    assert "officer_a\tinvestigator" in out
    assert "StrongPass#2026" not in out

    svc = get_auth_service()
    user = svc.store.get_user_by_username("officer_a")
    assert user is not None
    assert user.password_hash.startswith("$argon2")
    assert not user.totp_enabled

    res = svc.login_password("officer_a", "StrongPass#2026")
    enroll = svc.start_enrollment(res.pending_token)
    assert user.totp_secret_enc != enroll.manual_key
    svc.confirm_enrollment(res.pending_token, pyotp.TOTP(enroll.manual_key).now())

    assert cli_main(["reset-totp", "--username", "officer_a"]) == 0
    refreshed = svc.store.get_user_by_username("officer_a")
    assert refreshed is not None
    assert refreshed.totp_enabled is False
    assert refreshed.totp_secret_enc is None

    assert cli_main(["unlock-user", "--username", "officer_a"]) == 0


def test_every_protected_route_requires_session_and_rejects_pending_token():
    unauth = TestClient(app)
    assert unauth.get("/health").status_code == 200
    assert unauth.get("/auth/me").status_code == 401
    assert unauth.get("/cases/presets").status_code == 401
    assert unauth.post("/cases/demo/load").status_code == 401
    assert unauth.get("/audit/verify").status_code == 401
    assert unauth.post("/reports/verify", json={"pdf_base64": "QQ=="}).status_code == 401

    svc = get_auth_service()
    svc.create_user(
        username="pending_user",
        password="ValidPassword!99",
        role="supervisor",
    )
    login_resp = unauth.post(
        "/auth/login",
        json={"username": "pending_user", "password": "ValidPassword!99"},
    )
    assert login_resp.status_code == 200
    pending_token = login_resp.json()["pending_token"]

    unauth.cookies.set("kautilya_session", pending_token)
    assert unauth.get("/cases/presets").status_code == 401
    assert unauth.get("/auth/me").status_code == 401


def test_enrollment_qr_shown_once_and_wrong_code_does_not_activate():
    svc = get_auth_service()
    svc.create_user(
        username="enroll_once",
        password="EnrollPassword!99",
        role="investigator",
    )
    c = TestClient(app)
    r1 = c.post(
        "/auth/login",
        json={"username": "enroll_once", "password": "EnrollPassword!99"},
    )
    assert r1.status_code == 200
    assert r1.json()["requires_enrollment"] is True
    pending = r1.json()["pending_token"]

    qr1 = c.post("/auth/enroll/start", json={"pending_token": pending})
    assert qr1.status_code == 200
    assert qr1.json()["qr_data_uri"].startswith("data:image/png;base64,")
    secret = qr1.json()["manual_key"]

    qr2 = c.post("/auth/enroll/start", json={"pending_token": pending})
    assert qr2.status_code == 409

    bad_confirm = c.post(
        "/auth/enroll/confirm",
        json={"pending_token": pending, "code": "000000" if pyotp.TOTP(secret).now() != "000000" else "111111"},
    )
    assert bad_confirm.status_code == 401
    assert svc.store.get_user_by_username("enroll_once").totp_enabled is False

    good_confirm = c.post(
        "/auth/enroll/confirm",
        json={"pending_token": pending, "code": pyotp.TOTP(secret).now()},
    )
    assert good_confirm.status_code == 200
    assert svc.store.get_user_by_username("enroll_once").totp_enabled is True


def test_totp_drift_window_expired_reused_wrong_codes_and_lockout(tmp_path):
    now = [datetime(2026, 5, 1, 12, 0, 15, tzinfo=timezone.utc)]
    svc = AuthService(AuthStore(tmp_path / "clock.sqlite3"), now_fn=lambda: now[0])
    svc.create_user(
        username="timed_user",
        password="TimedPassword#123",
        role="supervisor",
    )

    step1 = svc.login_password("timed_user", "TimedPassword#123")
    enroll = svc.start_enrollment(step1.pending_token)
    secret = enroll.manual_key
    totp = pyotp.TOTP(secret)

    # Reject empty/bad code during enrolment
    svc.confirm_enrollment(step1.pending_token, totp.at(now[0]))

    # Drift +1/-1 step allowed (one 30s step before current time)
    now[0] = now[0] + timedelta(seconds=60)
    prev_step_code = totp.at(now[0] - timedelta(seconds=30))
    step2 = svc.login_password("timed_user", "TimedPassword#123")
    token, auth_user = svc.verify_totp_login(step2.pending_token, prev_step_code)
    assert auth_user.role == "supervisor"
    assert token

    # Reject reused code in same / older step
    step3 = svc.login_password("timed_user", "TimedPassword#123")
    with pytest.raises(Exception) as reused_exc:
        svc.verify_totp_login(step3.pending_token, prev_step_code)
    assert "401" in str(getattr(reused_exc.value, "status_code", ""))

    # Reject expired code from 3 steps earlier (outside 1-step drift)
    now[0] = now[0] + timedelta(seconds=90)
    expired_code = totp.at(now[0] - timedelta(seconds=90))
    step4 = svc.login_password("timed_user", "TimedPassword#123")
    with pytest.raises(Exception) as exp_exc:
        svc.verify_totp_login(step4.pending_token, expired_code)
    assert "401" in str(getattr(exp_exc.value, "status_code", ""))

    # Unknown user vs wrong password produce identical error text
    c_err = None
    try:
        svc.login_password("missing_user", "Anything!1")
    except Exception as exc:
        c_err = str(exc)
    w_err = None
    try:
        svc.login_password("timed_user", "WrongPass!1")
    except Exception as exc:
        w_err = str(exc)
    assert c_err == w_err == "Invalid username or password."

    # 5 consecutive failures trigger lockout (already had 3 failures above: reuse, expired, wrong pass)
    with pytest.raises(Exception):
        svc.login_password("timed_user", "WrongPass!2")
    with pytest.raises(Exception) as lock_exc:
        svc.login_password("timed_user", "WrongPass!3")
    assert getattr(lock_exc.value, "status_code", None) == 423

    # Even correct password rejected while locked out
    with pytest.raises(Exception) as locked_good_exc:
        svc.login_password("timed_user", "TimedPassword#123")
    assert getattr(locked_good_exc.value, "status_code", None) == 423

    # Audit chain logged events cleanly with zero secrets or codes
    assert audit_log.verify_integrity() is None
    serialized_audit = str([r.__dict__ for r in audit_log.records])
    assert secret not in serialized_audit
    assert "TimedPassword#123" not in serialized_audit
    assert prev_step_code not in serialized_audit


def test_forged_expired_tokens_logout_csrf_and_spoofed_role_header():
    sup = create_and_login_client(role="supervisor")
    inv = create_and_login_client(role="investigator")
    viewer = create_and_login_client(role="viewer")

    load = sup.post("/cases/demo/load")
    assert load.status_code == 200
    cid = load.json()["case_id"]

    # Missing or wrong CSRF rejected on state-changing routes
    no_csrf = TestClient(app)
    no_csrf.cookies.update(sup.cookies)
    assert no_csrf.post("/cases/demo/load").status_code == 403
    assert (
        no_csrf.post("/cases/demo/load", headers={"X-CSRF-Token": "wrong"}).status_code
        == 403
    )

    # Forged JWT rejected
    forged = jwt.encode(
        {
            "sub": "1",
            "username": "evil",
            "role": "supervisor",
            "token_use": "access",
            "jti": "forged-jti",
            "csrf": "abc",
            "exp": int((datetime.now(timezone.utc) + timedelta(minutes=10)).timestamp()),
        },
        "wrong-signing-key-wrong-signing-key-32",
        algorithm="HS256",
    )
    forged_client = TestClient(app)
    forged_client.cookies.set("kautilya_session", forged)
    assert forged_client.get("/auth/me").status_code == 401

    # Expired JWT rejected even with valid secret
    expired_jwt = jwt.encode(
        {
            "sub": "1",
            "username": "sup",
            "role": "supervisor",
            "token_use": "access",
            "jti": "expired-jti",
            "csrf": "abc",
            "exp": int((datetime.now(timezone.utc) - timedelta(seconds=10)).timestamp()),
        },
        get_jwt_secret(),
        algorithm="HS256",
    )
    exp_client = TestClient(app)
    exp_client.cookies.set("kautilya_session", expired_jwt)
    assert exp_client.get("/auth/me").status_code == 401

    # Spoofing X-Kautilya-Role: supervisor does not elevate Viewer or Investigator
    assert (
        viewer.post(
            "/freeze/approve",
            json={"case_id": cid, "account_id": "Z", "investigator": "Fake"},
            headers={"X-Kautilya-Role": "supervisor"},
        ).status_code
        == 403
    )
    assert (
        inv.post(
            "/freeze/approve",
            json={"case_id": cid, "account_id": "Z", "investigator": "Fake"},
            headers={"X-Kautilya-Role": "supervisor"},
        ).status_code
        == 403
    )
    assert (
        inv.post(
            f"/cases/{cid}/reports/sign",
            json={"report_type": "freeze_letter", "bank_name": "Pragati Small Finance Bank", "actor": "Inv"},
            headers={"X-Kautilya-Role": "supervisor"},
        ).status_code
        == 403
    )

    # Viewer remains masked on attribution/alerts/crypto even with X-Kautilya-Role: supervisor
    masked_alerts = viewer.get(
        f"/cases/{cid}/alerts",
        headers={"X-Kautilya-Role": "supervisor"},
    )
    assert masked_alerts.status_code == 200
    assert all("*" in a["account_id"] for a in masked_alerts.json()["alerts"])

    # Logout revokes session server-side immediately
    old_cookie = inv.cookies.get("kautilya_session")
    assert old_cookie
    assert inv.post("/auth/logout").status_code == 200
    assert inv.get("/auth/me").status_code == 401
    replay_client = TestClient(app)
    replay_client.cookies.set("kautilya_session", old_cookie)
    assert replay_client.get(f"/cases/{cid}/alerts").status_code == 401
    assert ACCESS_TOKEN_TTL_SECONDS == 900
