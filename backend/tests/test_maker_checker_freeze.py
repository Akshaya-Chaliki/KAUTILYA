"""Comprehensive backend tests for Maker-Checker Freeze Approval Workflow."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import base64
import hashlib
import io
from pathlib import Path
from typing import Tuple

import pyotp
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from reportlab.pdfgen.canvas import Canvas

from kautilya.agents.base import CaseStatus
from kautilya.api.main import _cases, _dispatch_outbox, _signed_reports, app
from kautilya.audit.log import audit_log
from kautilya.auth.config import CSRF_COOKIE_NAME, CSRF_HEADER_NAME
from kautilya.auth.service import _cached_auth_service
from kautilya.recovery.freeze_requests import (
    FreezeRequestStatus,
    FreezeRequestStore,
    IllegalTransitionError,
    validate_transition,
)
from kautilya.reports.signing import verify_pdf_bytes


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    auth_dir = tmp_path / "auth"
    cert_dir = tmp_path / "certs"
    freeze_db = tmp_path / "freeze_requests.sqlite3"
    auth_dir.mkdir(parents=True, exist_ok=True)
    cert_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("KAUTILYA_AUTH_DIR", str(auth_dir))
    monkeypatch.setenv("KAUTILYA_AUTH_DB", str(auth_dir / "auth.sqlite3"))
    monkeypatch.setenv("KAUTILYA_TOTP_KEY", Fernet.generate_key().decode("ascii"))
    monkeypatch.setenv("KAUTILYA_JWT_SECRET", "maker-checker-jwt-secret-key-0123456789abcdef")
    monkeypatch.setenv("KAUTILYA_FREEZE_DB", str(freeze_db))
    monkeypatch.setenv("KAUTILYA_REVIEW_ALERT_MINUTES", "15")

    _cached_auth_service.cache_clear()
    audit_log.clear()
    _cases.clear()
    _signed_reports.clear()
    _dispatch_outbox.clear()
    yield freeze_db
    _cached_auth_service.cache_clear()


def _create_and_login(
    username: str, role: str, display_name: str
) -> Tuple[TestClient, str]:
    from kautilya.auth.service import get_auth_service

    svc = get_auth_service()
    pw = "StrongTestPass#2026"
    svc.create_user(
        username=username,
        password=pw,
        role=role,
        display_name=display_name,
        badge_id=f"BDG-{username.upper()}",
    )

    client = TestClient(app)
    r1 = client.post("/auth/login", json={"username": username, "password": pw})
    assert r1.status_code == 200
    pending = r1.json()["pending_token"]

    r2 = client.post("/auth/enroll/start", json={"pending_token": pending})
    assert r2.status_code == 200
    secret = r2.json()["manual_key"]

    code = pyotp.TOTP(secret).now()
    r3 = client.post(
        "/auth/enroll/confirm", json={"pending_token": pending, "code": code}
    )
    assert r3.status_code == 200
    csrf = client.cookies.get(CSRF_COOKIE_NAME)
    assert csrf
    return client, csrf


def _csrf_headers(csrf: str) -> dict[str, str]:
    return {CSRF_HEADER_NAME: csrf}


class TestStateMachineTransitions:
    def test_legal_and_illegal_state_transitions_unit(self) -> None:
        # Legal forward & return paths
        validate_transition(FreezeRequestStatus.DRAFT, FreezeRequestStatus.SUBMITTED)
        validate_transition(
            FreezeRequestStatus.SUBMITTED, FreezeRequestStatus.UNDER_REVIEW
        )
        validate_transition(
            FreezeRequestStatus.UNDER_REVIEW, FreezeRequestStatus.RETURNED_FOR_CHANGES
        )
        validate_transition(
            FreezeRequestStatus.RETURNED_FOR_CHANGES, FreezeRequestStatus.DRAFT
        )
        validate_transition(
            FreezeRequestStatus.UNDER_REVIEW, FreezeRequestStatus.APPROVED
        )
        validate_transition(
            FreezeRequestStatus.UNDER_REVIEW, FreezeRequestStatus.REJECTED
        )
        validate_transition(
            FreezeRequestStatus.APPROVED, FreezeRequestStatus.LETTERS_SIGNED
        )
        validate_transition(
            FreezeRequestStatus.LETTERS_SIGNED, FreezeRequestStatus.DISPATCHED
        )
        validate_transition(
            FreezeRequestStatus.DISPATCHED, FreezeRequestStatus.HOLD_ACTIVE
        )
        validate_transition(
            FreezeRequestStatus.HOLD_ACTIVE, FreezeRequestStatus.EXTENDED
        )
        validate_transition(
            FreezeRequestStatus.HOLD_ACTIVE, FreezeRequestStatus.EXPIRED
        )
        validate_transition(
            FreezeRequestStatus.EXTENDED, FreezeRequestStatus.EXPIRED
        )

        # Illegal transitions must raise IllegalTransitionError
        illegal_pairs = [
            (FreezeRequestStatus.DRAFT, FreezeRequestStatus.APPROVED),
            (FreezeRequestStatus.DRAFT, FreezeRequestStatus.UNDER_REVIEW),
            (FreezeRequestStatus.SUBMITTED, FreezeRequestStatus.APPROVED),
            (FreezeRequestStatus.SUBMITTED, FreezeRequestStatus.DISPATCHED),
            (FreezeRequestStatus.REJECTED, FreezeRequestStatus.APPROVED),
            (FreezeRequestStatus.REJECTED, FreezeRequestStatus.DRAFT),
            (FreezeRequestStatus.LETTERS_SIGNED, FreezeRequestStatus.DRAFT),
            (FreezeRequestStatus.EXPIRED, FreezeRequestStatus.EXTENDED),
        ]
        for old_st, new_st in illegal_pairs:
            with pytest.raises(IllegalTransitionError):
                validate_transition(old_st, new_st)


class TestMakerCheckerWorkflowAPI:
    def test_full_lifecycle_return_resubmit_approve_dispatch_extend_expire_and_audit(
        self, isolated_env: Path
    ) -> None:
        inv_client, inv_csrf = _create_and_login("inv_rohit", "investigator", "Insp. Rohit")
        sup_client, sup_csrf = _create_and_login("sup_meera", "supervisor", "SP Meera")

        # Load canonical demo case & check invariants unchanged
        load_res = inv_client.post("/cases/demo/load", headers=_csrf_headers(inv_csrf))
        assert load_res.status_code == 200
        case_id = load_res.json()["case_id"]
        assert load_res.json()["num_accounts"] == 13
        assert load_res.json()["num_transactions"] == 14

        fl_res = inv_client.get(f"/cases/{case_id}/freeze-list")
        assert fl_res.status_code == 200
        assert fl_res.json()["total_recoverable"] == 1_300_000
        assert round(fl_res.json()["recovery_share"], 3) == 0.419

        # 1. Investigator creates DRAFT
        create_res = inv_client.post(
            "/freeze-requests",
            headers=_csrf_headers(inv_csrf),
            json={
                "case_id": case_id,
                "investigator_note": "Initial draft note",
                "checklist": {
                    "conservation_passed": True,
                    "evidence_verified": True,
                    "legal_basis_attached": True,
                },
            },
        )
        assert create_res.status_code == 200
        req_id = create_res.json()["id"]
        assert create_res.json()["status"] == "DRAFT"
        assert create_res.json()["total_held_amount"] == 1_300_000
        assert create_res.json()["signed_letters"] == []

        # Letters do not exist before approval
        no_letter = inv_client.get(f"/freeze-requests/{req_id}/letters/FAKE/pdf")
        assert no_letter.status_code == 404

        # Illegal transition: supervisor cannot approve DRAFT directly
        bad_approve = sup_client.post(
            f"/freeze-requests/{req_id}/approve",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "Premature"},
        )
        assert bad_approve.status_code == 409

        # 2. Investigator submits (DRAFT -> SUBMITTED)
        sub_res = inv_client.post(
            f"/freeze-requests/{req_id}/submit",
            headers=_csrf_headers(inv_csrf),
            json={"investigator_note": "Layered ₹31L across 4 mules into Collector Z."},
        )
        assert sub_res.status_code == 200
        sub_body = sub_res.json()
        assert sub_body["status"] == "SUBMITTED"
        assert sub_body["snapshot_hash"]
        assert sub_body["snapshot"]["graph_summary"]["num_nodes"] == 13
        assert sub_body["snapshot"]["graph_summary"]["num_edges"] == 14
        assert sub_body["snapshot"]["balances"]["targeted_total"] == 1_300_000

        # Cannot edit while SUBMITTED
        edit_blocked = inv_client.put(
            f"/freeze-requests/{req_id}",
            headers=_csrf_headers(inv_csrf),
            json={"investigator_note": "Mutate after submit"},
        )
        assert edit_blocked.status_code == 409

        # 3. Supervisor starts review (SUBMITTED -> UNDER_REVIEW)
        rev_res = sup_client.post(
            f"/freeze-requests/{req_id}/start-review",
            headers=_csrf_headers(sup_csrf),
        )
        assert rev_res.status_code == 200
        assert rev_res.json()["status"] == "UNDER_REVIEW"

        # Return requires a non-empty reason
        empty_ret = sup_client.post(
            f"/freeze-requests/{req_id}/return",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "   "},
        )
        assert empty_ret.status_code == 400

        # 4. Supervisor returns for changes (UNDER_REVIEW -> RETURNED_FOR_CHANGES)
        ret_res = sup_client.post(
            f"/freeze-requests/{req_id}/return",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "Include UTR summary in investigator note."},
        )
        assert ret_res.status_code == 200
        assert ret_res.json()["status"] == "RETURNED_FOR_CHANGES"
        assert ret_res.json()["signed_letters"] == []

        # 5. Investigator edits (RETURNED_FOR_CHANGES -> DRAFT) and resubmits (DRAFT -> SUBMITTED)
        reopen_res = inv_client.put(
            f"/freeze-requests/{req_id}",
            headers=_csrf_headers(inv_csrf),
            json={
                "investigator_note": "Updated note with UTR chain V1..V5 -> A1..A4 -> Z.",
                "checklist": {
                    "conservation_passed": True,
                    "evidence_verified": True,
                    "legal_basis_attached": True,
                },
            },
        )
        assert reopen_res.status_code == 200
        assert reopen_res.json()["status"] == "DRAFT"

        resub_res = inv_client.post(
            f"/freeze-requests/{req_id}/submit",
            headers=_csrf_headers(inv_csrf),
        )
        assert resub_res.status_code == 200
        assert resub_res.json()["status"] == "SUBMITTED"

        # 6. Supervisor starts review & approves (UNDER_REVIEW -> APPROVED -> LETTERS_SIGNED)
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/start-review",
                headers=_csrf_headers(sup_csrf),
            ).status_code
            == 200
        )

        # Still zero holds or letters before approve
        assert _cases[case_id]["holds"] == {}

        app_res = sup_client.post(
            f"/freeze-requests/{req_id}/approve",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "Snapshot verified; all 6 accounts approved for debit freeze."},
        )
        assert app_res.status_code == 200
        approved_body = app_res.json()
        assert approved_body["status"] == "LETTERS_SIGNED"
        assert len(approved_body["signed_letters"]) >= 1
        assert _cases[case_id]["holds"] == {}

        # Download & cryptographically verify signed PDF
        first_letter = approved_body["signed_letters"][0]
        pdf_dl = sup_client.get(
            f"/freeze-requests/{req_id}/letters/{first_letter['report_number']}/pdf"
        )
        assert pdf_dl.status_code == 200
        assert pdf_dl.headers["x-report-signed"] == "true"
        sig_check = verify_pdf_bytes(pdf_dl.content)
        assert sig_check.signed and sig_check.valid and sig_check.intact

        # 7. Dispatch (LETTERS_SIGNED -> DISPATCHED -> HOLD_ACTIVE)
        disp_res = sup_client.post(
            f"/freeze-requests/{req_id}/dispatch",
            headers=_csrf_headers(sup_csrf),
            json={
                "channel": "NCRP Nodal Portal",
                "reference": "ACK-2026-991",
                "reason": "Sent to bank nodal desks",
            },
        )
        assert disp_res.status_code == 200
        assert disp_res.json()["status"] == "DISPATCHED"
        assert _cases[case_id]["holds"] == {}
        from tests.auth_helpers import confirm_test_bank_hold
        sup_client.headers.update(_csrf_headers(sup_csrf))
        confirmed = confirm_test_bank_hold(sup_client, disp_res.json())
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["status"] == "HOLD_ACTIVE"
        assert len(_cases[case_id]["holds"]) == 6

        # 8. Extend hold (HOLD_ACTIVE -> EXTENDED) and Expire (EXTENDED -> EXPIRED)
        ext_res = sup_client.post(
            f"/freeze-requests/{req_id}/extend-hold",
            headers=_csrf_headers(sup_csrf),
            json={"extension_days": 90, "reason": "Extended under court petition"},
        )
        assert ext_res.status_code == 200
        assert ext_res.json()["status"] == "EXTENDED"

        future_date = (datetime.now(timezone.utc).date() + timedelta(days=200)).isoformat()
        exp_res = sup_client.post(
            f"/freeze-requests/{req_id}/expire-hold",
            headers=_csrf_headers(sup_csrf),
            json={"as_of": future_date, "reason": "180-day maximum hold window elapsed"},
        )
        assert exp_res.status_code == 200
        assert exp_res.json()["status"] == "EXPIRED"

        # 9. Verify SHA-256 audit chain has every transition & zero secrets
        assert audit_log.verify_integrity() is None
        transition_records = [
            r for r in audit_log.records if r.action == "freeze_request_state_change"
        ]
        recorded_targets = [r.details["new_status"] for r in transition_records]
        assert recorded_targets == [
            "DRAFT",
            "SUBMITTED",
            "UNDER_REVIEW",
            "RETURNED_FOR_CHANGES",
            "DRAFT",
            "SUBMITTED",
            "UNDER_REVIEW",
            "APPROVED",
            "LETTERS_SIGNED",
            "DISPATCHED",
            "HOLD_ACTIVE",
            "EXTENDED",
            "EXPIRED",
        ]
        for rec in transition_records:
            raw_str = str(rec.details).lower()
            assert "password" not in raw_str
            assert "totp" not in raw_str
            assert "csrf" not in raw_str

        # 10. Restart persistence: fresh FreezeRequestStore reads persisted record, events, and PDF bytes
        fresh_store = FreezeRequestStore(isolated_env)
        persisted = fresh_store.get(req_id)
        assert persisted is not None
        assert persisted.status == "EXPIRED"
        assert len(persisted.events) == 13
        blob = fresh_store.get_signed_letter_blob(req_id, first_letter["report_number"])
        assert blob is not None
        assert len(blob["pdf_bytes"]) > 1000

    def test_rbac_separation_of_duties_viewer_masking_reject_reason_and_stale_snapshot(
        self, isolated_env: Path
    ) -> None:
        inv_client, inv_csrf = _create_and_login("inv_a", "investigator", "Insp. A")
        sup1_client, sup1_csrf = _create_and_login("sup_self", "supervisor", "SP Self")
        sup2_client, sup2_csrf = _create_and_login("sup_peer", "supervisor", "SP Peer")
        view_client, view_csrf = _create_and_login("view_obs", "viewer", "Observer V")

        case_id = inv_client.post(
            "/cases/demo/load", headers=_csrf_headers(inv_csrf)
        ).json()["case_id"]

        # Viewer blocked from creating draft (403)
        v_create = view_client.post(
            "/freeze-requests",
            headers=_csrf_headers(view_csrf),
            json={"case_id": case_id, "investigator_note": "Viewer attempt"},
        )
        assert v_create.status_code == 403

        # Missing CSRF blocked (403)
        no_csrf = inv_client.post("/freeze-requests", json={"case_id": case_id})
        assert no_csrf.status_code == 403

        # Supervisor 1 creates and submits a request -> cannot review or approve own request!
        s_draft = sup1_client.post(
            "/freeze-requests",
            headers=_csrf_headers(sup1_csrf),
            json={"case_id": case_id, "investigator_note": "Supervisor self submission"},
        ).json()
        sup1_client.post(
            f"/freeze-requests/{s_draft['id']}/submit",
            headers=_csrf_headers(sup1_csrf),
        )
        self_review = sup1_client.post(
            f"/freeze-requests/{s_draft['id']}/start-review",
            headers=_csrf_headers(sup1_csrf),
        )
        assert self_review.status_code == 403
        self_approve = sup1_client.post(
            f"/freeze-requests/{s_draft['id']}/approve",
            headers=_csrf_headers(sup1_csrf),
            json={"reason": "Self approve"},
        )
        assert self_approve.status_code == 403

        # Investigator cannot start-review or approve (403)
        inv_review = inv_client.post(
            f"/freeze-requests/{s_draft['id']}/start-review",
            headers=_csrf_headers(inv_csrf),
        )
        assert inv_review.status_code == 403
        inv_approve = inv_client.post(
            f"/freeze-requests/{s_draft['id']}/approve",
            headers=_csrf_headers(inv_csrf),
            json={"reason": "Investigator approve"},
        )
        assert inv_approve.status_code == 403

        # Peer Supervisor 2 reviews & tests required reason on reject
        assert (
            sup2_client.post(
                f"/freeze-requests/{s_draft['id']}/start-review",
                headers=_csrf_headers(sup2_csrf),
            ).status_code
            == 200
        )
        bad_reject = sup2_client.post(
            f"/freeze-requests/{s_draft['id']}/reject",
            headers=_csrf_headers(sup2_csrf),
            json={"reason": ""},
        )
        assert bad_reject.status_code == 400
        ok_reject = sup2_client.post(
            f"/freeze-requests/{s_draft['id']}/reject",
            headers=_csrf_headers(sup2_csrf),
            json={"reason": "Duplicate submission"},
        )
        assert ok_reject.status_code == 200
        assert ok_reject.json()["status"] == "REJECTED"

        # Viewer sees masked accounts on GET /freeze-requests
        v_list = view_client.get("/freeze-requests").json()
        assert v_list["masked"] is True
        assert all("*" in t["account_id"] for t in v_list["items"][0]["target_accounts"])

        # Stale snapshot detection: Investigator submits, then case changes -> Supervisor approve fails (409)
        d2 = inv_client.post(
            "/freeze-requests",
            headers=_csrf_headers(inv_csrf),
            json={"case_id": case_id, "investigator_note": "Before case mutation"},
        ).json()
        inv_client.post(
            f"/freeze-requests/{d2['id']}/submit", headers=_csrf_headers(inv_csrf)
        )
        sup2_client.post(
            f"/freeze-requests/{d2['id']}/start-review", headers=_csrf_headers(sup2_csrf)
        )

        # Mutate the case after submission (e.g., adding a dossier citation / bumping revision)
        _cases[case_id].setdefault("dossier_citations", []).append(
            {"chunk_id": "pmla_2002::s3", "account_id": "A1", "sha256": "abc123"}
        )

        stale_approve = sup2_client.post(
            f"/freeze-requests/{d2['id']}/approve",
            headers=_csrf_headers(sup2_csrf),
            json={"reason": "Approving stale snapshot"},
        )
        assert stale_approve.status_code == 409
        assert "stale snapshot" in stale_approve.json()["detail"].lower()
        assert any(
            c["name"] == "Case unchanged" and not c["passed"]
            for c in stale_approve.json()["verification"]
        )
        assert audit_log.verify_integrity() is None

    def test_single_call_verification_awaiting_bank_and_confirm_hold_validation(
        self, isolated_env: Path
    ) -> None:
        inv_client, inv_csrf = _create_and_login("inv_single", "investigator", "Insp. Single")
        sup_client, sup_csrf = _create_and_login("sup_single", "supervisor", "SP. Single")

        case_id = inv_client.post(
            "/cases/demo/load", headers=_csrf_headers(inv_csrf)
        ).json()["case_id"]

        draft = inv_client.post(
            "/freeze-requests",
            headers=_csrf_headers(inv_csrf),
            json={
                "case_id": case_id,
                "account_ids": ["Z"],
                "investigator_note": "Collector Z freeze for verification suite.",
                "checklist": {
                    "conservation_passed": True,
                    "evidence_verified": True,
                    "legal_basis_attached": True,
                },
            },
        ).json()
        sub = inv_client.post(
            f"/freeze-requests/{draft['id']}/submit",
            headers=_csrf_headers(inv_csrf),
        ).json()
        req_id = sub["id"]

        # Tamper audit chain before approving -> Check #5 ("Audit chain") fails atomically, ZERO changes
        orig_action = audit_log.chain.blocks[-1].payload["action"]
        audit_log.chain.blocks[-1].payload["action"] = "tampered_action"
        fail_res = sup_client.post(
            f"/freeze-requests/{req_id}/approve",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "", "auto_dispatch": True},
        )
        assert fail_res.status_code == 409
        fail_body = fail_res.json()
        assert any(
            c["name"] == "Audit chain" and not c["passed"]
            for c in fail_body["verification"]
        )
        # Status must stay SUBMITTED with zero signed letters or holds
        after_fail = inv_client.get(f"/freeze-requests/{req_id}").json()
        assert after_fail["status"] == "SUBMITTED"
        assert after_fail["signed_letters"] == []
        assert _cases[case_id]["holds"] == {}

        # Auth-guarded case summary lookup blocks unauthenticated callers and returns case counts when signed in
        anon_summary = TestClient(app).get(f"/cases/{case_id}/summary")
        assert anon_summary.status_code == 401
        auth_summary = sup_client.get(f"/cases/{case_id}/summary")
        assert auth_summary.status_code == 200
        assert auth_summary.json() == {
            "case_id": case_id,
            "num_transactions": 14,
            "num_accounts": 13,
        }

        # Restore audit chain and approve in a single call directly from SUBMITTED with optional empty reason
        audit_log.chain.blocks[-1].payload["action"] = orig_action
        ok_res = sup_client.post(
            f"/freeze-requests/{req_id}/approve",
            headers=_csrf_headers(sup_csrf),
            json={"reason": "", "auto_dispatch": True},
        )
        assert ok_res.status_code == 200, ok_res.text
        ok_body = ok_res.json()
        assert ok_body["status"] == "DISPATCHED"
        assert ok_body["dispatch_channel"] == "local_outbox"
        assert len(ok_body["verification"]) == 7
        assert all(c["passed"] is True for c in ok_body["verification"])

        # Outbox, freeze-list approved_accounts, and signed QR metadata must sync immediately
        fl_after_approve = sup_client.get(f"/cases/{case_id}/freeze-list").json()
        assert "Z" in fl_after_approve["approved_accounts"]
        assert fl_after_approve["holds"] == []
        outbox_after = sup_client.get(f"/cases/{case_id}/dispatch/outbox").json()
        assert len(outbox_after["dispatches"]) == 1
        assert outbox_after["dispatches"][0]["bank_name"] == "Bharat Nagarik Bank"
        bnb_target = next(t for t in outbox_after["targets"] if t["bank_name"] == "Bharat Nagarik Bank")
        assert bnb_target["approved_count"] == 1
        assert bnb_target["ready_to_dispatch"] is True
        assert bnb_target["signed_report_number"] is not None
        qr_after = sup_client.get(
            f"/cases/{case_id}/reports/qr",
            params={"report_type": "freeze_letter", "bank_name": "Bharat Nagarik Bank"},
        ).json()
        assert qr_after["signed"] is True

        # MUST NOT count as money held or mark case CLOSED yet
        assert _cases[case_id]["holds"] == {}
        assert _cases[case_id]["supervisor"].state.status == CaseStatus.AWAITING_BANK
        assert _cases[case_id]["supervisor"].state.final_report["total_recovered"] == 0
        assert not any(r.action == "case_closed" for r in audit_log.records)
        stats_pre = sup_client.get("/supervisor/stats").json()
        assert stats_pre["total_frozen_inr"] == 0
        assert stats_pre["active_holds_count"] == 0

        # Build a valid acknowledgment PDF for confirm-hold validation
        buf = io.BytesIO()
        canvas = Canvas(buf)
        canvas.drawString(50, 750, "SYNTHETIC BANK HOLD CONFIRMATION")
        canvas.save()
        valid_pdf = buf.getvalue()
        valid_sha = hashlib.sha256(valid_pdf).hexdigest()
        valid_b64 = base64.b64encode(valid_pdf).decode("ascii")
        today_str = datetime.now(timezone.utc).date().isoformat()

        # Server validation rejects bad ref, bad amount bounds, zero sum, fake PDF, and >5MB
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/confirm-hold",
                headers=_csrf_headers(sup_csrf),
                json={
                    "reference": "   ",
                    "confirmed_on": today_str,
                    "amounts": {"Z": 1000},
                    "evidence_pdf_base64": valid_b64,
                },
            ).status_code
            == 422
        )
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/confirm-hold",
                headers=_csrf_headers(sup_csrf),
                json={
                    "reference": "BANK-REF-1",
                    "confirmed_on": today_str,
                    "amounts": {"Z": 999_999_999},
                    "evidence_pdf_base64": valid_b64,
                },
            ).status_code
            == 422
        )
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/confirm-hold",
                headers=_csrf_headers(sup_csrf),
                json={
                    "reference": "BANK-REF-1",
                    "confirmed_on": today_str,
                    "amounts": {"Z": 0},
                    "evidence_pdf_base64": valid_b64,
                },
            ).status_code
            == 422
        )
        fake_pdf_b64 = base64.b64encode(b"%PDF-1.4\nnot-a-real-pdf-body").decode("ascii")
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/confirm-hold",
                headers=_csrf_headers(sup_csrf),
                json={
                    "reference": "BANK-REF-1",
                    "confirmed_on": today_str,
                    "amounts": {"Z": 50000},
                    "evidence_pdf_base64": fake_pdf_b64,
                },
            ).status_code
            == 422
        )
        oversize_b64 = base64.b64encode(valid_pdf + b"0" * 5_000_000).decode("ascii")
        assert (
            sup_client.post(
                f"/freeze-requests/{req_id}/confirm-hold",
                headers=_csrf_headers(sup_csrf),
                json={
                    "reference": "BANK-REF-1",
                    "confirmed_on": today_str,
                    "amounts": {"Z": 50000},
                    "evidence_pdf_base64": oversize_b64,
                },
            ).status_code
            == 422
        )

        # Valid confirm-hold transitions DISPATCHED -> HOLD_ACTIVE, stores PDF SHA-256 & closes case
        z_target = sub["target_accounts"][0]["held_amount"]
        conf_res = sup_client.post(
            f"/freeze-requests/{req_id}/confirm-hold",
            headers=_csrf_headers(sup_csrf),
            json={
                "reference": "BNB-HOLD-ACK-77",
                "confirmed_on": today_str,
                "amounts": {"Z": z_target},
                "evidence_pdf_base64": valid_b64,
            },
        )
        assert conf_res.status_code == 200, conf_res.text
        conf_body = conf_res.json()
        assert conf_body["status"] == "HOLD_ACTIVE"
        assert conf_body["bank_confirmation_sha256"] == valid_sha
        assert conf_body["bank_confirmation_reference"] == "BNB-HOLD-ACK-77"
        assert _cases[case_id]["holds"]["Z"]["evidence_sha256"] == valid_sha
        assert _cases[case_id]["supervisor"].state.status == CaseStatus.CLOSED
        assert any(r.action == "case_closed" for r in audit_log.records)
        stats_post = sup_client.get("/supervisor/stats").json()
        assert stats_post["total_frozen_inr"] == z_target
        assert stats_post["active_holds_count"] == 1
