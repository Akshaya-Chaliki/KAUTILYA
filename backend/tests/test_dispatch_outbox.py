from __future__ import annotations

from email import policy
from email.parser import BytesParser
from unittest.mock import MagicMock

import pytest

from kautilya.api.main import _cases, _dispatch_outbox, _signed_reports
from kautilya.audit.log import audit_log
from kautilya.reports.setup_cert import setup_demo_certificate
from kautilya.reports.signing import verify_pdf_bytes
from tests.auth_helpers import create_and_login_client


@pytest.fixture(autouse=True)
def _clean_state(tmp_path, monkeypatch):
    _cases.clear()
    _signed_reports.clear()
    _dispatch_outbox.clear()
    audit_log.clear()
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    setup_demo_certificate(cert_dir=tmp_path, passphrase="test-passphrase-123", force=True)
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", "test-passphrase-123")
    monkeypatch.delenv("KAUTILYA_SMTP_HOST", raising=False)
    yield
    _cases.clear()
    _signed_reports.clear()
    _dispatch_outbox.clear()
    audit_log.clear()


def _load_demo(client) -> str:
    resp = client.post("/cases/demo/load")
    assert resp.status_code == 200
    return resp.json()["case_id"]


def _first_bank_target(sup_client, case_id: str) -> tuple[str, str]:
    outbox = sup_client.get(f"/cases/{case_id}/dispatch/outbox")
    assert outbox.status_code == 200
    data = outbox.json()
    assert len(data["targets"]) >= 1
    first = data["targets"][0]
    assert first["nodal_email"].endswith(".example")
    return first["bank_name"], first["account_ids"][0]


def test_dispatch_requires_supervisor_and_freeze_approval():
    sup = create_and_login_client(role="supervisor")
    inv = create_and_login_client(role="investigator")
    viewer = create_and_login_client(role="viewer")

    case_id = _load_demo(sup)
    bank_name, acct_id = _first_bank_target(sup, case_id)

    # Viewer and Investigator cannot send official bank dispatches
    for low_client in (viewer, inv):
        resp = low_client.post(
            f"/cases/{case_id}/dispatch/send",
            json={"bank_name": bank_name, "mode": "local_outbox"},
        )
        assert resp.status_code == 403

    # Supervisor cannot dispatch before approving at least one hold for the bank
    pre_resp = sup.post(
        f"/cases/{case_id}/dispatch/send",
        json={"bank_name": bank_name, "mode": "local_outbox"},
    )
    assert pre_resp.status_code == 400
    assert "Approve at least one freeze hold" in pre_resp.json()["detail"]

    # Approve the bank account freeze first (never auto-sends mail on approval)
    approve = sup.post(
        "/freeze/approve",
        json={"case_id": case_id, "account_id": acct_id, "investigator": "Inspector_Rao"},
    )
    assert approve.status_code == 200

    mid_outbox = sup.get(f"/cases/{case_id}/dispatch/outbox").json()
    assert mid_outbox["dispatches"] == []

    # Now Supervisor explicitly dispatches to the Air-Gapped Local Outbox
    send_resp = sup.post(
        f"/cases/{case_id}/dispatch/send",
        json={
            "bank_name": bank_name,
            "mode": "local_outbox",
            "note": "BNSS 106 lien active; preserve telemetry",
            "actor": "Supervisor_Dev",
        },
    )
    assert send_resp.status_code == 200
    rec = send_resp.json()
    assert rec["dispatch_id"].startswith("DSP-")
    assert rec["delivery_mode"] == "local_outbox"
    assert rec["recipient_email"].endswith(".example")
    assert acct_id in rec["approved_accounts"]

    # Outbox list reflects the record; Viewer gets masked PII & cannot download raw EML
    sup_outbox = sup.get(f"/cases/{case_id}/dispatch/outbox").json()
    assert len(sup_outbox["dispatches"]) == 1

    viewer_outbox = viewer.get(f"/cases/{case_id}/dispatch/outbox").json()
    assert viewer_outbox["masked"] is True
    assert "***@" in viewer_outbox["dispatches"][0]["recipient_email"]
    assert viewer.get(
        f"/cases/{case_id}/dispatch/{rec['dispatch_id']}/eml"
    ).status_code == 403

    # Archived EML parses as valid RFC 5322 with a verifiable PKCS#7 signed PDF attachment
    eml_resp = sup.get(f"/cases/{case_id}/dispatch/{rec['dispatch_id']}/eml")
    assert eml_resp.status_code == 200
    assert eml_resp.headers["content-type"].startswith("message/rfc822")
    parsed = BytesParser(policy=policy.default).parsebytes(eml_resp.content)
    assert parsed["To"] == rec["recipient_email"]
    assert "SIGNED ORDER" in parsed["Subject"]

    attachments = list(parsed.iter_attachments())
    assert len(attachments) == 1
    assert attachments[0].get_content_type() == "application/pdf"
    pdf_bytes = attachments[0].get_payload(decode=True)
    ver = verify_pdf_bytes(pdf_bytes)
    assert ver.signed is True
    assert ver.intact is True

    # Audit chain remains intact and includes freeze_dispatch_sent
    audit = sup.get("/audit/verify").json()
    assert audit["valid"] is True
    assert audit["latest_hash"] == rec["evidence_hash"]
    actions = [r.action for r in audit_log.records]
    assert "freeze_dispatch_sent" in actions
    assert "report_signed" in actions


def test_eml_export_for_investigator_and_smtp_relay(monkeypatch):
    sup = create_and_login_client(role="supervisor")
    inv = create_and_login_client(role="investigator")
    viewer = create_and_login_client(role="viewer")

    case_id = _load_demo(sup)
    bank_name, acct_id = _first_bank_target(sup, case_id)

    # Viewer blocked from exporting EML
    assert (
        viewer.post(
            f"/cases/{case_id}/dispatch/eml",
            json={"bank_name": bank_name},
        ).status_code
        == 403
    )

    # Investigator can export RFC 5322 .eml (draft before approval)
    inv_eml = inv.post(
        f"/cases/{case_id}/dispatch/eml",
        json={"bank_name": bank_name, "actor": "Inv_Meera"},
    )
    assert inv_eml.status_code == 200
    assert inv_eml.headers["x-report-signed"] == "false"

    # Without KAUTILYA_SMTP_HOST, SMTP send fails clearly with 400
    sup.post(
        "/freeze/approve",
        json={"case_id": case_id, "account_id": acct_id, "investigator": "Sup"},
    )
    no_smtp = sup.post(
        f"/cases/{case_id}/dispatch/send",
        json={"bank_name": bank_name, "mode": "smtp"},
    )
    assert no_smtp.status_code == 400
    assert "KAUTILYA_SMTP_HOST" in no_smtp.json()["detail"]

    # With SMTP env vars + mocked smtplib.SMTP, sends through configured relay
    mock_smtp_instance = MagicMock()
    mock_smtp_cls = MagicMock()
    mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance
    monkeypatch.setenv("KAUTILYA_SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("KAUTILYA_SMTP_PORT", "2525")
    monkeypatch.setenv("KAUTILYA_SMTP_USER", "relay-user")
    monkeypatch.setenv("KAUTILYA_SMTP_PASS", "relay-pass")
    monkeypatch.setenv("KAUTILYA_SMTP_USE_TLS", "true")
    monkeypatch.setattr("kautilya.reports.dispatch.smtplib.SMTP", mock_smtp_cls)

    smtp_send = sup.post(
        f"/cases/{case_id}/dispatch/send",
        json={"bank_name": bank_name, "mode": "smtp", "actor": "Supervisor_Dev"},
    )
    assert smtp_send.status_code == 200
    assert smtp_send.json()["delivery_mode"] == "smtp"
    assert "127.0.0.1:2525" in smtp_send.json()["delivery_status"]
    mock_smtp_cls.assert_called_once_with("127.0.0.1", 2525, timeout=10)
    mock_smtp_instance.starttls.assert_called_once()
    mock_smtp_instance.login.assert_called_once_with("relay-user", "relay-pass")
    mock_smtp_instance.send_message.assert_called_once()
