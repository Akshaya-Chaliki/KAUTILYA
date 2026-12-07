"""FastAPI router for Maker-Checker Freeze Approval Workflow (`/freeze-requests`)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from kautilya.agents.base import CaseStatus
from kautilya.agents.supervisor import Supervisor
from kautilya.api.roles import Role, get_current_user, require_csrf, require_supervisor
from kautilya.auth.service import AuthenticatedUser
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.recovery.deadlines import evaluate_hold_deadline
from kautilya.recovery.freeze_requests import (
    STATUTORY_HOLD_VERIFY_NOTE,
    FreezeRequestStatus,
    FreezeRequestStore,
    IllegalTransitionError,
    build_immutable_case_snapshot,
    build_target_accounts_for_case,
    compute_canonical_sha256,
    compute_case_state_fingerprint,
    get_review_alert_minutes,
    serialize_freeze_request,
)
from kautilya.reports.dispatch import send_freeze_dispatch
from kautilya.reports.service import generate_report_pdf
from kautilya.reports.setup_cert import setup_demo_certificate


class ChecklistInput(BaseModel):
    conservation_passed: bool = True
    evidence_verified: bool = True
    legal_basis_attached: bool = True


class CreateFreezeRequestInput(BaseModel):
    case_id: str = Field(..., min_length=1)
    account_ids: Optional[List[str]] = None
    investigator_note: str = Field(default="", max_length=4000)
    checklist: ChecklistInput = Field(default_factory=ChecklistInput)


class UpdateFreezeRequestInput(BaseModel):
    account_ids: Optional[List[str]] = None
    investigator_note: str = Field(default="", max_length=4000)
    checklist: ChecklistInput = Field(default_factory=ChecklistInput)


class SubmitFreezeRequestInput(BaseModel):
    investigator_note: Optional[str] = Field(default=None, max_length=4000)
    checklist: Optional[ChecklistInput] = None


class ReviewDecisionInput(BaseModel):
    reason: str = Field(default="", max_length=2000)


class DispatchFreezeRequestInput(BaseModel):
    channel: str = Field(default="official_nodal_portal", max_length=120)
    reference: str = Field(default="", max_length=240)
    reason: str = Field(default="", max_length=2000)


class HoldLifecycleInput(BaseModel):
    extension_days: int = Field(default=90, ge=1, le=90)
    as_of: Optional[str] = None
    reason: str = Field(default="", max_length=1000)


def _enforce_not_viewer(user: AuthenticatedUser) -> Role:
    role = Role(user.role)
    if role == Role.VIEWER:
        raise HTTPException(
            status_code=403,
            detail="Viewer role is read-only and cannot create or modify freeze requests.",
        )
    return role


def _enforce_separation_of_duties(created_by: str, reviewer: AuthenticatedUser) -> None:
    if created_by == reviewer.username:
        raise HTTPException(
            status_code=403,
            detail="Separation of duties: a supervisor cannot review, approve, reject, return, or dispatch a freeze request they submitted themselves.",
        )


def _apply_case_hold_and_agents(
    *,
    case_id: str,
    case: Dict[str, Any],
    approved_account_ids: List[str],
    approver_name: str,
    approved_at_iso: str,
) -> None:
    approved_list: List[str] = case.setdefault("approved_accounts", [])
    holds_map: Dict[str, Dict[str, Any]] = case.setdefault("holds", {})
    start_dt = datetime.fromisoformat(approved_at_iso).date()

    for aid in approved_account_ids:
        if aid not in approved_list:
            approved_list.append(aid)
        if aid not in holds_map:
            holds_map[aid] = {
                "start_date": start_dt,
                "extension_days": 0,
                "covered_by_legal_direction": False,
                "legal_direction_ref": None,
            }

    sup: Optional[Supervisor] = case.get("supervisor")
    if sup is not None:
        sup.state.approval_granted = True
        sup.state.approved_by = approver_name
        sup.state.approval_timestamp = approved_at_iso
        sup.state.approved_accounts = list(approved_list)
        sup.state.status = CaseStatus.CLOSED

        notices: List[str] = []
        for aid in sup.state.approved_accounts:
            match = sup.state.crypto_matches.get(aid)
            if match and match.matched:
                amt = case["result"]["features"].get(aid)
                inflow_amt = amt.inflow if amt else 0
                snippet = crypto_watchlist.generate_str_snippet(aid, inflow_amt)
                if snippet:
                    notices.append(snippet)
            else:
                notices.append(
                    f"Draft requisition under Section 106 & Section 94 BNSS, 2023 (VERIFY WITH A LEGAL SOURCE): Account '{aid}' identified as layering mule with high risk score. Debit freeze and KYC production requested."
                )

        sup.state.legal_packet = {
            "case_id": case_id,
            "approved_by": approver_name,
            "approval_timestamp": approved_at_iso,
            "statutory_notices": notices,
        }
        sup.state.final_report = {
            "case_id": case_id,
            "generated_at": approved_at_iso,
            "investigator": approver_name,
            "total_victim_loss": int(sup.state.validation_result.victim_outflow)
            if sup.state.validation_result
            else 0,
            "total_recovered": int(
                sum(
                    int(e.balance)
                    for e in sup.state.freeze_recommendations
                    if e.account_id in sup.state.approved_accounts
                )
            ),
            "top_collector": sup.state.graph_data.get("top_collector"),
            "approved_freezes": list(sup.state.approved_accounts),
            "crypto_offramps": [
                aid
                for aid, m in sup.state.crypto_matches.items()
                if getattr(m, "matched", False)
            ],
            "audit_trail_events": len(sup.state.agent_trace) + 1,
        }
        sup.state.agent_trace.append(
            {
                "agent": "SupervisorChecker",
                "role": "Authorizing Supervisor (Maker-Checker Gate)",
                "action": "approve_freeze_request",
                "status": CaseStatus.APPROVED.value,
                "timestamp": approved_at_iso,
                "details": {
                    "approved_accounts": list(approved_list),
                    "approver": approver_name,
                },
            }
        )
        sup.state.agent_trace.append(
            {
                "agent": "LegalAgent",
                "role": "BNSS 2023 (§106 & §94 — VERIFY) freeze requisitions and FIU STR drafting",
                "action": "legal_drafting_complete",
                "status": CaseStatus.LEGAL_DRAFTED.value,
                "timestamp": approved_at_iso,
                "details": {"clauses_generated": len(notices)},
            }
        )
        sup.state.agent_trace.append(
            {
                "agent": "ReportAgent",
                "role": "Forensic case dossier compilation and cryptographic sealing",
                "action": "case_closed",
                "status": CaseStatus.CLOSED.value,
                "timestamp": approved_at_iso,
                "details": {"approved_freezes": list(approved_list)},
            }
        )


def create_freeze_request_router(
    cases_store: Dict[str, Dict[str, Any]],
    signed_store: Dict[str, Any],
    outbox_store: Dict[str, List[Dict[str, Any]]],
    store_provider: Optional[Callable[[], FreezeRequestStore]] = None,
) -> APIRouter:
    router = APIRouter(prefix="/freeze-requests", tags=["freeze-requests"])

    def _get_store() -> FreezeRequestStore:
        return store_provider() if store_provider else FreezeRequestStore()

    @router.post("")
    def create_freeze_request_draft(
        req: CreateFreezeRequestInput,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> Dict[str, Any]:
        role = _enforce_not_viewer(user)
        if req.case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        case = cases_store[req.case_id]
        try:
            targets = build_target_accounts_for_case(case, req.account_ids)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        checklist = {
            "conservation_passed": bool(
                req.checklist.conservation_passed and case["result"]["validation"].conserved
            ),
            "evidence_verified": bool(req.checklist.evidence_verified),
            "legal_basis_attached": bool(req.checklist.legal_basis_attached),
        }
        store = _get_store()
        rec = store.create_draft(
            case_id=req.case_id,
            actor=user.username,
            actor_name=user.display_name or user.username,
            role=role.value,
            target_accounts=targets,
            investigator_note=req.investigator_note,
            checklist=checklist,
        )
        return serialize_freeze_request(rec, is_viewer=False)

    @router.put("/{request_id}")
    def edit_freeze_request_draft(
        request_id: str,
        req: UpdateFreezeRequestInput,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> Dict[str, Any]:
        role = _enforce_not_viewer(user)
        store = _get_store()
        existing = store.get(request_id)
        if existing is None:
            raise HTTPException(404, "Freeze request not found")
        if existing.created_by != user.username:
            raise HTTPException(
                403, "Only the creator of a freeze request may edit its draft."
            )
        if existing.case_id not in cases_store:
            raise HTTPException(404, "Case not found in active memory")
        case = cases_store[existing.case_id]
        try:
            targets = build_target_accounts_for_case(
                case,
                req.account_ids
                if req.account_ids is not None
                else [t["account_id"] for t in existing.target_accounts],
            )
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        checklist = {
            "conservation_passed": bool(
                req.checklist.conservation_passed and case["result"]["validation"].conserved
            ),
            "evidence_verified": bool(req.checklist.evidence_verified),
            "legal_basis_attached": bool(req.checklist.legal_basis_attached),
        }
        try:
            updated = store.update_draft(
                request_id,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=role.value,
                target_accounts=targets,
                investigator_note=req.investigator_note,
                checklist=checklist,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/submit")
    def submit_freeze_request(
        request_id: str,
        req: Optional[SubmitFreezeRequestInput] = None,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> Dict[str, Any]:
        role = _enforce_not_viewer(user)
        store = _get_store()
        existing = store.get(request_id)
        if existing is None:
            raise HTTPException(404, "Freeze request not found")
        if existing.created_by != user.username:
            raise HTTPException(
                403, "Only the creator of a freeze request may submit it."
            )
        if existing.case_id not in cases_store:
            raise HTTPException(404, "Case not found in active memory")
        case = cases_store[existing.case_id]

        note = (
            req.investigator_note
            if (req and req.investigator_note is not None)
            else existing.investigator_note
        )
        chk_in = req.checklist if (req and req.checklist is not None) else None
        conserved = bool(case["result"]["validation"].conserved)
        if not conserved:
            raise HTTPException(
                400,
                "Cannot submit freeze request: flow conservation check failed on this case.",
            )
        checklist = {
            "conservation_passed": conserved
            and (chk_in.conservation_passed if chk_in else existing.checklist.get("conservation_passed", True)),
            "evidence_verified": (
                chk_in.evidence_verified
                if chk_in
                else existing.checklist.get("evidence_verified", True)
            ),
            "legal_basis_attached": (
                chk_in.legal_basis_attached
                if chk_in
                else existing.checklist.get("legal_basis_attached", True)
            ),
        }
        if not all(checklist.values()):
            raise HTTPException(
                400,
                "All pre-submit checklist items (conservation, evidence integrity, legal basis) must be confirmed before submission.",
            )

        # Refresh target balances from live case at submission moment before sealing snapshot
        try:
            fresh_targets = build_target_accounts_for_case(
                case, [t["account_id"] for t in existing.target_accounts]
            )
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        snapshot, snap_hash = build_immutable_case_snapshot(
            case_id=existing.case_id,
            case=case,
            target_accounts=fresh_targets,
            investigator_note=note,
        )
        if not snapshot["evidence"]["audit_chain_valid"] or not snapshot["evidence"]["merkle_valid"]:
            raise HTTPException(
                400,
                "Cannot submit freeze request: audit hash chain or Merkle evidence verification failed.",
            )

        try:
            submitted = store.submit(
                request_id,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=role.value,
                snapshot=snapshot,
                snapshot_hash=snap_hash,
                checklist=checklist,
                investigator_note=note,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(submitted, is_viewer=False)

    @router.get("")
    def list_freeze_requests(
        case_id: Optional[str] = Query(default=None),
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Dict[str, Any]:
        role = Role(user.role)
        is_viewer = role == Role.VIEWER
        store = _get_store()
        records = store.list_requests(
            viewer_role=role,
            username=user.username,
            case_id=case_id,
        )
        return {
            "items": [serialize_freeze_request(r, is_viewer=is_viewer) for r in records],
            "review_alert_threshold_minutes": get_review_alert_minutes(),
            "statutory_hold_note": STATUTORY_HOLD_VERIFY_NOTE,
            "masked": is_viewer,
        }

    @router.get("/{request_id}")
    def get_freeze_request_detail(
        request_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Dict[str, Any]:
        role = Role(user.role)
        is_viewer = role == Role.VIEWER
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        if role == Role.INVESTIGATOR and rec.created_by != user.username:
            raise HTTPException(
                403, "Investigators may only inspect their own freeze requests."
            )
        if is_viewer and rec.status == FreezeRequestStatus.DRAFT.value:
            raise HTTPException(403, "Draft freeze requests are not visible to viewers.")
        return serialize_freeze_request(rec, is_viewer=is_viewer)

    @router.post("/{request_id}/start-review")
    def start_freeze_request_review(
        request_id: str,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)
        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.UNDER_REVIEW,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason="Supervisor started review",
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/approve")
    def approve_freeze_request(
        request_id: str,
        req: Optional[ReviewDecisionInput] = None,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)

        if rec.status != FreezeRequestStatus.UNDER_REVIEW.value:
            # Delegate to validate_transition so error format is consistent
            try:
                store.transition(
                    request_id,
                    new_status=FreezeRequestStatus.APPROVED,
                    actor=user.username,
                    actor_name=user.display_name or user.username,
                    role=Role.SUPERVISOR.value,
                    reason=(req.reason if req else "") or "Approved",
                )
            except IllegalTransitionError as exc:
                raise HTTPException(409, str(exc)) from exc

        if rec.case_id not in cases_store:
            raise HTTPException(
                409,
                "Case is not loaded in active memory; cannot verify live case state against snapshot.",
            )
        case = cases_store[rec.case_id]

        # Verify immutable snapshot hash & ensure live case has not mutated since submission
        if not rec.snapshot or not rec.snapshot_hash:
            raise HTTPException(409, "Freeze request is missing its sealed snapshot.")
        recomputed_snap_hash = compute_canonical_sha256(rec.snapshot)
        if recomputed_snap_hash != rec.snapshot_hash:
            raise HTTPException(
                409,
                "Snapshot integrity check failed: stored snapshot does not match snapshot_hash.",
            )
        live_fp = compute_case_state_fingerprint(rec.case_id, case)
        if live_fp != rec.snapshot.get("case_fingerprint"):
            raise HTTPException(
                409,
                f"Stale snapshot ({rec.snapshot_hash[:12]}…): the case changed after submission. A fresh submission is required.",
            )

        reason_clean = (req.reason.strip() if req and req.reason else "") or "Approved after forensic snapshot verification"
        approver_display = user.display_name or user.username
        approved_ts = datetime.now(timezone.utc).isoformat()

        # 1. Transition UNDER_REVIEW -> APPROVED
        try:
            store.transition(
                request_id,
                new_status=FreezeRequestStatus.APPROVED,
                actor=user.username,
                actor_name=approver_display,
                role=Role.SUPERVISOR.value,
                reason=reason_clean,
                now_iso=approved_ts,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc

        # 2. Start 90-day hold clock & unlock LegalAgent / ReportAgent
        target_ids = [str(t["account_id"]) for t in rec.target_accounts]
        _apply_case_hold_and_agents(
            case_id=rec.case_id,
            case=case,
            approved_account_ids=target_ids,
            approver_name=approver_display,
            approved_at_iso=approved_ts,
        )

        # 3. Generate & pyHanko-sign bank-grouped freeze letters
        setup_demo_certificate()
        banks_grouped: Dict[str, List[Dict[str, Any]]] = {}
        for t in rec.target_accounts:
            banks_grouped.setdefault(t["bank_name"], []).append(t)

        signed_meta_list: List[Dict[str, Any]] = []
        letter_blobs: List[Dict[str, Any]] = []
        for bank_name in sorted(banks_grouped.keys()):
            bank_accts = banks_grouped[bank_name]
            pdf_res = generate_report_pdf(
                report_type="freeze_letter",
                case_id=rec.case_id,
                case=case,
                role=Role.SUPERVISOR,
                actor=approver_display,
                bank_name=bank_name,
                sign=True,
            )
            signed_store[f"{rec.case_id}:{pdf_res.report_number}"] = pdf_res
            signed_meta_list.append(
                {
                    "bank_name": bank_name,
                    "report_number": pdf_res.report_number,
                    "filename": pdf_res.filename,
                    "pdf_sha256": pdf_res.pdf_sha256,
                    "cert_fingerprint": pdf_res.cert_fingerprint,
                    "signed_by": pdf_res.signed_by or approver_display,
                    "signed_at_ist": pdf_res.signed_at_ist or pdf_res.generated_at_ist,
                    "account_ids": [a["account_id"] for a in bank_accts],
                    "total_held": int(sum(int(a["held_amount"]) for a in bank_accts)),
                }
            )
            letter_blobs.append(
                {
                    "report_number": pdf_res.report_number,
                    "bank_name": bank_name,
                    "filename": pdf_res.filename,
                    "pdf_sha256": pdf_res.pdf_sha256,
                    "cert_fingerprint": pdf_res.cert_fingerprint,
                    "signed_by": pdf_res.signed_by or approver_display,
                    "signed_at_ist": pdf_res.signed_at_ist or pdf_res.generated_at_ist,
                    "pdf_bytes": pdf_res.pdf_bytes,
                }
            )

        # 4. Transition APPROVED -> LETTERS_SIGNED
        signed_rec = store.transition(
            request_id,
            new_status=FreezeRequestStatus.LETTERS_SIGNED,
            actor=user.username,
            actor_name=approver_display,
            role=Role.SUPERVISOR.value,
            reason=f"Generated and PKCS#7-signed {len(signed_meta_list)} bank freeze letter(s)",
            signed_letters=signed_meta_list,
            letter_blobs=letter_blobs,
        )
        return serialize_freeze_request(signed_rec, is_viewer=False)

    @router.post("/{request_id}/reject")
    def reject_freeze_request(
        request_id: str,
        req: ReviewDecisionInput,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        reason_clean = req.reason.strip()
        if not reason_clean:
            raise HTTPException(
                400, "A non-empty reason is required when rejecting a freeze request."
            )
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)
        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.REJECTED,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason=reason_clean,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/return")
    def return_freeze_request_for_changes(
        request_id: str,
        req: ReviewDecisionInput,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        reason_clean = req.reason.strip()
        if not reason_clean:
            raise HTTPException(
                400,
                "A non-empty reason is required when returning a freeze request for changes.",
            )
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)
        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.RETURNED_FOR_CHANGES,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason=reason_clean,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/dispatch")
    def dispatch_freeze_request_letters(
        request_id: str,
        req: Optional[DispatchFreezeRequestInput] = None,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)

        channel = (req.channel.strip() if req and req.channel else "") or "official_nodal_portal"
        reference = req.reference.strip() if req and req.reference else ""
        reason_clean = (
            req.reason.strip() if req and req.reason else ""
        ) or f"Letters dispatched via {channel}"

        try:
            store.transition(
                request_id,
                new_status=FreezeRequestStatus.DISPATCHED,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason=reason_clean,
                dispatch_channel=channel,
                dispatch_reference=reference,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc

        # If case is in memory, also record local outbox archival packets for each signed bank
        if rec.case_id in cases_store:
            case = cases_store[rec.case_id]
            for sl in rec.signed_letters:
                try:
                    send_freeze_dispatch(
                        case_id=rec.case_id,
                        case=case,
                        signed_store=signed_store,
                        outbox_store=outbox_store,
                        bank_name=sl["bank_name"],
                        actor=user.display_name or user.username,
                        role=Role.SUPERVISOR,
                        mode="local_outbox",
                        note=reason_clean,
                    )
                except Exception:
                    pass

        # Transition DISPATCHED -> HOLD_ACTIVE once letters are dispatched and holds are running
        active_rec = store.transition(
            request_id,
            new_status=FreezeRequestStatus.HOLD_ACTIVE,
            actor=user.username,
            actor_name=user.display_name or user.username,
            role=Role.SUPERVISOR.value,
            reason="90-day hold active following official dispatch (VERIFY WITH A LEGAL SOURCE)",
        )
        return serialize_freeze_request(active_rec, is_viewer=False)

    @router.post("/{request_id}/extend-hold")
    def extend_freeze_request_hold(
        request_id: str,
        req: HoldLifecycleInput,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)

        if rec.case_id in cases_store:
            holds_map = cases_store[rec.case_id].get("holds", {})
            for t in rec.target_accounts:
                aid = t["account_id"]
                if aid in holds_map:
                    cur_ext = holds_map[aid].get("extension_days", 0)
                    holds_map[aid]["extension_days"] = min(90, cur_ext + req.extension_days)

        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.EXTENDED,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason=req.reason.strip()
                or f"Hold extended by +{req.extension_days}d (VERIFY WITH A LEGAL SOURCE)",
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/expire-hold")
    def expire_freeze_request_hold(
        request_id: str,
        req: Optional[HoldLifecycleInput] = None,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)

        if req and req.as_of and rec.case_id in cases_store:
            try:
                ref_dt = date.fromisoformat(req.as_of)
            except ValueError as exc:
                raise HTTPException(400, "as_of must be YYYY-MM-DD") from exc
            holds_map = cases_store[rec.case_id].get("holds", {})
            for t in rec.target_accounts:
                aid = t["account_id"]
                if aid in holds_map:
                    meta = holds_map[aid]
                    st = evaluate_hold_deadline(
                        account_id=aid,
                        start_date=meta["start_date"],
                        as_of=ref_dt,
                        extension_days=meta.get("extension_days", 0),
                        covered_by_legal_direction=meta.get(
                            "covered_by_legal_direction", False
                        ),
                        legal_direction_ref=meta.get("legal_direction_ref"),
                    )
                    if st.status != "expired":
                        raise HTTPException(
                            400,
                            f"Hold for account '{aid}' has not expired as of {req.as_of} (status: {st.status}).",
                        )

        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.EXPIRED,
                actor=user.username,
                actor_name=user.display_name or user.username,
                role=Role.SUPERVISOR.value,
                reason=(req.reason.strip() if req and req.reason else "")
                or "Hold window expired without court attachment order",
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc
        return serialize_freeze_request(updated, is_viewer=False)

    @router.get("/{request_id}/letters/{report_number}/pdf")
    def download_freeze_request_signed_letter(
        request_id: str,
        report_number: str,
        download: bool = Query(default=True),
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Response:
        role = Role(user.role)
        if role == Role.VIEWER:
            raise HTTPException(
                403,
                "Viewer role may not download unmasked signed bank freeze letters.",
            )
        store = _get_store()
        rec = store.get(request_id)
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        if role == Role.INVESTIGATOR and rec.created_by != user.username:
            raise HTTPException(
                403, "Investigators may only access letters on their own requests."
            )
        blob_row = store.get_signed_letter_blob(request_id, report_number)
        if blob_row is None:
            raise HTTPException(
                404,
                "Signed freeze letter not found — letters are generated only after supervisor approval.",
            )
        disp = "attachment" if download else "inline"
        return Response(
            content=blob_row["pdf_bytes"],
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'{disp}; filename="{blob_row["filename"]}"',
                "X-Report-Number": blob_row["report_number"],
                "X-Pdf-Sha256": blob_row["pdf_sha256"],
                "X-Report-Signed": "true",
                "X-Cert-Fingerprint": blob_row.get("cert_fingerprint") or "",
            },
        )

    return router
