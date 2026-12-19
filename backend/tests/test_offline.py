"""R3 integration check. Use scripts/run_offline.py --check to also restrict sockets."""
import hashlib
import io
import sys
from time import perf_counter

import pdfplumber
import pytest

from kautilya.config import SAMPLE_DIR, offline_mode
from kautilya.reports.dispatch import demo_mail_enabled, get_smtp_config
from kautilya.reports.setup_cert import setup_demo_certificate
from kautilya.reports.signing import verify_pdf_bytes
from tests.auth_helpers import assign_investigator, create_and_login_client


def extract(content):
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        return " ".join(" ".join(
            page.filter(lambda obj: obj.get("size", 0) < 30).extract_text() or ""
            for page in pdf.pages
        ).split())


def test_disconnected_dossier(tmp_path, monkeypatch):
    if offline_mode() and "run_checks.py" == sys.argv[0]:
        with pytest.raises(PermissionError):
            sys.audit("socket.connect", None, ("192.0.2.1", 443))
    monkeypatch.setenv("KAUTILYA_OFFLINE", "1")
    monkeypatch.setenv("KAUTILYA_DEMO_GMAIL", "1")
    assert not demo_mail_enabled() and not get_smtp_config()["configured"]
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    phrase = "offline-test-only"
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", phrase)
    setup_demo_certificate(cert_dir=tmp_path, passphrase=phrase, force=True)
    sup = create_and_login_client("supervisor")
    officer = create_and_login_client("investigator")
    assert sup.get("/health").json()["offline"]
    assert sup.post("/copilot/colab/exchange", json={}).status_code == 403
    cid = sup.post("/cases/demo/load").json()["case_id"]
    base = f"/cases/{cid}"
    assert officer.post(base + "/views/graph").status_code == 403
    assign_investigator(sup, cid, officer)
    for view in ("graph", "alerts"):
        officer.get(base + "/" + view).raise_for_status()
        officer.post(base + "/views/" + view).raise_for_status()
    sup.post(base + "/views/evidence").raise_for_status()
    from kautilya.copilot import brief

    def missing_model(*args):
        raise brief.NotConfigured()

    monkeypatch.setattr(brief, "generate", missing_model)
    result = officer.post(base + "/copilot/brief", json={"task": "summary"}).raise_for_status()
    assert result.json()["mode"] == "template"
    reports = base + "/reports"
    params = {"report_type": "evidence_dossier"}
    start = perf_counter()
    draft = officer.get(reports + "/pdf", params=params).raise_for_status()
    elapsed = perf_counter() - start
    print(f"Draft {elapsed:.3f}s, {len(draft.content)} bytes")
    assert elapsed < 10
    assert hashlib.sha256(draft.content).hexdigest() == draft.headers["x-pdf-sha256"]
    text = extract(draft.content)
    assert "Money trail" in text and "Evidence inventory" in text
    for i in range(1, 15):
        assert f"T{i:02}" in text
    for name in ("accounts.csv", "transactions.csv"):
        digest = hashlib.sha256((SAMPLE_DIR / name).read_bytes()).hexdigest()
        assert name in text and digest in text.replace(" ", "")
    start = perf_counter()
    meta = sup.post(reports + "/sign", json=params).raise_for_status().json()
    signed = sup.get(reports + "/signed/" + meta["report_number"]).raise_for_status()
    print(f"Sign and retrieve {perf_counter()-start:.3f}s")
    check = verify_pdf_bytes(signed.content, cert_dir=tmp_path, passphrase=phrase)
    assert check.valid and check.signed and check.intact
    bank = "Pragati Small Finance Bank"
    notice = sup.get(reports + "/pdf", params={"report_type":"freeze_letter", "bank_name":bank})
    letter = extract(notice.raise_for_status().content)
    assert "XXXX5527" in letter and "3,50,000" in letter and "KTY-FRL-" in letter
    assert bank in letter and "pending" in letter.lower()
    events = create_and_login_client("admin").get("/admin/audit").json()["events"]
    actions = {(e["role"], e["action"]) for e in events if e["status"] == 200}
    assert ("investigator", "VIEW graph") in actions
    assert ("supervisor", "VIEW evidence") in actions
    assert ("investigator", "GET /cases/{case_id}/reports/pdf") in actions


def test_offline_browser_headers(tmp_path, monkeypatch):
    import uvicorn
    from fastapi.testclient import TestClient
    from scripts import run_offline
    dist = tmp_path / "frontend" / "dist"
    dist.mkdir(parents=True)
    (dist / "index.html").write_text("<html>offline</html>", encoding="utf8")
    monkeypatch.setattr(run_offline, "ROOT", tmp_path)
    # Avoid installing an irreversible process-wide hook in the test runner.
    monkeypatch.setattr(sys, "addaudithook", lambda hook: None)
    monkeypatch.setattr(sys, "argv", ["run_offline.py"])
    monkeypatch.setattr(sys, "path", sys.path.copy())
    monkeypatch.setenv("KAUTILYA_OFFLINE", "1")
    monkeypatch.setenv("KAUTILYA_DEMO_GMAIL", "0")
    def check(server, **options):
        assert options["host"] == "127.0.0.1"
        with TestClient(server) as browser:
            for path in ("/", "/api/health"):
                response = browser.get(path)
                assert response.status_code == 200
                assert "frame-ancestors 'self'" in response.headers["content-security-policy"]
                assert response.headers["referrer-policy"] == "no-referrer"
                assert response.headers["x-frame-options"] == "SAMEORIGIN"
                assert response.headers["x-content-type-options"] == "nosniff"
    monkeypatch.setattr(uvicorn, "run", check)
    run_offline.main()


@pytest.mark.parametrize("event,args", [
    ("socket.connect", (None, ("192.0.2.1", 443))),
    ("socket.connect", (None, ("2001:db8::1", 443, 0, 0))),
    ("socket.sendto", (None, ("192.0.2.1", 53))),
    ("socket.sendmsg", (None, ("2001:db8::1", 53, 0, 0))),
    ("socket.getaddrinfo", ("example.invalid", 443, 0, 0, 0)),
    ("socket.gethostbyname", (b"example.invalid",)),
    ("socket.gethostbyaddr", ("192.0.2.1",)),
])
def test_offline_guard_rejects_external_destinations(event, args):
    """Simulate audit events without opening sockets or performing DNS requests."""
    from scripts.run_offline import restrict_network

    with pytest.raises(PermissionError, match="External connections disabled"):
        restrict_network(event, args)


@pytest.mark.parametrize("host", ["127.0.0.1", "::1", "localhost"])
def test_offline_guard_permits_local_dashboard(host):
    from scripts.run_offline import restrict_network

    restrict_network("socket.getaddrinfo", (host, 8050, 0, 0, 0))
    address = (host, 8050, 0, 0) if host == "::1" else (host, 8050)
    restrict_network("socket.connect", (None, address))
