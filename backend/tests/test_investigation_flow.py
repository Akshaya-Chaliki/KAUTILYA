"""Full synthetic operator workflow with real signing and a transport tripwire."""
import smtplib

from kautilya.config import SAMPLE_DIR
from kautilya.reports.setup_cert import setup_demo_certificate
from tests.auth_helpers import create_and_login_client


def test_upload_to_review_and_audit(tmp_path, monkeypatch):
    attempts = []

    def forbidden(*args, **kwargs):
        attempts.append(True)
        raise AssertionError("Unexpected SMTP connection")

    monkeypatch.setattr(smtplib, "SMTP", forbidden)
    monkeypatch.setattr(smtplib, "SMTP_SSL", forbidden)
    monkeypatch.setenv("KAUTILYA_OFFLINE", "1")
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", "integration-test-only")
    setup_demo_certificate(cert_dir=tmp_path, passphrase="integration-test-only", force=True)
    officer = create_and_login_client("investigator")
    supervisor = create_and_login_client("supervisor")
    uploaded = officer.post("/cases/upload", json={
        "case_name": "Synthetic integration test",
        "accounts_csv_text": (SAMPLE_DIR / "accounts.csv").read_text(encoding="utf-8-sig"),
        "transactions_csv_text": (SAMPLE_DIR / "transactions.csv").read_text(encoding="utf-8-sig"),
    }).raise_for_status().json()
    cid = uploaded["case_id"]
    base = f"/cases/{cid}"
    graph = officer.get(base + "/graph").raise_for_status().json()
    assert len(graph["edges"]) == 14 and graph["victim_offramp_paths"]
    alerts = officer.get(base + "/alerts").raise_for_status().json()["alerts"]
    account = next(row for row in alerts if row["account_id"] == "A1")
    assert account["score_breakdown"] and account["shap_reasons"]
    request = officer.post("/freeze-requests", json={"case_id": cid, "account_ids": ["A1"]})
    rid = request.raise_for_status().json()["id"]
    path = f"/freeze-requests/{rid}"
    officer.post(path + "/submit", json={}).raise_for_status()
    assert officer.post(path + "/start-review", json={}).status_code == 403
    supervisor.post(path + "/start-review", json={}).raise_for_status()
    supervisor.post(path + "/approve", json={"reason":"Synthetic case reviewed against ledger"}).raise_for_status()
    pdf = supervisor.get(base + "/reports/pdf", params={"report_type": "evidence_dossier"})
    assert pdf.raise_for_status().content.startswith(b"%PDF")
    assert supervisor.get("/audit/verify").raise_for_status().json()["valid"]
    events = create_and_login_client("admin").get("/admin/audit").raise_for_status().json()["events"]
    assert any(e["role"] == "investigator" and e["status"] == 403 and e["action"].endswith("/start-review") for e in events)
    assert any(e["role"] == "supervisor" and e["status"] == 200 and e["action"].endswith("/approve") for e in events)
    assert not attempts
