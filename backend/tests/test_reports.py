from __future__ import annotations

import io
import json
import pytest
import pdfplumber
from fastapi.testclient import TestClient

from kautilya.api.main import _cases, _signed_reports, app
from kautilya.audit.log import audit_log
from kautilya.reports.formatting import format_inr, format_ist_timestamp, make_qr_png_bytes
from kautilya.reports.setup_cert import setup_demo_certificate
from kautilya.reports.signing import verify_pdf_bytes
from tests.auth_helpers import create_and_login_client, approve_via_maker_checker

try:
    import cv2
    import numpy as np
except Exception:
    cv2 = None
    np = None

client: TestClient


@pytest.fixture(autouse=True)
def _clean_state(tmp_path, monkeypatch):
    global client
    _cases.clear()
    _signed_reports.clear()
    audit_log.clear()
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    setup_demo_certificate(cert_dir=tmp_path, passphrase="test-passphrase-123", force=True)
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", "test-passphrase-123")
    client = create_and_login_client(role="supervisor")
    yield
    _cases.clear()
    _signed_reports.clear()
    audit_log.clear()


def _load_demo() -> str:
    resp = client.post("/cases/demo/load")
    assert resp.status_code == 200
    return resp.json()["case_id"]


def _decode_qr_from_png(png_bytes: bytes) -> str:
    assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if cv2 is None or np is None:
        return ""
    arr = np.frombuffer(png_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    detector = cv2.QRCodeDetector()
    text, _, _ = detector.detectAndDecode(img)
    return text


def test_format_inr_integer_only_and_indian_grouping():
    assert format_inr(0) == "₹0"
    assert format_inr(500) == "₹500"
    assert format_inr(1300000) == "₹13,00,000"
    assert format_inr(3100000) == "₹31,00,000"
    assert format_inr(324397) == "₹3,24,397"
    assert format_inr(-12500) == "-₹12,500"
    with pytest.raises(TypeError):
        format_inr(1250.5)  # type: ignore[arg-type]


def test_format_ist_timestamp_converts_utc_to_asia_kolkata():
    assert format_ist_timestamp("2026-11-26T06:40:00Z") == "26 Nov 2026, 12:10 IST"
    assert format_ist_timestamp("2026-11-26T22:45:00+00:00") == "27 Nov 2026, 04:15 IST"
    assert format_ist_timestamp("2024-01-15T10:05:00") == "15 Jan 2024, 10:05 IST"


def test_qr_is_real_scannable_and_embedded_in_pdf():
    case_id = _load_demo()
    qr_meta = client.get(
        f"/cases/{case_id}/reports/qr",
        params={"report_type": "freeze_letter", "bank_name": "Pragati Small Finance Bank"},
    ).json()

    png_bytes = make_qr_png_bytes(qr_meta["qr_payload"])
    decoded_payload = json.loads(qr_meta["qr_payload"])
    assert decoded_payload["case_id"] == case_id
    assert decoded_payload["report_number"] == qr_meta["report_number"]
    assert decoded_payload["content_hash"] == qr_meta["content_hash"]

    if cv2 is not None:
        decoded = json.loads(_decode_qr_from_png(png_bytes))
        assert decoded["case_id"] == case_id
        assert decoded["report_number"] == qr_meta["report_number"]
        assert decoded["content_hash"] == qr_meta["content_hash"]

    pdf_resp = client.get(
        f"/cases/{case_id}/reports/pdf",
        params={"report_type": "freeze_letter", "bank_name": "Pragati Small Finance Bank"},
    )
    assert pdf_resp.status_code == 200
    with pdfplumber.open(io.BytesIO(pdf_resp.content)) as pdf:
        images = [img for page in pdf.pages for img in page.images]
        assert len(images) >= 1
        last_stream = images[-1]["stream"].get_data()
        assert len(last_stream) > 0


def test_all_four_draft_pdfs_a4_fonts_text_and_disclaimers():
    case_id = _load_demo()
    specs = [
        ("freeze_letter", {"bank_name": "Pragati Small Finance Bank"}),
        ("refund_attribution", {"method": "traced"}),
        ("refund_attribution", {"method": "traced", "victim_id": "V1"}),
        ("crypto_str", {}),
        ("evidence_dossier", {}),
    ]

    for rtype, extra in specs:
        resp = client.get(
            f"/cases/{case_id}/reports/pdf",
            params={"report_type": rtype, **extra},
        )
        assert resp.status_code == 200
        assert resp.headers["content-type"] == "application/pdf"
        with pdfplumber.open(io.BytesIO(resp.content)) as pdf:
            assert len(pdf.pages) >= 1
            page_texts = [
                p.filter(
                    lambda obj: obj.get("object_type") != "char"
                    or obj.get("size", 0) < 30
                ).extract_text()
                or ""
                for p in pdf.pages
            ]
            table_text = " ".join(
                " ".join((cell or "").split())
                for page in pdf.pages
                for table in (page.extract_tables() or [])
                for row in table
                for cell in row
            )
            for pno, page in enumerate(pdf.pages, start=1):
                assert 593 <= float(page.width) <= 597
                assert 840 <= float(page.height) <= 844
                ptxt = " ".join(page_texts[pno - 1].split())
                char_stream = "".join(c.get("text", "") for c in page.chars)
                assert "SYNTHETIC DEMO DATA" in ptxt
                assert "DRAFT - UNSIGNED" in ptxt or "DRAFT - UNSIGNED" in char_stream
                assert f"Page {pno} of {len(pdf.pages)}" in ptxt

            norm_text = " ".join("\n".join(page_texts).split())
            assert "₹" in norm_text
            assert "Draft request prepared with KAUTILYA" in norm_text
            assert "RBI / CERT-In" not in norm_text
            for forbidden in ("CoinDCX", "Binance", "WazirX", "ZebPay"):
                assert forbidden not in norm_text

            if rtype == "refund_attribution":
                assert "Share of held pool" in norm_text or "Share of held pool" in table_text
                assert "Share of victim's loss" in norm_text or "Share of victim's loss" in table_text
                assert "Proposed share, for investigating officer review" in norm_text
            if rtype == "crypto_str":
                assert "Synthetic watchlist, offline match" in norm_text
                assert "CoinHaven" in norm_text


def test_multipage_evidence_dossier_and_signature_context():
    case_id = _load_demo()
    for i in range(28):
        audit_log.log_action(
            action="case_inspection",
            actor=f"Inspector_{i}",
            case_id=case_id,
            account_id="Z",
            details={"step": i},
        )

    resp = client.get(
        f"/cases/{case_id}/reports/pdf",
        params={"report_type": "evidence_dossier"},
    )
    assert resp.status_code == 200
    with pdfplumber.open(io.BytesIO(resp.content)) as pdf:
        assert len(pdf.pages) >= 2
        for idx, page in enumerate(pdf.pages, start=1):
            txt = " ".join((page.extract_text() or "").split())
            assert f"Page {idx} of {len(pdf.pages)}" in txt
            assert "SYNTHETIC DEMO DATA" in txt

        last_page_text = " ".join((pdf.pages[-1].extract_text() or "").split())
        assert "Authorization & Cryptographic Signature Block" in last_page_text
        assert "Verification & Evidence Seal" in last_page_text


def test_rbac_viewer_masking_and_supervisor_signing_and_tamper(tmp_path):
    case_id = _load_demo()
    viewer_client = create_and_login_client(role="viewer")
    inv_client = create_and_login_client(role="investigator")

    viewer_pdf = viewer_client.get(
        f"/cases/{case_id}/reports/pdf",
        params={"report_type": "freeze_letter", "bank_name": "Pragati Small Finance Bank"},
    )
    assert viewer_pdf.status_code == 200
    with pdfplumber.open(io.BytesIO(viewer_pdf.content)) as vpdf:
        vtext = "\n".join((p.extract_text() or "") for p in vpdf.pages)
    assert "Sri Venkata Traders" not in vtext
    assert "Rohit K. Yadav" not in vtext
    assert "PSFB0000902" not in vtext
    assert "PSFB*******" in vtext

    for bad_client in (viewer_client, inv_client):
        deny = bad_client.post(
            f"/cases/{case_id}/reports/sign",
            json={
                "report_type": "freeze_letter",
                "bank_name": "Pragati Small Finance Bank",
                "actor": "Officer",
            },
        )
        assert deny.status_code == 403

    approve_via_maker_checker(client, case_id, ["A1"])
    sign_resp = client.post(
        f"/cases/{case_id}/reports/sign",
        json={
            "report_type": "freeze_letter",
            "bank_name": "Pragati Small Finance Bank",
            "actor": "SP Ananya Verma",
        },
    )
    assert sign_resp.status_code == 200
    meta = sign_resp.json()
    assert meta["signed"] is True
    assert meta["signed_by"] == "Test Supervisor"
    assert len(meta["cert_fingerprint"]) == 64

    viewer_dl_deny = viewer_client.get(
        f"/cases/{case_id}/reports/signed/{meta['report_number']}",
    )
    assert viewer_dl_deny.status_code == 403

    signed_dl = client.get(
        f"/cases/{case_id}/reports/signed/{meta['report_number']}",
    )
    assert signed_dl.status_code == 200
    with pdfplumber.open(io.BytesIO(signed_dl.content)) as spdf:
        stext = "\n".join((p.extract_text() or "") for p in spdf.pages)
        schars = "".join(c.get("text", "") for p in spdf.pages for c in p.chars)
    assert "DRAFT - UNSIGNED" not in stext
    assert "DRAFT - UNSIGNED" not in schars
    assert "APPROVED & DIGITALLY SIGNED" in stext

    ver_resp = client.post(
        "/reports/verify",
        content=signed_dl.content,
        headers={"Content-Type": "application/pdf"},
    )
    assert ver_resp.status_code == 200
    ver = ver_resp.json()
    assert ver["signed"] is True
    assert ver["valid"] is True
    assert ver["intact"] is True
    assert ver["trusted"] is True
    assert ver["signer_name"] == "Test Supervisor"

    tampered = bytearray(signed_dl.content)
    pos = tampered.find(b"stream")
    assert pos != -1
    tampered[pos + 12] ^= 0xFF
    tamper_ver = verify_pdf_bytes(bytes(tampered), cert_dir=tmp_path, passphrase="test-passphrase-123")
    assert tamper_ver.signed is True
    assert tamper_ver.valid is False
    assert tamper_ver.intact is False

    audit_check = client.get("/audit/verify").json()
    assert audit_check["valid"] is True
    actions = [r.action for r in audit_log.records]
    assert "report_generated" in actions
    assert "report_signed" in actions
