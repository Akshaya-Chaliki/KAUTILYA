import io
import json
import zipfile

import pdfplumber
import pytest

from kautilya.api.main import _cases, _signed_reports
from kautilya.audit.log import audit_log
from kautilya.reports.bundle_verify import verify_archive
from kautilya.reports.setup_cert import setup_demo_certificate
from kautilya.reports.signing import verify_pdf_bytes
from tests.auth_helpers import approve_via_maker_checker, create_and_login_client


@pytest.fixture
def supervisor(tmp_path, monkeypatch):
    _cases.clear()
    _signed_reports.clear()
    audit_log.clear()
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", "bundle-test")
    setup_demo_certificate(tmp_path, "bundle-test", force=True)
    return create_and_login_client("supervisor")


def test_bundle_contents_signatures_proofs_and_tamper(supervisor, tmp_path):
    case_id = supervisor.post("/cases/demo/load").json()["case_id"]
    assert supervisor.post(f"/cases/{case_id}/reports/bundle").status_code == 409
    approve_via_maker_checker(supervisor, case_id)
    audit_log.log_action("private-other-case", "SECRET_OTHER_OFFICER", case_id="OTHER_CASE", details={"secret": "DO_NOT_EXPORT"})
    response = supervisor.post(f"/cases/{case_id}/reports/bundle")
    assert response.status_code == 200, response.text[:1000]
    assert response.headers["content-type"] == "application/zip"
    path = tmp_path / "bundle.zip"
    path.write_bytes(response.content)
    assert len(verify_archive(path)) == 64
    check = supervisor.post("/reports/verify-bundle", content=response.content)
    assert check.status_code == 200, check.text
    assert check.json()["manifest_hash"] == verify_archive(path)
    with zipfile.ZipFile(path) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        assert {r["report_type"] for r in manifest["reports"]} == {"freeze_letter", "refund_attribution", "crypto_str", "evidence_dossier"}
        assert archive.read("graph.png").startswith(b"\x89PNG")
        assert "SECRET_OTHER_OFFICER" not in archive.read("audit_verification.json").decode()
        assert "DO_NOT_EXPORT" not in archive.read("audit_verification.json").decode()
        for name in archive.namelist():
            if name.endswith(".pdf"):
                raw = archive.read(name)
                verification = verify_pdf_bytes(raw, cert_dir=tmp_path)
                assert verification.signed and verification.valid and verification.intact
                with pdfplumber.open(io.BytesIO(raw)) as pdf:
                    assert abs(pdf.pages[0].width - 595.28) < 1
                    for page in pdf.pages:
                        assert "SECRET_OTHER_OFFICER" not in (page.extract_text() or "")
        tampered = tmp_path / "tampered.zip"
        with zipfile.ZipFile(tampered, "w") as output:
            for name in archive.namelist():
                raw = archive.read(name)
                output.writestr(name, raw + b"tampered" if name == "transaction_ledger.csv" else raw)
    with pytest.raises(ValueError, match="File mismatch"):
        verify_archive(tampered)
    assert supervisor.post("/reports/verify-bundle", content=tampered.read_bytes()).status_code == 422


def test_export_blocks_broken_audit(supervisor, monkeypatch):
    case_id = supervisor.post("/cases/demo/load").json()["case_id"]
    approve_via_maker_checker(supervisor, case_id)
    monkeypatch.setattr(audit_log, "verify_integrity", lambda: 0)
    response = supervisor.post(f"/cases/{case_id}/reports/bundle")
    assert response.status_code == 409
    assert "integrity failed" in response.json()["detail"]


def test_export_role_and_csrf(supervisor):
    case_id = supervisor.post("/cases/demo/load").json()["case_id"]
    for role in ("investigator", "viewer"):
        client = create_and_login_client(role)
        assert client.post(f"/cases/{case_id}/reports/bundle").status_code == 403
    supervisor.headers.pop("X-CSRF-Token")
    assert supervisor.post(f"/cases/{case_id}/reports/bundle").status_code == 403

def test_reviewed_narrative(supervisor, monkeypatch, tmp_path):
    from kautilya.copilot import brief
    investigator = create_and_login_client("investigator")
    case = investigator.post("/cases/demo/load").json()["case_id"]
    base = f"/cases/{case}"
    approve_via_maker_checker(supervisor, case)
    monkeypatch.setattr(brief, "generate", lambda *_: "Compare the collector with the original ledger.")
    def draft():
        result = investigator.post(base+"/copilot/brief", json={"task":"report","submit_review":True})
        assert result.status_code == 200, result.text
        return result.json()["review_digest"]
    old = draft()
    current = draft()
    decision = {"digest":current,"accept":True}
    assert investigator.post(base+"/narrative", json=decision).status_code == 403
    assert supervisor.post(base+"/narrative", json=dict(decision,digest=old)).status_code == 409
    assert supervisor.get(base+"/narrative").json()["draft"]["digest"] == current
    assert supervisor.post(base+"/narrative", json=decision).status_code == 200
    assert supervisor.post(base+"/narrative", json=decision).status_code == 409
    _cases.invalidate(case)
    response = supervisor.post(base+"/reports/bundle")
    assert response.status_code == 200, response.text[:100]
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        for name in archive.namelist():
            if not name.endswith(".pdf"):
                continue
            raw = archive.read(name)
            with pdfplumber.open(io.BytesIO(raw)) as pdf:
                text = " ".join(page.extract_text() or "" for page in pdf.pages)
            if "Reviewed AI narrative" in text:
                assert "Compare the collector" in text
                assert verify_pdf_bytes(raw, cert_dir=tmp_path).valid
                break
        else:
            pytest.fail("Missing signed reviewed narrative")
    from kautilya.reports.narrative import approved_for
    changed = dict(_cases[case], holds={"Z":{"status":"expired"}})
    assert approved_for(case, changed) is None
