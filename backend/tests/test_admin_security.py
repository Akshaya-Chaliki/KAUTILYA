"""R4 regression tests against disposable stores and genuine TOTP sessions."""
import sqlite3
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.api import security
from kautilya.auth.service import get_auth_service
from kautilya.auth.store import AuthStore
from tests.auth_helpers import create_and_login_client, assign_investigator


def test_admin_is_audit_only_and_denials_are_visible():
    admin = create_and_login_client("admin", "audit_admin")
    owner = create_and_login_client("investigator", "officer_one")
    other = create_and_login_client("investigator", "officer_two")
    supervisor = create_and_login_client("supervisor")
    viewer = create_and_login_client("viewer")
    assert admin.get("/auth/me").json()["role"] == "admin"
    case_id = owner.post("/cases/demo/load").json()["case_id"]
    graph = f"/cases/{case_id}/graph"
    assert owner.get(graph).status_code == 200
    for client in [owner, other, supervisor, viewer]:
        assert client.get("/admin/audit").status_code == 403
    assert admin.post("/cases/demo/load").status_code == 403
    assert admin.get(graph).status_code == 403
    assert admin.get("/supervisor/stats").status_code == 403
    assert admin.get("/cases/presets").status_code == 403
    assert other.get(graph).status_code == 403
    rid = owner.post("/freeze-requests", json={"case_id": case_id}).json()["id"]
    path = f"/freeze-requests/{rid}/bank-replies"
    assert other.get(path).status_code == 403
    assert owner.get(path).status_code == 200
    assign_investigator(supervisor, case_id, other)
    assert other.get(graph).status_code == 200
    assert other.get(path).status_code == 403
    assert admin.post(f"/freeze-requests/{rid}/approve", json={}).status_code == 403
    marker = "PRIVATE-TEST-100020"
    assert owner.get(f"/cases/{case_id}/accounts/{marker}?x={marker}").status_code == 404
    journal = admin.get("/admin/audit")
    assert journal.status_code == 200
    assert marker not in journal.text and case_id not in journal.text and rid not in journal.text
    assert "csrf_token" not in journal.text and "password" not in journal.text
    events = journal.json()["events"]
    assert any(r["actor"] == "officer_two" and r["status"] == 403 and
               r["action"] == "GET /cases/{case_id}/graph" and r["resource"] for r in events)
    assert any(r["action"].endswith("/assignment") and r["status"] == 200 for r in events)
    first = admin.get("/admin/audit?limit=2&outcome=denied").json()
    assert first["before"] and len(first["events"]) == 2
    next_page = admin.get("/admin/audit", params={"before": first["before"], "outcome":"denied"}).json()
    assert all(r["id"] < first["before"] and r["status"] == 403 for r in next_page["events"])
    assert admin.post("/auth/logout").status_code == 200
    assert admin.get("/admin/audit").status_code == 401


def test_rate_limit_is_per_officer_and_recovers(monkeypatch):
    user = create_and_login_client("supervisor")
    admin = create_and_login_client("admin")
    monkeypatch.setitem(security.LIMITS, "read", 2)
    assert [user.get("/cases/presets").status_code for _ in range(2)] == [200, 200]
    blocked = user.get("/cases/presets")
    assert blocked.status_code == 429 and 0 < int(blocked.headers["retry-after"]) <= 60
    assert admin.get("/admin/audit?outcome=limited").json()["events"][0]["status"] == 429
    with get_auth_service().store._connect() as db:
        db.execute("UPDATE request_windows SET expires=0")
    assert user.get("/cases/presets").status_code == 200


def test_input_not_reflected_and_login_throttled(monkeypatch):
    client = TestClient(app)
    monkeypatch.setitem(security.LIMITS, "authentication", 1)
    marker = "SECRET-MARKER"
    body = {"username":"nobody","password":marker*100}
    invalid = client.post("/auth/login", json=body)
    assert invalid.status_code == 422 and marker not in invalid.text
    assert client.post("/auth/login", json=body).status_code == 429


def test_upgrade_preserves_existing_user_and_session(tmp_path):
    path = tmp_path / "legacy.db"
    store = AuthStore(path)
    with store._connect() as db:
        schema = db.execute("SELECT sql FROM sqlite_master WHERE name='users'").fetchone()[0]
        db.execute("DROP TABLE users")
        db.execute(schema.replace(", 'admin'", ""))
    old = store.create_user(username="legacy", display_name="Old", badge_id="A", role="viewer",
                            password_hash="old-hash", now_iso="2026-01-01")
    with store._connect() as db:
        db.execute("INSERT INTO sessions VALUES ('s',?,'test','2030-01-01',NULL)", (old.id,))
    upgraded = AuthStore(path)
    assert upgraded.get_user_by_id(old.id) == old
    with upgraded._connect() as db:
        assert db.execute("SELECT user_id FROM sessions").fetchone()[0] == old.id
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
    upgraded.create_user(username="audit", display_name="Admin", badge_id="B", role="admin",
                         password_hash="test-hash", now_iso="2026-01-01")


def test_viewer_and_audit_do_not_expose_raw_ledger_references():
    officer = create_and_login_client("investigator")
    viewer = create_and_login_client("viewer")
    admin = create_and_login_client("admin")
    ledger = ("txn_id,from_account,to_account,amount,timestamp,channel\n"
              "SECRETREF123,ACCT1000258,ACCT5000258,500,2026-12-19T08:00:00,UPI\n"
              "SECRETREF456,ACCT5000258,OFFRAMP123,250,2026-12-19T08:05:00,ATM")
    case = officer.post("/cases/upload", json={"transactions_csv_text":ledger}).json()["case_id"]
    for path in ("graph", "alerts", "replay", "agents", "evidence"):
        response = viewer.get(f"/cases/{case}/{path}")
        assert response.status_code == 200
        assert "SECRETREF" not in response.text and "ACCT5000258" not in response.text
    assert "SECRETREF" in officer.get(f"/cases/{case}/graph").text
    journal = admin.get("/admin/audit").text
    assert "SECRETREF" not in journal and "ACCT5000258" not in journal
    assert admin.get("/admin/audit?limit=101").status_code == 422


def test_all_officer_routes_require_auth_dependency():
    from fastapi.routing import APIRoute
    from kautilya.api.roles import get_current_user

    def requires_session(dependency):
        return dependency.call == get_current_user or any(requires_session(d) for d in dependency.dependencies)

    public = {"/health", "/risk-policy", "/auth/login", "/auth/enroll/start", "/auth/enroll/confirm",
              "/auth/verify-totp", "/freeze-requests/bank/access", "/freeze-requests/bank/respond",
              "/copilot/colab/exchange"}
    routes = [route for route in app.routes if isinstance(route, APIRoute)]
    assert len(routes) > 20
    for route in routes:
        if route.path not in public:
            assert requires_session(route.dependant), route.path


def test_isolated_env_secrets_and_hashed_password(tmp_path, monkeypatch):
    import secrets
    from cryptography.fernet import Fernet
    from kautilya.auth.config import get_jwt_secret, get_totp_fernet_key
    key = Fernet.generate_key()
    secret = secrets.token_urlsafe(48)
    env = tmp_path / "auth.env"
    env.write_text(f"KAUTILYA_JWT_SECRET={secret}\nKAUTILYA_TOTP_KEY={key.decode()}\n")
    monkeypatch.setenv("KAUTILYA_AUTH_ENV_FILE", str(env))
    monkeypatch.delenv("KAUTILYA_JWT_SECRET")
    monkeypatch.delenv("KAUTILYA_TOTP_KEY")
    assert get_jwt_secret() == secret
    assert get_totp_fernet_key() == key
    admin = create_and_login_client("admin", "audit_key_test")
    user = get_auth_service().store.get_user_by_username("audit_key_test")
    assert user.password_hash.startswith("$argon2")
    report = admin.get("/admin/audit").text
    assert all(value not in report for value in (secret, key.decode(), user.password_hash, user.totp_secret_enc))


def test_private_headers_on_success_denial_and_audit_outage(monkeypatch):
    client = create_and_login_client("investigator")
    def unavailable(*args):
        raise sqlite3.OperationalError("sensitive database path")
    ok = client.get("/auth/me")
    denied = client.get("/admin/audit")
    monkeypatch.setattr(security, "record_access", unavailable)
    failure = client.get("/auth/me")
    assert [ok.status_code, denied.status_code, failure.status_code] == [200, 403, 503]
    assert "sensitive database path" not in failure.text
    for response in (ok, denied, failure):
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-content-type-options"] == "nosniff"


def test_revocation_denies_existing_session_and_preserves_private_audit_trail():
    owner = create_and_login_client("investigator", "case_owner")
    officer = create_and_login_client("investigator", "assigned_officer")
    supervisor = create_and_login_client("supervisor")
    admin = create_and_login_client("admin")
    case_id = owner.post("/cases/demo/load").json()["case_id"]
    base = f"/cases/{case_id}"
    assign_investigator(supervisor, case_id, officer)
    assert officer.get(base + "/graph").status_code == 200

    revoke = {"username": "assigned_officer", "grant": False}
    assert supervisor.post(base + "/assignment", json=revoke).status_code == 200
    # The session stays valid, but the officer loses access immediately.
    assert officer.get("/auth/me").status_code == 200
    marker = "PRIVATE-QUERY-721"
    denied = officer.get(base + "/graph", params={"note": marker})
    assert denied.status_code == 403
    assert owner.get(base + "/graph").status_code == 200

    journal = admin.get("/admin/audit")
    assert journal.status_code == 200
    assert case_id not in journal.text and marker not in journal.text
    events = [e for e in journal.json()["events"]
              if e["actor"] == "assigned_officer" and e["action"] == "GET /cases/{case_id}/graph"]
    assert [e["status"] for e in events] == [403, 200]
    assert events[0]["resource"] and events[0]["resource"] == events[1]["resource"]
    assert all(e["occurred_at"] and e["role"] == "investigator" for e in events)
