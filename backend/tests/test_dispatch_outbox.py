from __future__ import annotations

from email import policy
from email.parser import BytesParser
from unittest.mock import MagicMock

import pytest
import hashlib
import io
from PIL import Image
from pyhanko.pdf_utils.reader import PdfFileReader

from kautilya.api.main import _cases, _dispatch_outbox, _signed_reports
from kautilya.audit.log import audit_log
from kautilya.reports.setup_cert import setup_demo_certificate
from kautilya.reports.signing import verify_pdf_bytes
from tests.auth_helpers import create_and_login_client, approve_via_maker_checker, confirm_test_bank_hold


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
    approve = approve_via_maker_checker(sup, case_id, [acct_id])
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
    from tests.auth_helpers import assign_investigator
    assign_investigator(sup, case_id, inv)
    inv_eml = inv.post(
        f"/cases/{case_id}/dispatch/eml",
        json={"bank_name": bank_name, "actor": "Inv_Meera"},
    )
    assert inv_eml.status_code == 200
    assert inv_eml.headers["x-report-signed"] == "false"

    # Without KAUTILYA_SMTP_HOST, SMTP send fails clearly with 400
    approve_via_maker_checker(sup, case_id, [acct_id])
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


@pytest.mark.parametrize("decision", ["Full", "Partial", "Rejected"])
def test_demo_gmail(monkeypatch, tmp_path, decision):
    from kautilya.reports.dispatch import DEMO_BANKS, resolve_nodal_officer
    monkeypatch.setenv("KAUTILYA_DEMO_GMAIL", "1")
    monkeypatch.setenv("KAUTILYA_SMTP_USER", "demo.sender@gmail.com")
    monkeypatch.setenv("KAUTILYA_SMTP_PASS", "fake test pass word")
    relay = MagicMock()
    monkeypatch.setattr("kautilya.reports.dispatch.smtplib.SMTP", relay)
    sup = create_and_login_client("supervisor")
    case_id = (sup.post("/cases/presets/demo_case/load").json()["case_id"]
               if decision == "Partial" else _load_demo(sup))
    if decision == "Full":
        monkeypatch.delenv("KAUTILYA_DEMO_GMAIL")
        env = tmp_path / ".env"
        monkeypatch.setattr("kautilya.reports.dispatch._mail_env", env)
        monkeypatch.delenv("KAUTILYA_SMTP_USER")
        monkeypatch.delenv("KAUTILYA_SMTP_PASS")
        maker = create_and_login_client("investigator")
        from tests.auth_helpers import assign_investigator
        assign_investigator(sup, case_id, maker)
        rid = maker.post("/freeze-requests", json={"case_id": case_id}).json()["id"]
        assert maker.post(f"/freeze-requests/{rid}/submit", json={}).status_code == 200
        body = {"auto_dispatch": True, "dispatch_channel": "smtp"}
        path = f"/freeze-requests/{rid}/approve"
        assert sup.post(path, json=body).status_code == 409
        relay.assert_not_called()
        env.write_text("KAUTILYA_DEMO_GMAIL=1\nKAUTILYA_SMTP_USER=demo.sender@gmail.com\nKAUTILYA_SMTP_PASS=fake test pass word\n")
        config = sup.get(f"/cases/{case_id}/dispatch/outbox")
        assert config.json()["smtp_configured"] and "faketestpassword" not in config.text
        relay.return_value.__enter__.return_value.send_message.assert_not_called()
        approved = sup.post(path, json=body).json()
    else:
        approved = approve_via_maker_checker(sup, case_id).json()
    assert approved["status"] == "DISPATCHED"
    sent = relay.return_value.__enter__.return_value.send_message
    expected = {t["bank_name"] for t in approved["target_accounts"]} & DEMO_BANKS.keys()
    assert expected and sent.call_count == len(expected)
    assert {str(call.args[0]["To"]) for call in sent.call_args_list} == {DEMO_BANKS[b] for b in expected}
    for call in sent.call_args_list:
        msg = call.args[0]
        assert msg["Reply-To"] == "demo.sender@gmail.com"
        assert "DEMO ONLY" in msg["Subject"]
        plain = msg.get_body(preferencelist=("plain",)).get_content()
        token = plain.split("#bank/")[1].split()[0]
        html = msg.get_body(preferencelist=("html",)).get_content()
        assert "Open demo bank portal" in html and f'#bank/{token}"' in html
        assert "Traced balance" in html and "Training simulation only" in html
        for content in (plain, html):
            assert "Dear Compliance Officer," in content and "Yours faithfully," in content
            assert "Money flow graph (PNG)" in content
        access = sup.post("/freeze-requests/bank/access", json={"token": token})
        assert access.status_code == 200, access.text
        targets = access.json()["targets"]
        amounts = {k: v if decision == "Full" else v // 2 if decision == "Partial" else 0 for k, v in targets.items()}
        data = dict(token=token, amounts=amounts, reference="BANK-123", reason="Partial balance")
        assert sup.post("/freeze-requests/bank/respond", json={**data, "amounts": {"other": 1}}).status_code == 422
        response = sup.post("/freeze-requests/bank/respond", json=data)
        assert response.status_code == 200, response.text
        assert response.json()["decision"] == decision
        assert sup.post("/freeze-requests/bank/respond", json=data).status_code == 410
        letter, proof, graph = msg.iter_attachments()
        assert proof.get_filename() == "Supporting_Evidence.pdf"
        assert graph.get_filename() == "Money_Flow_Graph.png"
        assert graph.get_content_type() == "image/png"
        raw = graph.get_payload(decode=True)
        with Image.open(io.BytesIO(raw)) as image:
            assert image.format == "PNG"
            image.verify()
        reader = PdfFileReader(io.BytesIO(proof.get_payload(decode=True)))
        page = reader.find_page_for_modification(0)[0].get_object()
        assert hashlib.sha256(raw).hexdigest().encode() in page["/Contents"].data
        for attachment in (letter, proof):
            result = verify_pdf_bytes(attachment.get_payload(decode=True), cert_dir=tmp_path)
            assert result.valid and result.intact and result.signed
    replies = sup.get(f"/freeze-requests/{approved['id']}/bank-replies").json()
    assert len(replies) == len(expected)
    assert sup.get(f"/cases/{case_id}/attribution").json()["confirmed_pool"] == 0
    from datetime import datetime, timezone
    confirmed = {t["account_id"]: 0 for t in approved["target_accounts"]}
    for row in replies:
        confirmed.update(row["reply"]["amounts"])
    imported = sup.post(f"/freeze-requests/{approved['id']}/bank-review").json()
    assert all(confirmed[k] == v for k,v in imported["amounts"].items())
    review = dict(reference=imported["reference"], confirmed_on=datetime.now(timezone.utc).date().isoformat(),
                  evidence_pdf_base64=imported["pdf"], amounts=confirmed)
    result = sup.post(f"/freeze-requests/{approved['id']}/confirm-hold", json=review)
    assert result.status_code == (422 if decision == "Rejected" else 200), result.text[:200]
    for method in ("traced", "loss_pro_rata"):
        summary = sup.get(f"/cases/{case_id}/attribution?method={method}").json()
        assert summary["confirmed_pool"] == sum(confirmed.values())
        assert summary["confirmed_unallocated"] == (1 if decision == "Full" else 0)
        assert sum(v["confirmed_share"] for v in summary["victims"]) + summary["confirmed_unallocated"] == summary["confirmed_pool"]
    url = f"/cases/{case_id}/dispatch/send"
    data = {"bank_name": next(iter(expected)), "mode": "smtp"}
    assert sup.post(url, json={**data, "recipient_email": "other@example.com"}).status_code == 400
    assert sup.post(f"/freeze-requests/{approved['id']}/approve", json={}).status_code == 409
    assert sent.call_count == len(expected)
