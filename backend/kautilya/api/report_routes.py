from __future__ import annotations

import base64
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from kautilya.api.roles import Role, get_current_user, require_csrf, require_supervisor
from kautilya.auth.service import AuthenticatedUser
from kautilya.api.schemas import (
    ReportMetadataResponse,
    ReportSignRequest,
    ReportVerifyResponse,
)
from kautilya.reports.formatting import format_ist_timestamp, make_qr_svg
from kautilya.reports.service import (
    _build_crypto_str_payload,
    _build_evidence_dossier_payload,
    _build_freeze_letter_payload,
    _build_refund_attribution_payload,
    _latest_audit_hash,
    async_verify_generated_pdf,
    generate_report_pdf,
)


def create_report_router(
    cases_store: Dict[str, Dict[str, Any]],
    signed_store: Dict[str, Any],
) -> APIRouter:
    router = APIRouter()

    @router.get("/cases/{case_id}/reports/qr", response_model=ReportMetadataResponse)
    def get_report_qr_preview(
        case_id: str,
        report_type: str = Query(...),
        bank_name: Optional[str] = Query(default=None),
        method: str = Query(default="traced"),
        victim_id: Optional[str] = Query(default=None),
        account_id: Optional[str] = Query(default=None),
        actor: str = Query(default=""),
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> ReportMetadataResponse:
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        role = Role(user.role)
        case = cases_store[case_id]
        actor_name = actor.strip() or user.display_name or role.value
        gen_utc = datetime.now(timezone.utc).isoformat()
        gen_ist = format_ist_timestamp(gen_utc)
        try:
            if report_type == "freeze_letter":
                payload, content_hash, _, filename = _build_freeze_letter_payload(
                    case_id, case, role, bank_name, actor_name, gen_utc, gen_ist, True, None, None, None
                )
            elif report_type == "refund_attribution":
                payload, content_hash, _, filename = _build_refund_attribution_payload(
                    case_id, case, role, method, victim_id, actor_name, gen_utc, gen_ist, True, None, None, None
                )
            elif report_type == "crypto_str":
                payload, content_hash, _, filename = _build_crypto_str_payload(
                    case_id, case, role, account_id, actor_name, gen_utc, gen_ist, True, None, None, None
                )
            elif report_type == "evidence_dossier":
                payload, content_hash, _, filename = _build_evidence_dossier_payload(
                    case_id, case, role, actor_name, gen_utc, gen_ist, True, None, None, None
                )
            else:
                raise HTTPException(400, f"Unsupported report type: {report_type}")
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        existing_signed = signed_store.get(f"{case_id}:{payload.report_number}")
        return ReportMetadataResponse(
            report_number=payload.report_number,
            report_type=report_type,
            case_id=case_id,
            filename=existing_signed.filename if existing_signed else filename,
            generated_at_utc=gen_utc,
            generated_at_ist=gen_ist,
            prepared_by=actor_name,
            role=role.value,
            masked=role == Role.VIEWER,
            signed=bool(existing_signed),
            signed_by=existing_signed.signed_by if existing_signed else None,
            signed_at_ist=existing_signed.signed_at_ist if existing_signed else None,
            cert_fingerprint=existing_signed.cert_fingerprint if existing_signed else None,
            evidence_hash=_latest_audit_hash(),
            content_hash=content_hash,
            pdf_sha256=existing_signed.pdf_sha256 if existing_signed else content_hash,
            qr_payload=payload.qr_payload,
            qr_svg=make_qr_svg(payload.qr_payload),
        )

    @router.get("/cases/{case_id}/reports/pdf")
    def download_draft_report_pdf(
        case_id: str,
        report_type: str = Query(...),
        bank_name: Optional[str] = Query(default=None),
        method: str = Query(default="traced"),
        victim_id: Optional[str] = Query(default=None),
        account_id: Optional[str] = Query(default=None),
        actor: str = Query(default=""),
        download: bool = Query(default=True),
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Response:
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        role = Role(user.role)
        actor_name = actor.strip() or user.display_name
        try:
            res = generate_report_pdf(
                report_type=report_type,
                case_id=case_id,
                case=cases_store[case_id],
                role=role,
                actor=actor_name,
                bank_name=bank_name,
                method=method,
                victim_id=victim_id,
                account_id=account_id,
                sign=False,
            )
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        disp = "attachment" if download else "inline"
        return Response(
            content=res.pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'{disp}; filename="{res.filename}"',
                "X-Report-Number": res.report_number,
                "X-Pdf-Sha256": res.pdf_sha256,
                "X-Evidence-Hash": res.evidence_hash,
                "X-Report-Signed": "false",
            },
        )

    @router.post("/cases/{case_id}/reports/sign", response_model=ReportMetadataResponse)
    def approve_and_sign_report(
        case_id: str,
        req: ReportSignRequest,
        user: AuthenticatedUser = Depends(require_supervisor),
    ) -> ReportMetadataResponse:
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        role = Role(user.role)
        actor_name = req.actor.strip() or user.display_name
        try:
            res = generate_report_pdf(
                report_type=req.report_type,
                case_id=case_id,
                case=cases_store[case_id],
                role=role,
                actor=actor_name,
                bank_name=req.bank_name,
                method=req.method,
                victim_id=req.victim_id,
                account_id=req.account_id,
                sign=True,
            )
        except FileNotFoundError as exc:
            raise HTTPException(503, str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        signed_store[f"{case_id}:{res.report_number}"] = res
        return ReportMetadataResponse(**res.metadata)

    @router.get("/cases/{case_id}/reports/signed/{report_number}")
    def download_signed_report_pdf(
        case_id: str,
        report_number: str,
        download: bool = Query(default=True),
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> Response:
        role = Role(user.role)
        if role == Role.VIEWER:
            raise HTTPException(
                403,
                "Viewer role may only access masked draft reports; unmasked signed PDFs are restricted.",
            )
        if case_id not in cases_store:
            raise HTTPException(404, "Case not found")
        res = signed_store.get(f"{case_id}:{report_number}")
        if res is None:
            raise HTTPException(404, "Signed report not found")
        disp = "attachment" if download else "inline"
        return Response(
            content=res.pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'{disp}; filename="{res.filename}"',
                "X-Report-Number": res.report_number,
                "X-Pdf-Sha256": res.pdf_sha256,
                "X-Evidence-Hash": res.evidence_hash,
                "X-Report-Signed": "true",
                "X-Cert-Fingerprint": res.cert_fingerprint or "",
            },
        )

    @router.post("/reports/verify", response_model=ReportVerifyResponse)
    async def verify_pdf_signature_endpoint(
        request: Request,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> ReportVerifyResponse:
        raw_body = await request.body()
        if not raw_body:
            raise HTTPException(400, "Empty request body")
        content_type = request.headers.get("content-type", "")
        if "application/json" in content_type:
            data = await request.json()
            b64 = data.get("pdf_base64")
            if not b64:
                raise HTTPException(400, "Missing pdf_base64 field")
            pdf_bytes = base64.b64decode(b64)
        else:
            pdf_bytes = raw_body
        ver = await async_verify_generated_pdf(pdf_bytes)
        return ReportVerifyResponse(**ver.__dict__)

    return router
