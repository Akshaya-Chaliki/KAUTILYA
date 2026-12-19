"""FastAPI router for Maker-Checker Freeze Approval Workflow (`/freeze-requests`)."""

from __future__ import annotations

import base64
from datetime import date, datetime, timezone
import hashlib
import io
import os
from pathlib import Path
import threading
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pyhanko.pdf_utils.reader import PdfFileReader

from kautilya.agents.base import CaseStatus
from kautilya.agents.supervisor import Supervisor
from kautilya.config import offline_mode
from kautilya.api.roles import Role, get_current_user, require_csrf, require_supervisor, check_case_access
from kautilya.audit.log import audit_log
from kautilya.auth.service import AuthenticatedUser
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.evidence.merkle import build_merkle_tree, verify_bundle
from kautilya.recovery.deadlines import evaluate_hold_deadline
from kautilya.recovery.freeze_requests import (
    RESUMABLE_SIGNING_STATUSES,
    STATUTORY_HOLD_VERIFY_NOTE,
    FreezeRequestRecord,
    FreezeRequestStatus,
    FreezeRequestStore,
    IllegalTransitionError,
    SigningInProgressError,
    build_evidence_items,
    build_immutable_case_snapshot,
    build_target_accounts_for_case,
    compute_canonical_sha256,
    compute_case_state_fingerprint,
    get_review_alert_minutes,
    serialize_freeze_request,
)
from kautilya.reports.dispatch import DEMO_BANKS, demo_mail_enabled, get_smtp_config, send_freeze_dispatch
from kautilya.reports.service import generate_report_pdf
from kautilya.reports.setup_cert import setup_demo_certificate

_REQ_LOCKS_GUARD = threading.Lock()
_REQ_LOCKS: Dict[str, threading.Lock] = {}


def _get_request_lock(request_id: str) -> threading.Lock:
    with _REQ_LOCKS_GUARD:
        lock = _REQ_LOCKS.get(request_id)
        if lock is None:
            lock = threading.Lock()
            _REQ_LOCKS[request_id] = lock
        return lock


def _read_attr(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _get_cert_dir_override() -> Optional[Path]:
    env_cert_dir = os.environ.get("KAUTILYA_CERT_DIR", "").strip()
    return Path(env_cert_dir) if env_cert_dir else None


def _rehydrate_signed_store_entry(
    signed_store: Any,
    case_id: str,
    letter_row: Dict[str, Any],
) -> None:
    """Restore a persisted signed letter blob into an in-memory dict signed_store after restart."""
    report_number = str(letter_row["report_number"])
    key = f"{case_id}:{report_number}"
    if key in signed_store or type(signed_store) is not dict:
        return
    try:
        from kautilya.reports.service import GeneratedReport

        signed_store[key] = GeneratedReport(
            report_number=report_number,
            report_type="freeze_letter",
            case_id=case_id,
            filename=str(letter_row["filename"]),
            pdf_bytes=bytes(letter_row["pdf_bytes"]),
            generated_at_utc=str(
                letter_row.get("created_at") or datetime.now(timezone.utc).isoformat()
            ),
            generated_at_ist=str(letter_row["signed_at_ist"]),
            prepared_by=str(letter_row["signed_by"]),
            role="supervisor",
            masked=False,
            signed=True,
            signed_by=str(letter_row["signed_by"]),
            signed_at_ist=str(letter_row["signed_at_ist"]),
            cert_fingerprint=letter_row.get("cert_fingerprint"),
            evidence_hash="",
            content_hash="",
            pdf_sha256=str(letter_row["pdf_sha256"]),
            qr_payload="",
            qr_svg="",
        )
    except Exception:
        signed_store[key] = SimpleNamespace(
            report_number=report_number,
            report_type="freeze_letter",
            case_id=case_id,
            bank_name=str(letter_row["bank_name"]),
            filename=str(letter_row["filename"]),
            pdf_bytes=bytes(letter_row["pdf_bytes"]),
            pdf_sha256=str(letter_row["pdf_sha256"]),
            cert_fingerprint=letter_row.get("cert_fingerprint"),
            signed=True,
            signed_by=str(letter_row["signed_by"]),
            signed_at_ist=str(letter_row["signed_at_ist"]),
            generated_at_ist=str(letter_row["signed_at_ist"]),
        )


def _find_existing_outbox_entry(
    outbox_store: Dict[str, List[Dict[str, Any]]],
    case_id: str,
    bank_name: str,
    report_number: str,
) -> Optional[Any]:
    for entry in outbox_store.get(case_id, []):
        if (
            str(_read_attr(entry, "bank_name", "")) == bank_name
            and str(_read_attr(entry, "report_number", "")) == report_number
        ):
            return entry
    return None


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
    auto_dispatch: bool = False
    dispatch_channel: str = Field(default="local_outbox", max_length=120)
    dispatch_reference: str = Field(default="", max_length=240)


class DispatchFreezeRequestInput(BaseModel):
    channel: str = Field(default="local_outbox", max_length=120)
    reference: str = Field(default="", max_length=240)
    reason: str = Field(default="", max_length=2000)


class HoldLifecycleInput(BaseModel):
    extension_days: int = Field(default=90, ge=1, le=90)
    as_of: Optional[str] = None
    reason: str = Field(default="", max_length=1000)


class BankConfirmationInput(BaseModel):
    reference: str = Field(min_length=3, max_length=240)
    evidence_pdf_base64: str = Field(min_length=12, max_length=7_000_000)
    amounts: Dict[str, int]
    confirmed_on: date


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


def _try_reconstruct_case_from_snapshot(
    case_id: str,
    snapshot: Dict[str, Any],
    cases_store: Any,
) -> Optional[Dict[str, Any]]:
    """Rehydrate a pre-SQLite or evicted case deterministically from its verified snapshot."""
    edges = snapshot.get("graph_summary", {}).get("edges") or []
    if not edges:
        return None
    from kautilya.ingestion.validator import Account, Transaction

    txns: List[Transaction] = []
    inflow: Dict[str, int] = {}
    outflow: Dict[str, int] = {}
    nodes: Set[str] = set()
    for e in edges:
        txn = Transaction(
            txn_id=str(e["txn_id"]),
            from_account=str(e["from_account"]),
            to_account=str(e["to_account"]),
            amount=int(e["amount"]),
            timestamp=str(e["timestamp"]),
            channel=str(e["channel"]),
        )
        txns.append(txn)
        nodes.add(txn.from_account)
        nodes.add(txn.to_account)
        outflow[txn.from_account] = outflow.get(txn.from_account, 0) + txn.amount
        inflow[txn.to_account] = inflow.get(txn.to_account, 0) + txn.amount

    acct_types: Dict[str, str] = {}
    for ar in snapshot.get("account_reasons") or []:
        aid = str(ar.get("account_id", ""))
        role = str(ar.get("role", ""))
        if aid and role:
            acct_types[aid] = role

    for aid in sorted(nodes):
        if aid not in acct_types:
            if inflow.get(aid, 0) == 0:
                acct_types[aid] = "victim"
            elif outflow.get(aid, 0) == 0:
                acct_types[aid] = "offramp"
            else:
                acct_types[aid] = "mule"

    accounts = [
        Account(account_id=aid, account_type=acct_types[aid])
        for aid in sorted(acct_types.keys())
    ]
    victims = {a for a, t in acct_types.items() if t == "victim"}
    offramps = {a for a, t in acct_types.items() if t == "offramp"}
    reconstructor = getattr(cases_store, "_reconstructor", None)
    if callable(reconstructor):
        return reconstructor(
            case_id,
            {
                "accounts": accounts,
                "account_types": acct_types,
                "transactions": txns,
                "victims": victims,
                "offramps": offramps,
                "dossier_citations": [],
            },
        )
    return None


def _ensure_case_loaded_for_resume(
    rec: FreezeRequestRecord,
    cases_store: Dict[str, Dict[str, Any]],
    *,
    verify_fingerprint: bool = True,
) -> Dict[str, Any]:
    """Verify sealed snapshot integrity and load or rehydrate the case for signing/dispatch."""
    if not rec.snapshot or not rec.snapshot_hash:
        raise HTTPException(409, "Freeze request is missing its sealed snapshot.")
    if compute_canonical_sha256(rec.snapshot) != rec.snapshot_hash:
        raise HTTPException(
            409,
            "Snapshot integrity check failed: stored snapshot does not match snapshot_hash.",
        )

    if rec.case_id in cases_store:
        case = cases_store[rec.case_id]
        if verify_fingerprint:
            snap_fp = rec.snapshot.get("case_fingerprint")
            live_fp = compute_case_state_fingerprint(rec.case_id, case)
            if snap_fp and live_fp != snap_fp:
                raise HTTPException(
                    409,
                    f"Stale snapshot ({rec.snapshot_hash[:12]}…): the case changed after approval; cannot resume signing against modified data.",
                )
        return case

    reconstructed = _try_reconstruct_case_from_snapshot(rec.case_id, rec.snapshot, cases_store)
    if reconstructed is None:
        raise HTTPException(
            409,
            "Case is not loaded in active memory and could not be reconstructed from its snapshot.",
        )
    cases_store[rec.case_id] = reconstructed
    return cases_store[rec.case_id]


def _apply_case_hold_and_agents(
    *,
    case_id: str,
    case: Dict[str, Any],
    approved_account_ids: List[str],
    approver_name: str,
    approved_at_iso: str,
    request_id: Optional[str] = None,
) -> bool:
    """Idempotently reflect approved freeze accounts and unlock post-gate agents.

    Returns True if case state was mutated and should be synced.
    """
    mutated = False
    approved_list: List[str] = case.setdefault("approved_accounts", [])

    for aid in approved_account_ids:
        if aid not in approved_list:
            approved_list.append(aid)
            mutated = True

    sup: Optional[Supervisor] = case.get("supervisor")
    if sup is not None:
        eff_approver = sup.state.approved_by or approver_name
        eff_ts = sup.state.approval_timestamp or approved_at_iso
        if not sup.state.approval_granted:
            sup.state.approval_granted = True
            mutated = True
        if sup.state.approved_by != eff_approver:
            sup.state.approved_by = eff_approver
            mutated = True
        if sup.state.approval_timestamp != eff_ts:
            sup.state.approval_timestamp = eff_ts
            mutated = True
        if sup.state.approved_accounts != list(approved_list):
            sup.state.approved_accounts = list(approved_list)
            mutated = True
        if sup.state.status != CaseStatus.CLOSED and sup.state.status != CaseStatus.AWAITING_BANK:
            sup.state.status = CaseStatus.AWAITING_BANK
            mutated = True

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

        if mutated or not sup.state.legal_packet:
            sup.state.legal_packet = {
                "case_id": case_id,
                "approved_by": eff_approver,
                "approval_timestamp": eff_ts,
                "statutory_notices": notices,
            }
            mutated = True

        if sup.state.status != CaseStatus.CLOSED and (mutated or not sup.state.final_report):
            sup.state.final_report = {
                "case_id": case_id,
                "generated_at": eff_ts,
                "investigator": eff_approver,
                "total_victim_loss": int(sup.state.validation_result.victim_outflow)
                if sup.state.validation_result
                else 0,
                "total_recovered": 0,
                "total_approved_estimate": int(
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
            mutated = True

        def _has_trace(action_name: str) -> bool:
            target_set = set(approved_list)
            for ev in sup.state.agent_trace:
                if ev.get("action") != action_name:
                    continue
                details = ev.get("details") or {}
                if request_id and details.get("request_id") == request_id:
                    return True
                if action_name == "approve_freeze_request" and set(
                    details.get("approved_accounts") or []
                ) == target_set:
                    return True
                if action_name == "legal_drafting_complete" and details.get(
                    "clauses_generated"
                ) == len(notices):
                    return True
                if action_name == "awaiting_bank_confirmation" and set(
                    details.get("dispatched_accounts") or []
                ) == target_set:
                    return True
            return False

        if not _has_trace("approve_freeze_request"):
            sup.state.agent_trace.append(
                {
                    "agent": "SupervisorChecker",
                    "role": "Authorizing Supervisor (Maker-Checker Gate)",
                    "action": "approve_freeze_request",
                    "status": CaseStatus.APPROVED.value,
                    "timestamp": eff_ts,
                    "details": {
                        "request_id": request_id,
                        "approved_accounts": list(approved_list),
                        "approver": eff_approver,
                    },
                }
            )
            mutated = True
        if not _has_trace("legal_drafting_complete"):
            sup.state.agent_trace.append(
                {
                    "agent": "LegalAgent",
                    "role": "BNSS 2023 (§106 & §94 — VERIFY) freeze requisitions and FIU STR drafting",
                    "action": "legal_drafting_complete",
                    "status": CaseStatus.LEGAL_DRAFTED.value,
                    "timestamp": eff_ts,
                    "details": {
                        "request_id": request_id,
                        "clauses_generated": len(notices),
                    },
                }
            )
            mutated = True
        if not _has_trace("awaiting_bank_confirmation"):
            sup.state.agent_trace.append(
                {
                    "agent": "ReportAgent",
                    "role": "Bank hold dispatch & acknowledgment waiting gate",
                    "action": "awaiting_bank_confirmation",
                    "status": CaseStatus.AWAITING_BANK.value,
                    "timestamp": eff_ts,
                    "details": {
                        "request_id": request_id,
                        "dispatched_accounts": list(approved_list),
                        "total_recovered": 0,
                        "confirmed_holds_count": 0,
                    },
                }
            )
            mutated = True

    return mutated


def _close_case_after_bank_confirmation(
    *,
    case_id: str,
    case: Dict[str, Any],
    actor: str,
    actor_name: str,
    confirmed_ref: str,
    pdf_sha256: str,
) -> None:
    """Close case workflow ONLY after officer records verified bank acknowledgment."""
    confirmed_ts = datetime.now(timezone.utc).isoformat()
    holds_map = case.get("holds", {})
    confirmed_total = sum(
        int(h.get("confirmed_amount", 0))
        for h in holds_map.values()
        if isinstance(h, dict)
        and h.get("status") == "confirmed"
        and h.get("bank_confirmation_reference")
    )
    confirmed_accounts = sorted(
        aid
        for aid, h in holds_map.items()
        if isinstance(h, dict)
        and h.get("status") == "confirmed"
        and h.get("bank_confirmation_reference")
    )
    sup: Optional[Supervisor] = case.get("supervisor")
    if sup is not None:
        sup.state.status = CaseStatus.CLOSED
        report_data = dict(sup.state.final_report) if sup.state.final_report else {}
        report_data.update(
            {
                "case_id": case_id,
                "generated_at": confirmed_ts,
                "investigator": actor_name,
                "total_victim_loss": int(sup.state.validation_result.victim_outflow)
                if sup.state.validation_result
                else report_data.get("total_victim_loss", 0),
                "total_recovered": confirmed_total,
                "confirmed_holds": confirmed_accounts,
                "bank_confirmation_reference": confirmed_ref,
                "bank_confirmation_sha256": pdf_sha256,
                "audit_trail_events": len(sup.state.agent_trace) + 1,
            }
        )
        sup.state.final_report = report_data
        sup.state.agent_trace.append(
            {
                "agent": "ReportAgent",
                "role": "Forensic case dossier compilation and closure after bank confirmation",
                "action": "case_closed",
                "status": CaseStatus.CLOSED.value,
                "timestamp": confirmed_ts,
                "details": {
                    "confirmed_accounts": confirmed_accounts,
                    "total_recovered": confirmed_total,
                    "bank_confirmation_reference": confirmed_ref,
                    "bank_confirmation_sha256": pdf_sha256,
                },
            }
        )
    audit_log.log_action(
        action="case_closed",
        actor=actor,
        case_id=case_id,
        model_version="v1.0.0",
        details={
            "confirmed_accounts": confirmed_accounts,
            "total_recovered": confirmed_total,
            "bank_confirmation_reference": confirmed_ref,
            "bank_confirmation_sha256": pdf_sha256,
        },
        timestamp=confirmed_ts,
    )


def _evaluate_approval_verification(
    rec: FreezeRequestRecord,
    candidate_case: Optional[Dict[str, Any]],
    user: AuthenticatedUser,
) -> Tuple[List[Dict[str, Any]], int, str]:
    """Evaluate all 7 approval verification gates atomically before mutating state."""
    checks: List[Dict[str, Any]] = []
    first_status = 409
    first_detail = "Verification checks failed."
    failure_recorded = False

    def _record_fail(status_code: int, detail_msg: str) -> None:
        nonlocal first_status, first_detail, failure_recorded
        if not failure_recorded:
            first_status = status_code
            first_detail = detail_msg
            failure_recorded = True

    # 1. Different maker and checker
    sod_ok = rec.created_by != user.username
    if not sod_ok:
        _record_fail(
            403,
            "Separation of duties: a supervisor cannot review, approve, reject, return, or dispatch a freeze request they submitted themselves.",
        )
    checks.append(
        {
            "name": "Different maker and checker",
            "passed": sod_ok,
            "detail": (
                f"Submitted by {rec.created_by}; reviewed independently by {user.username}."
                if sod_ok
                else f"Maker '{rec.created_by}' cannot equal checker '{user.username}'."
            ),
        }
    )

    # 2. Sealed snapshot hash
    has_snap = bool(rec.snapshot and rec.snapshot_hash)
    snap_ok = bool(has_snap and compute_canonical_sha256(rec.snapshot) == rec.snapshot_hash)
    if not snap_ok:
        msg = (
            "Freeze request is missing its sealed snapshot."
            if not has_snap
            else "Snapshot integrity check failed: stored snapshot does not match snapshot_hash."
        )
        _record_fail(409, msg)
    checks.append(
        {
            "name": "Sealed snapshot hash",
            "passed": snap_ok,
            "detail": (
                f"SHA-256 {(rec.snapshot_hash or '')[:12]}… verified against sealed snapshot."
                if snap_ok
                else (
                    "Sealed forensic snapshot is missing."
                    if not has_snap
                    else "Stored snapshot payload does not match sealed SHA-256 hash."
                )
            ),
        }
    )

    # 3. Case unchanged
    if candidate_case is None:
        case_ok = False
        case_detail = "Case is not loaded in active memory; cannot verify live case state against snapshot."
        _record_fail(409, case_detail)
    else:
        live_fp = compute_case_state_fingerprint(rec.case_id, candidate_case)
        snap_fp = rec.snapshot.get("case_fingerprint") if rec.snapshot else None
        case_ok = bool(snap_ok and snap_fp and live_fp == snap_fp)
        if case_ok:
            case_detail = f"Live case fingerprint {live_fp[:12]}… matches submission snapshot."
        else:
            case_detail = (
                f"Stale snapshot ({(rec.snapshot_hash or '')[:12]}…): the case changed after submission. A fresh submission is required."
            )
            _record_fail(409, case_detail)
    checks.append(
        {
            "name": "Case unchanged",
            "passed": case_ok,
            "detail": case_detail,
        }
    )

    # 4. Money conservation
    snap_conserved = bool((rec.snapshot or {}).get("conservation", {}).get("conserved"))
    if candidate_case is not None:
        val = candidate_case["result"]["validation"]
        live_conserved = bool(
            val.conserved
            and int(val.victim_outflow)
            == int(val.offramp_inflow) + int(val.intermediary_balances)
        )
        cons_ok = live_conserved and snap_conserved
        cons_detail = (
            f"Conserved: victim outflow {val.victim_outflow:,} = exited {val.offramp_inflow:,} + held {val.intermediary_balances:,}."
            if cons_ok
            else "Money conservation check failed between victim outflows and remaining balances."
        )
    else:
        cons_ok = False
        cons_detail = "Cannot verify live money conservation without active case."
    if not cons_ok:
        _record_fail(409, cons_detail)
    checks.append(
        {
            "name": "Money conservation",
            "passed": cons_ok,
            "detail": cons_detail,
        }
    )

    # 5. Audit chain
    tamper_idx = audit_log.verify_integrity()
    snap_chain_ok = bool((rec.snapshot or {}).get("evidence", {}).get("audit_chain_valid"))
    audit_ok = tamper_idx is None and snap_chain_ok
    if audit_ok:
        audit_detail = f"SHA-256 hash chain intact across {len(audit_log.chain.blocks)} blocks."
    elif tamper_idx is not None:
        audit_detail = f"Audit hash chain tamper detected at block #{tamper_idx}."
    else:
        audit_detail = "Audit hash chain was not verified in submission snapshot."
    if not audit_ok:
        _record_fail(409, audit_detail)
    checks.append(
        {
            "name": "Audit chain",
            "passed": audit_ok,
            "detail": audit_detail,
        }
    )

    # 6. Merkle root
    if candidate_case is not None and rec.snapshot:
        live_items = build_evidence_items(candidate_case)
        live_tree = build_merkle_tree(rec.case_id, live_items)
        bundle_tampered = verify_bundle(live_tree, live_items)
        snap_root = (rec.snapshot.get("evidence") or {}).get("merkle_root")
        merkle_ok = bool(bundle_tampered is None and snap_root and live_tree.root_hash == snap_root)
        merkle_detail = (
            f"Merkle root {live_tree.root_hash[:12]}… verified over {len(live_items)} evidence leaves."
            if merkle_ok
            else "Merkle root mismatch against submission evidence bundle."
        )
    else:
        merkle_ok = False
        merkle_detail = "Cannot verify Merkle evidence root without loaded case and snapshot."
    if not merkle_ok:
        _record_fail(409, merkle_detail)
    checks.append(
        {
            "name": "Merkle root",
            "passed": merkle_ok,
            "detail": merkle_detail,
        }
    )

    # 7. Investigator checklist
    required_keys = (
        ("conservation_passed", "conservation"),
        ("evidence_verified", "evidence"),
        ("legal_basis_attached", "legal basis"),
    )
    missing_chk = [label for key, label in required_keys if not bool(rec.checklist.get(key))]
    chk_ok = len(missing_chk) == 0
    chk_detail = (
        "All 3 investigator custody checks attested (conservation, evidence, statutory basis)."
        if chk_ok
        else f"Incomplete investigator checklist: missing {', '.join(missing_chk)}."
    )
    if not chk_ok:
        _record_fail(409, chk_detail)
    checks.append(
        {
            "name": "Investigator checklist",
            "passed": chk_ok,
            "detail": chk_detail,
        }
    )

    return checks, first_status, first_detail


def create_freeze_request_router(
    cases_store: Dict[str, Dict[str, Any]],
    signed_store: Dict[str, Any],
    outbox_store: Dict[str, List[Dict[str, Any]]],
    store_provider: Optional[Callable[[], FreezeRequestStore]] = None,
) -> APIRouter:
    router = APIRouter(prefix="/freeze-requests", tags=["freeze-requests"])

    def _get_store() -> FreezeRequestStore:
        return store_provider() if store_provider else FreezeRequestStore()

    from kautilya.api import bank_portal

    def visible(record, user):
        if Role(user.role) != Role.INVESTIGATOR:
            return True
        case = cases_store.get(record.case_id)
        if not case:
            return False
        try:
            check_case_access(user, case)
        except HTTPException:
            return False
        return True

    bank_portal.register(router, _get_store, visible)

    def check_gmail(rec, channel):
        if channel != "smtp":
            return
        if offline_mode():
            raise HTTPException(403, "SMTP is disabled in offline mode.")
        case = cases_store.get(rec.case_id)
        if not case or not case.get("demo_mail_case") or not any(
            t["bank_name"] in DEMO_BANKS for t in rec.target_accounts
        ):
            raise HTTPException(409, "Select Bharat or Kaveri in a fresh Operation Golden Hour demo.")
        if not demo_mail_enabled() or not get_smtp_config()["configured"]:
            raise HTTPException(409, "Gmail is not configured on the server. No letter has been sent.")

    def _execute_idempotent_dispatch(
        *,
        store: FreezeRequestStore,
        rec: FreezeRequestRecord,
        case: Optional[Dict[str, Any]],
        user: AuthenticatedUser,
        channel: str,
        reference: str,
        transition_reason: str,
        note: str,
    ) -> Any:
        """Dispatch each unsigned/undelivered bank letter once and advance to DISPATCHED."""
        if rec.status == FreezeRequestStatus.DISPATCHED.value:
            return serialize_freeze_request(rec, is_viewer=False)

        snap_hash = str(rec.snapshot_hash or "")
        routes = {
            sl["bank_name"]: ("smtp" if demo_mail_enabled() and case and case.get("demo_mail_case")
                              and sl["bank_name"] in DEMO_BANKS else "local_outbox")
            for sl in rec.signed_letters
        }
        channel = "mixed" if len(set(routes.values())) > 1 else next(iter(routes.values()), channel)
        working = store.begin_dispatch(
            rec.id,
            snapshot_hash=snap_hash,
            signed_letters=rec.signed_letters,
            channel=channel,
        )
        prior_banks = (working.dispatch_status or {}).get("banks") or {}
        persisted_blobs = store.get_signed_letters_for_snapshot(
            rec.id, snap_hash, include_bytes=True
        )
        cert_dir_override = _get_cert_dir_override()
        actor_display = user.display_name or user.username

        for sl in working.signed_letters:
            bank_name = str(sl["bank_name"])
            report_number = str(sl["report_number"])
            delivery = routes[bank_name]
            bank_state = prior_banks.get(bank_name) or {}

            if (
                bank_state.get("status") == "dispatched"
                and bank_state.get("report_number") == report_number
            ):
                continue

            existing_outbox = _find_existing_outbox_entry(
                outbox_store, rec.case_id, bank_name, report_number
            )
            if (existing_outbox is not None
                and _read_attr(existing_outbox, "delivery_mode") == delivery
                and _read_attr(existing_outbox, "pdf_sha256") == sl.get("pdf_sha256")
                and (delivery != "smtp" or _read_attr(existing_outbox, "approval_id") == rec.id)):
                working = store.record_bank_dispatch(
                    rec.id,
                    snapshot_hash=snap_hash,
                    bank_name=bank_name,
                    report_number=report_number,
                    channel=delivery,
                    dispatch_id=_read_attr(existing_outbox, "dispatch_id"),
                )
                continue

            if case is None:
                continue

            if bank_name in persisted_blobs:
                _rehydrate_signed_store_entry(signed_store, rec.case_id, persisted_blobs[bank_name])

            try:
                dispatch_case = case
                if delivery == "smtp":
                    ids = set(sl["account_ids"])
                    dispatch_case = {
                        **case, "approved_accounts": list(ids),
                        "result": {**case["result"], "freeze_list": [
                            item for item in case["result"]["freeze_list"] if item.account_id in ids
                        ]},
                        "_bank_url": bank_portal.invite(store, rec.id, bank_name),
                        "_approval": {"id": rec.id, "snapshot_hash": snap_hash,
                                      "evidence": rec.snapshot["evidence"], "letter": sl},
                    }
                dispatch_out = send_freeze_dispatch(
                    case_id=rec.case_id,
                    case=dispatch_case,
                    signed_store=signed_store,
                    outbox_store=outbox_store,
                    bank_name=bank_name,
                    actor=actor_display,
                    role=Role.SUPERVISOR,
                    mode=delivery,
                    note=note,
                    cert_dir=cert_dir_override,
                )
                working = store.record_bank_dispatch(
                    rec.id,
                    snapshot_hash=snap_hash,
                    bank_name=bank_name,
                    report_number=report_number,
                    channel=delivery,
                    dispatch_id=_read_attr(dispatch_out, "dispatch_id"),
                )
            except Exception as exc:
                failed_rec = store.record_dispatch_failure(
                    rec.id,
                    snapshot_hash=snap_hash,
                    bank_name=bank_name,
                    report_number=report_number,
                    channel=delivery,
                    error=str(exc),
                    actor=user.username,
                )
                return JSONResponse(
                    status_code=500,
                    content={
                        "detail": (
                            f"Signed bank letters created, but Nodal dispatch failed for "
                            f"{bank_name}: {exc}"
                        ),
                        "retryable": True,
                        "request": serialize_freeze_request(failed_rec, is_viewer=False),
                    },
                )

        try:
            dispatched_rec = store.transition(
                rec.id,
                new_status=FreezeRequestStatus.DISPATCHED,
                actor=user.username,
                actor_name=actor_display,
                role=Role.SUPERVISOR.value,
                reason=transition_reason,
                dispatch_channel=channel,
                dispatch_reference=reference,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc

        if case is not None and hasattr(cases_store, "sync"):
            cases_store.sync(rec.case_id)
        return serialize_freeze_request(dispatched_rec, is_viewer=False)

    def _execute_signing_and_optional_dispatch(
        *,
        store: FreezeRequestStore,
        rec: FreezeRequestRecord,
        case: Dict[str, Any],
        user: AuthenticatedUser,
        reason_clean: str,
        auto_dispatch: bool,
        dispatch_reference: str,
        is_resume: bool,
    ) -> Any:
        """Idempotently generate/persist one signed PDF per bank, resuming any partial work."""
        snap_hash = str(rec.snapshot_hash or "")
        approver_display = user.display_name or user.username
        approved_ts = rec.reviewed_at or datetime.now(timezone.utc).isoformat()

        banks_grouped: Dict[str, List[Dict[str, Any]]] = {}
        for t in rec.target_accounts:
            banks_grouped.setdefault(str(t["bank_name"]), []).append(t)
        ordered_banks = sorted(banks_grouped.keys())

        req_lock = _get_request_lock(rec.id)
        if not req_lock.acquire(blocking=False):
            raise HTTPException(
                409,
                f"Signing or dispatch is already in progress for freeze request {rec.id}.",
            )

        try:
            try:
                store.begin_signing(
                    rec.id,
                    snapshot_hash=snap_hash,
                    bank_names=ordered_banks,
                    actor=user.username,
                )
            except SigningInProgressError as exc:
                raise HTTPException(409, str(exc)) from exc
            except IllegalTransitionError as exc:
                raise HTTPException(409, str(exc)) from exc

            target_ids = [str(t["account_id"]) for t in rec.target_accounts]
            mutated = _apply_case_hold_and_agents(
                case_id=rec.case_id,
                case=case,
                approved_account_ids=target_ids,
                approver_name=rec.reviewed_by_name or approver_display,
                approved_at_iso=approved_ts,
                request_id=rec.id,
            )
            if mutated and hasattr(cases_store, "sync"):
                cases_store.sync(rec.case_id)

            existing_by_bank = store.get_signed_letters_for_snapshot(
                rec.id, snap_hash, include_bytes=True
            )
            cert_dir_override = _get_cert_dir_override()
            missing_banks = [b for b in ordered_banks if b not in existing_by_bank]

            if missing_banks:
                try:
                    setup_demo_certificate(cert_dir=cert_dir_override)
                except Exception as exc:
                    failed_rec = store.record_signing_failure(
                        rec.id,
                        snapshot_hash=snap_hash,
                        bank_name=None,
                        error=str(exc),
                        actor=user.username,
                        actor_name=approver_display,
                        role=Role.SUPERVISOR.value,
                        bank_names=ordered_banks,
                    )
                    return JSONResponse(
                        status_code=500,
                        content={
                            "detail": (
                                f"Certificate setup failed during signing: {exc}. "
                                f"Request remains approved; resume via "
                                f"POST /freeze-requests/{rec.id}/resume-signing."
                            ),
                            "retryable": True,
                            "request": serialize_freeze_request(failed_rec, is_viewer=False),
                        },
                    )

            for bank_name in ordered_banks:
                if bank_name in existing_by_bank:
                    _rehydrate_signed_store_entry(
                        signed_store, rec.case_id, existing_by_bank[bank_name]
                    )
                    continue

                bank_accts = banks_grouped[bank_name]
                bank_acct_ids = {str(target["account_id"]) for target in bank_accts}
                scoped_case = {
                    **case,
                    "result": {
                        **case["result"],
                        "freeze_list": [
                            entry
                            for entry in case["result"]["freeze_list"]
                            if entry.account_id in bank_acct_ids
                        ],
                    },
                }
                try:
                    pdf_res = generate_report_pdf(
                        report_type="freeze_letter",
                        case_id=rec.case_id,
                        case=scoped_case,
                        role=Role.SUPERVISOR,
                        actor=approver_display,
                        bank_name=bank_name,
                        sign=True,
                        cert_dir=cert_dir_override,
                    )
                    meta = {
                        "bank_name": bank_name,
                        "report_number": pdf_res.report_number,
                        "filename": pdf_res.filename,
                        "pdf_sha256": pdf_res.pdf_sha256,
                        "cert_fingerprint": pdf_res.cert_fingerprint,
                        "signed_by": pdf_res.signed_by or approver_display,
                        "signed_at_ist": pdf_res.signed_at_ist or pdf_res.generated_at_ist,
                        "account_ids": [str(a["account_id"]) for a in bank_accts],
                        "total_held": int(sum(int(a["held_amount"]) for a in bank_accts)),
                        "snapshot_hash": snap_hash,
                    }
                    blob = {**meta, "pdf_bytes": pdf_res.pdf_bytes}
                    report_key = f"{rec.case_id}:{pdf_res.report_number}"
                    signed_store[report_key] = pdf_res
                    saved_meta, inserted = store.save_signed_letter(
                        rec.id,
                        snapshot_hash=snap_hash,
                        letter_meta=meta,
                        letter_blob=blob,
                        bank_names=ordered_banks,
                    )
                    if not inserted and saved_meta["report_number"] != pdf_res.report_number:
                        try:
                            del signed_store[report_key]
                        except Exception:
                            pass
                except Exception as exc:
                    failed_rec = store.record_signing_failure(
                        rec.id,
                        snapshot_hash=snap_hash,
                        bank_name=bank_name,
                        error=str(exc),
                        actor=user.username,
                        actor_name=approver_display,
                        role=Role.SUPERVISOR.value,
                        bank_names=ordered_banks,
                    )
                    signed_count = len((failed_rec.signing_progress or {}).get("signed_banks", []))
                    return JSONResponse(
                        status_code=500,
                        content={
                            "detail": (
                                f"Letter signing failed for {bank_name}: {exc}. "
                                f"Saved {signed_count}/{len(ordered_banks)} signed bank letter(s). "
                                f"Resume via POST /freeze-requests/{rec.id}/resume-signing."
                            ),
                            "retryable": True,
                            "request": serialize_freeze_request(failed_rec, is_viewer=False),
                        },
                    )

            final_by_bank = store.get_signed_letters_for_snapshot(
                rec.id, snap_hash, include_bytes=False
            )
            signed_meta_list = [
                {k: v for k, v in final_by_bank[b].items() if k != "created_at"}
                for b in ordered_banks
                if b in final_by_bank
            ]
            transition_note = (
                f"Resumed signing; completed {len(signed_meta_list)} PKCS#7-signed bank freeze letter(s)"
                if is_resume
                else f"Generated and PKCS#7-signed {len(signed_meta_list)} bank freeze letter(s)"
            )
            signed_rec = store.transition(
                rec.id,
                new_status=FreezeRequestStatus.LETTERS_SIGNED,
                actor=user.username,
                actor_name=approver_display,
                role=Role.SUPERVISOR.value,
                reason=transition_note,
                signed_letters=signed_meta_list,
            )

            if auto_dispatch:
                ref_clean = (dispatch_reference or f"AUTO-{signed_rec.id}").strip()
                return _execute_idempotent_dispatch(
                    store=store,
                    rec=signed_rec,
                    case=case,
                    user=user,
                    channel="local_outbox",
                    reference=ref_clean,
                    transition_reason=f"{reason_clean} (Auto-dispatched upon approval)",
                    note=reason_clean,
                )

            return serialize_freeze_request(signed_rec, is_viewer=False)
        finally:
            try:
                store.release_signing_lease(rec.id)
            except Exception:
                pass
            req_lock.release()

    @router.post("")
    def create_freeze_request_draft(
        req: CreateFreezeRequestInput,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> Dict[str, Any]:
        role = _enforce_not_viewer(user)
        if req.case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        case = cases_store[req.case_id]
        check_case_access(user, case)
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
        if existing and not visible(existing, user):
            raise HTTPException(403, "Case access required")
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
        if existing and not visible(existing, user):
            raise HTTPException(403, "Case access required")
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
            and (
                chk_in.conservation_passed
                if chk_in
                else existing.checklist.get("conservation_passed", True)
            ),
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
            "items": [serialize_freeze_request(r, is_viewer=is_viewer) for r in records if visible(r, user)],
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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
    ) -> Any:
        store = _get_store()
        rec = store.get(request_id)
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        check_gmail(rec, req.dispatch_channel if req else None)

        # Retrying after a recorded signing failure resumes cleanly without re-approving.
        if rec.status == FreezeRequestStatus.SIGNING_FAILED.value:
            _enforce_separation_of_duties(rec.created_by, user)
            case = _ensure_case_loaded_for_resume(rec, cases_store, verify_fingerprint=True)
            reason_clean = (
                (req.reason.strip() if req and req.reason else "")
                or rec.review_reason
                or "Approved after 7-check forensic verification"
            )
            return _execute_signing_and_optional_dispatch(
                store=store,
                rec=rec,
                case=case,
                user=user,
                reason_clean=reason_clean,
                auto_dispatch=bool(req and req.auto_dispatch) or (demo_mail_enabled() and bool(case.get("demo_mail_case"))),
                dispatch_reference=req.dispatch_reference if req else "",
                is_resume=True,
            )

        if rec.status not in (
            FreezeRequestStatus.SUBMITTED.value,
            FreezeRequestStatus.UNDER_REVIEW.value,
        ):
            _enforce_separation_of_duties(rec.created_by, user)
            if rec.status == FreezeRequestStatus.APPROVED.value:
                raise HTTPException(
                    409,
                    f"Request is already approved; signing is in progress or can be resumed via POST /freeze-requests/{request_id}/resume-signing.",
                )
            raise HTTPException(
                409,
                "Request must be SUBMITTED or UNDER_REVIEW before approval",
            )

        rehydrated_needed = rec.case_id not in cases_store
        candidate_case: Optional[Dict[str, Any]]
        if not rehydrated_needed:
            candidate_case = cases_store[rec.case_id]
        elif rec.snapshot:
            candidate_case = _try_reconstruct_case_from_snapshot(
                rec.case_id, rec.snapshot, cases_store
            )
        else:
            candidate_case = None

        checks, failure_status, failure_detail = _evaluate_approval_verification(
            rec, candidate_case, user
        )
        if not all(c["passed"] for c in checks):
            return JSONResponse(
                status_code=failure_status,
                content={"detail": failure_detail, "verification": checks},
            )

        assert candidate_case is not None
        if rehydrated_needed:
            cases_store[rec.case_id] = candidate_case
        case = cases_store[rec.case_id]

        reason_clean = (
            req.reason.strip() if req and req.reason else ""
        ) or "Approved after 7-check forensic verification"
        approver_display = user.display_name or user.username
        approved_ts = datetime.now(timezone.utc).isoformat()

        # Atomically promote SUBMITTED -> UNDER_REVIEW if needed, then -> APPROVED (once only).
        try:
            if rec.status == FreezeRequestStatus.SUBMITTED.value:
                store.transition(
                    request_id,
                    new_status=FreezeRequestStatus.UNDER_REVIEW,
                    actor=user.username,
                    actor_name=approver_display,
                    role=Role.SUPERVISOR.value,
                    reason="Review started & verified via automated gate",
                    now_iso=approved_ts,
                )
            approved_rec = store.transition(
                request_id,
                new_status=FreezeRequestStatus.APPROVED,
                actor=user.username,
                actor_name=approver_display,
                role=Role.SUPERVISOR.value,
                reason=reason_clean,
                verification=checks,
                now_iso=approved_ts,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc

        return _execute_signing_and_optional_dispatch(
            store=store,
            rec=approved_rec,
            case=case,
            user=user,
            reason_clean=reason_clean,
            auto_dispatch=bool(req and req.auto_dispatch) or (demo_mail_enabled() and bool(case.get("demo_mail_case"))),
            dispatch_reference=req.dispatch_reference if req else "",
            is_resume=False,
        )

    @router.post("/{request_id}/resume-signing")
    def resume_freeze_request_signing(
        request_id: str,
        req: Optional[ReviewDecisionInput] = None,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Any:
        """Resume unfinished per-bank signing (or crash-interrupted APPROVED state) idempotently."""
        store = _get_store()
        rec = store.get(request_id)
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        check_gmail(rec, req.dispatch_channel if req else None)
        _enforce_separation_of_duties(rec.created_by, user)

        if rec.status == FreezeRequestStatus.DISPATCHED.value:
            return serialize_freeze_request(rec, is_viewer=False)

        if rec.status == FreezeRequestStatus.LETTERS_SIGNED.value:
            if req and req.auto_dispatch:
                req_lock = _get_request_lock(rec.id)
                if not req_lock.acquire(blocking=False):
                    raise HTTPException(
                        409,
                        f"Dispatch is already in progress for freeze request {rec.id}.",
                    )
                try:
                    case = _ensure_case_loaded_for_resume(
                        rec, cases_store, verify_fingerprint=False
                    )
                    reason_clean = (
                        req.reason.strip() if req.reason else ""
                    ) or rec.review_reason or "Dispatched via local_outbox"
                    ref_clean = (req.dispatch_reference or f"AUTO-{rec.id}").strip()
                    return _execute_idempotent_dispatch(
                        store=store,
                        rec=rec,
                        case=case,
                        user=user,
                        channel="local_outbox",
                        reference=ref_clean,
                        transition_reason=f"{reason_clean} (Auto-dispatched upon resume)",
                        note=reason_clean,
                    )
                finally:
                    req_lock.release()
            return serialize_freeze_request(rec, is_viewer=False)

        if rec.status not in RESUMABLE_SIGNING_STATUSES:
            raise HTTPException(
                409,
                "Only APPROVED or SIGNING_FAILED requests can resume letter signing.",
            )

        case = _ensure_case_loaded_for_resume(rec, cases_store, verify_fingerprint=True)
        reason_clean = (
            (req.reason.strip() if req and req.reason else "")
            or rec.review_reason
            or "Approved after 7-check forensic verification"
        )
        return _execute_signing_and_optional_dispatch(
            store=store,
            rec=rec,
            case=case,
            user=user,
            reason_clean=reason_clean,
            auto_dispatch=bool(req and req.auto_dispatch),
            dispatch_reference=req.dispatch_reference if req else "",
            is_resume=True,
        )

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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
    ) -> Any:
        store = _get_store()
        rec = store.get(request_id)
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        check_gmail(rec, req.channel if req else None)
        _enforce_separation_of_duties(rec.created_by, user)

        channel = "local_outbox"
        reference = req.reference.strip() if req and req.reference else ""
        reason_clean = (
            req.reason.strip() if req and req.reason else ""
        ) or f"Letters dispatched via {channel}"

        if rec.status == FreezeRequestStatus.DISPATCHED.value:
            return serialize_freeze_request(rec, is_viewer=False)
        if rec.status != FreezeRequestStatus.LETTERS_SIGNED.value:
            raise HTTPException(409, "Signed letters are required before local dispatch")

        req_lock = _get_request_lock(rec.id)
        if not req_lock.acquire(blocking=False):
            raise HTTPException(
                409,
                f"Dispatch is already in progress for freeze request {rec.id}.",
            )
        try:
            case: Optional[Dict[str, Any]] = None
            if rec.case_id in cases_store:
                case = cases_store[rec.case_id]
            elif rec.snapshot and rec.snapshot_hash:
                if compute_canonical_sha256(rec.snapshot) == rec.snapshot_hash:
                    reconstructed = _try_reconstruct_case_from_snapshot(
                        rec.case_id, rec.snapshot, cases_store
                    )
                    if reconstructed is not None:
                        _apply_case_hold_and_agents(
                            case_id=rec.case_id,
                            case=reconstructed,
                            approved_account_ids=[
                                str(t["account_id"]) for t in rec.target_accounts
                            ],
                            approver_name=rec.reviewed_by_name
                            or user.display_name
                            or user.username,
                            approved_at_iso=rec.reviewed_at
                            or datetime.now(timezone.utc).isoformat(),
                            request_id=rec.id,
                        )
                        cases_store[rec.case_id] = reconstructed
                        case = cases_store[rec.case_id]

            return _execute_idempotent_dispatch(
                store=store,
                rec=rec,
                case=case,
                user=user,
                channel=channel,
                reference=reference,
                transition_reason=reason_clean,
                note=reason_clean,
            )
        finally:
            req_lock.release()

    @router.post("/{request_id}/confirm-hold")
    def record_bank_confirmation(
        request_id: str,
        req: BankConfirmationInput,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        """Record an officer-verified external bank acknowledgment, never infer one."""
        from kautilya.ingestion.evidence import archive_sources

        store = _get_store()
        rec = store.get(request_id)
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
        if rec is None:
            raise HTTPException(404, "Freeze request not found")
        _enforce_separation_of_duties(rec.created_by, user)
        if rec.status != FreezeRequestStatus.DISPATCHED.value:
            raise HTTPException(
                409, "A signed request must be queued before recording bank confirmation"
            )
        if rec.case_id not in cases_store:
            raise HTTPException(409, "Load the case before recording confirmation")

        ref_clean = req.reference.strip()
        if len(ref_clean) < 3 or len(ref_clean) > 240:
            raise HTTPException(
                422, "Bank reference must be between 3 and 240 non-whitespace characters"
            )

        targets = {str(t["account_id"]): int(t["held_amount"]) for t in rec.target_accounts}
        if (
            set(req.amounts) != set(targets)
            or any(
                isinstance(v, bool) or v < 0 or v > targets[k]
                for k, v in req.amounts.items()
            )
        ):
            raise HTTPException(
                422,
                "Confirm every requested account with an integer amount between zero and its requested amount",
            )
        if (
            not any(v > 0 for v in req.amounts.values())
            or req.confirmed_on > datetime.now(timezone.utc).date()
        ):
            raise HTTPException(
                422, "Confirmation requires a positive held amount and a non-future date"
            )

        bank_portal.check_amounts(store, request_id, req.amounts)
        raw_b64 = req.evidence_pdf_base64.strip()
        if raw_b64.startswith("data:"):
            raw_b64 = raw_b64.split(",", 1)[1]
        try:
            evidence = base64.b64decode(raw_b64, validate=True)
        except ValueError as exc:
            raise HTTPException(422, "Invalid base64 acknowledgment") from exc
        if len(evidence) == 0 or len(evidence) > 5_000_000 or not evidence.startswith(b"%PDF-"):
            raise HTTPException(
                422, "Attach the bank acknowledgment as a valid PDF under 5 MB"
            )
        try:
            reader = PdfFileReader(io.BytesIO(evidence), strict=False)
            _ = len(reader.root["/Pages"]["/Kids"])
        except Exception as exc:
            raise HTTPException(
                422, "Attach a valid, readable PDF bank acknowledgment under 5 MB"
            ) from exc

        digest = hashlib.sha256(evidence).hexdigest()
        confirmed_amounts = {str(k): int(v) for k, v in req.amounts.items()}
        approver_display = user.display_name or user.username
        try:
            updated = store.transition(
                request_id,
                new_status=FreezeRequestStatus.HOLD_ACTIVE,
                actor=user.username,
                actor_name=approver_display,
                role=Role.SUPERVISOR.value,
                reason=f"Officer-recorded bank acknowledgment {ref_clean}; PDF SHA256 {digest}; amounts {confirmed_amounts}",
                bank_confirmation_reference=ref_clean,
                bank_confirmation_date=req.confirmed_on.isoformat(),
                bank_confirmation_sha256=digest,
                bank_confirmed_amounts=confirmed_amounts,
            )
        except IllegalTransitionError as exc:
            raise HTTPException(409, str(exc)) from exc

        archive_sources(rec.case_id, {f"bank-ack-{request_id}.pdf": evidence})
        case = cases_store[rec.case_id]
        for aid, amount in confirmed_amounts.items():
            if amount > 0:
                case.setdefault("holds", {})[aid] = {
                    "start_date": req.confirmed_on,
                    "extension_days": 0,
                    "covered_by_legal_direction": False,
                    "legal_direction_ref": None,
                    "status": "confirmed",
                    "confirmed_amount": amount,
                    "bank_confirmation_reference": ref_clean,
                    "evidence_sha256": digest,
                    "recorded_by": user.username,
                }
        _close_case_after_bank_confirmation(
            case_id=rec.case_id,
            case=case,
            actor=user.username,
            actor_name=approver_display,
            confirmed_ref=ref_clean,
            pdf_sha256=digest,
        )
        if hasattr(cases_store, "sync"):
            cases_store.sync(rec.case_id)
        return serialize_freeze_request(updated, is_viewer=False)

    @router.post("/{request_id}/extend-hold")
    def extend_freeze_request_hold(
        request_id: str,
        req: HoldLifecycleInput,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> Dict[str, Any]:
        store = _get_store()
        rec = store.get(request_id)
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
            if hasattr(cases_store, "sync"):
                cases_store.sync(rec.case_id)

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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
        if rec and not visible(rec, user):
            raise HTTPException(403, "Case access required")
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
