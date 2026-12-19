"""FastAPI router for supervisor-gated bank freeze letter dispatch (.eml + SMTP / offline outbox)."""

from __future__ import annotations

import hashlib
import os
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Response

from kautilya.config import offline_mode
from kautilya.api.roles import Role, get_current_user, require_csrf, require_supervisor
from kautilya.api.schemas import (
    DispatchEmlRequest,
    DispatchOutboxListResponse,
    DispatchOutboxRecord,
    DispatchSendRequest,
    DispatchTargetBank,
)
from kautilya.audit.log import audit_log
from kautilya.auth.service import AuthenticatedUser
from kautilya.reports.dispatch import (
    get_smtp_config,
    demo_mail_enabled,
    list_bank_targets,
    prepare_freeze_dispatch_packet,
    send_freeze_dispatch,
    serialize_dispatch_record,
)
from kautilya.reports.service import _latest_audit_hash


def create_dispatch_router(
    cases_store: Dict[str, Dict[str, Any]],
    signed_store: Dict[str, Any],
    outbox_store: Dict[str, List[Dict[str, Any]]],
) -> APIRouter:
    router = APIRouter()

    @router.get(
        "/cases/{case_id}/dispatch/outbox",
        response_model=DispatchOutboxListResponse,
    )
    def get_dispatch_outbox(
        case_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> DispatchOutboxListResponse:
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        role = Role(user.role)
        is_viewer = role == Role.VIEWER
        smtp_cfg = get_smtp_config()
        targets_raw = list_bank_targets(
            case_id=case_id,
            case=cases_store[case_id],
            signed_store=signed_store,
            is_viewer=is_viewer,
        )
        records_raw = outbox_store.get(case_id, [])
        return DispatchOutboxListResponse(
            case_id=case_id,
            demo_gmail=demo_mail_enabled(),
            gmail_eligible=not offline_mode() and bool(cases_store[case_id].get("demo_mail_case")) and os.getenv("KAUTILYA_DEMO_GMAIL") != "0",
            smtp_configured=smtp_cfg["configured"] and (not demo_mail_enabled() or bool(cases_store[case_id].get("demo_mail_case"))),
            smtp_host=None if is_viewer else (smtp_cfg["host"] or None),
            smtp_port=smtp_cfg["port"] if (smtp_cfg["configured"] and not is_viewer) else None,
            from_address=smtp_cfg["from_address"],
            masked=is_viewer,
            targets=[DispatchTargetBank(**t) for t in targets_raw],
            dispatches=[
                DispatchOutboxRecord(**serialize_dispatch_record(r, is_viewer=is_viewer))
                for r in records_raw
            ],
        )

    @router.post("/cases/{case_id}/dispatch/eml")
    def export_freeze_dispatch_eml(
        case_id: str,
        req: DispatchEmlRequest,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> Response:
        role = Role(user.role)
        if role == Role.VIEWER:
            raise HTTPException(
                403,
                "Viewer role may not export bank dispatch email packets.",
            )
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        actor_name = user.display_name or user.username
        try:
            packet = prepare_freeze_dispatch_packet(
                case_id=case_id,
                case=cases_store[case_id],
                signed_store=signed_store,
                bank_name=req.bank_name,
                role=role,
                actor=actor_name,
                recipient_override=req.recipient_email,
                note=req.note,
                require_signed=False,
                require_bank_approval=False,
            )
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc

        eml_sha256 = hashlib.sha256(packet.eml_bytes).hexdigest()
        audit_log.log_action(
            action="freeze_dispatch_eml_exported",
            actor=actor_name,
            case_id=case_id,
            account_id=packet.candidate_accounts[0] if packet.candidate_accounts else None,
            model_version="v1.0.0",
            details={
                "bank_name": packet.bank_name,
                "recipient_email": packet.recipient_email,
                "report_number": packet.report_number,
                "pdf_sha256": packet.pdf_sha256,
                "eml_sha256": eml_sha256,
                "pdf_signed": packet.pdf_signed,
            },
            timestamp=datetime.now(timezone.utc).isoformat(),
        )
        latest_hash = _latest_audit_hash()

        return Response(
            content=packet.eml_bytes,
            media_type="message/rfc822",
            headers={
                "Content-Disposition": f'attachment; filename="{packet.filename}"',
                "X-Report-Number": packet.report_number,
                "X-Pdf-Sha256": packet.pdf_sha256,
                "X-Eml-Sha256": eml_sha256,
                "X-Evidence-Hash": latest_hash,
                "X-Report-Signed": "true" if packet.pdf_signed else "false",
            },
        )

    @router.post(
        "/cases/{case_id}/dispatch/send",
        response_model=DispatchOutboxRecord,
    )
    def send_freeze_dispatch_endpoint(
        case_id: str,
        req: DispatchSendRequest,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> DispatchOutboxRecord:
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        role = Role(user.role)
        actor_name = user.display_name or user.username
        try:
            rec = send_freeze_dispatch(
                case_id=case_id,
                case=cases_store[case_id],
                signed_store=signed_store,
                outbox_store=outbox_store,
                bank_name=req.bank_name,
                actor=actor_name,
                role=role,
                mode=req.mode,
                recipient_override=req.recipient_email,
                note=req.note,
            )
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(503, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except OSError as exc:
            raise HTTPException(502, f"SMTP relay transport error: {exc}") from exc

        return DispatchOutboxRecord(**serialize_dispatch_record(rec, is_viewer=False))

    @router.get("/cases/{case_id}/dispatch/{dispatch_id}/eml")
    def download_dispatched_eml(
        case_id: str,
        dispatch_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Response:
        role = Role(user.role)
        if role == Role.VIEWER:
            raise HTTPException(
                403,
                "Viewer role may not download dispatched bank email packets.",
            )
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        for rec in outbox_store.get(case_id, []):
            if rec["dispatch_id"] == dispatch_id:
                return Response(
                    content=rec["_eml_bytes"],
                    media_type="message/rfc822",
                    headers={
                        "Content-Disposition": f'attachment; filename="{rec["eml_filename"]}"',
                        "X-Dispatch-Id": rec["dispatch_id"],
                        "X-Pdf-Sha256": rec["pdf_sha256"],
                        "X-Eml-Sha256": rec["eml_sha256"],
                    },
                )
        raise HTTPException(404, "Dispatch record not found")

    return router
