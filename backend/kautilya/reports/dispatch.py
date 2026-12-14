"""Supervisor-gated bank freeze dispatch builder (.eml + configurable SMTP / offline outbox)."""

from __future__ import annotations

import hashlib
import io
import os
import re
import smtplib
from dotenv import dotenv_values
import ssl
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import format_datetime, make_msgid
from pathlib import Path
from typing import Any, Dict, List, Optional

from kautilya.api.roles import Role, mask_account
from kautilya.audit.log import audit_log
from kautilya.reports.bank_email import render_bank_email, response_button
from kautilya.reports.formatting import format_inr, format_ist_timestamp, resolve_entity
from kautilya.reports.service import (
    GeneratedReportResult,
    _latest_audit_hash,
    _make_report_number,
    generate_report_pdf,
)

# Synthetic bank nodal officer registry matching backend/kautilya/reports/entity_directory.json.
# All domains use `.example` (RFC 2606 / RFC 6761) so demo messages can never hit real domains.
NODAL_DIRECTORY: Dict[str, Dict[str, str]] = {
    "Deccan Union Bank": {
        "email": "nodal.cyber@deccanunion.example",
        "desk": "Deccan Union Bank — Cyber Nodal Compliance Cell (Mumbai)",
    },
    "Kaveri Co-operative Bank": {
        "email": "nodal.cyber@kavericob.example",
        "desk": "Kaveri Co-operative Bank — Nodal Fraud & Freeze Desk (Bengaluru)",
    },
    "Bharat Nagarik Bank": {
        "email": "nodal.cyber@bharatnagarik.example",
        "desk": "Bharat Nagarik Bank — LEA Nodal Desk (Hyderabad)",
    },
    "Pragati Small Finance Bank": {
        "email": "nodal.cyber@pragatisefb.example",
        "desk": "Pragati Small Finance Bank — AML & Nodal Response Unit (Pune)",
    },
}


DEMO_BANKS = {
    "Bharat Nagarik Bank": "bharatnagarikbank96@gmail.com",
    "Kaveri Co-operative Bank": "kavericoperativebank@gmail.com",
}


_mail_env = Path(__file__).resolve().parents[3] / ".env"


def _gmail_settings():
    # Read only mail settings. Explicit launcher settings take precedence.
    if "KAUTILYA_DEMO_GMAIL" in os.environ:
        return os.environ
    return dotenv_values(_mail_env, encoding="utf-8-sig", interpolate=False)


def demo_mail_enabled():
    return _gmail_settings().get("KAUTILYA_DEMO_GMAIL") == "1"


def mask_email(email: str) -> str:
    """Mask local part of an email address for low-privilege Viewer sessions."""
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        return f"{'*' * len(local)}@{domain}"
    return f"{local[:2]}{'*' * max(2, len(local) - 2)}@{domain}"


def resolve_nodal_officer(bank_name: str, is_viewer: bool = False) -> Dict[str, str]:
    """Resolve synthetic Nodal Officer desk & RFC 2606 email for an institution."""
    entry = NODAL_DIRECTORY.get(bank_name)
    if demo_mail_enabled() and bank_name in DEMO_BANKS:
        entry = {**entry, "email": DEMO_BANKS[bank_name]}
    if entry is None:
        slug = re.sub(r"[^a-z0-9]+", "", bank_name.lower()) or "institution"
        entry = {
            "email": f"nodal.cyber@{slug}.example",
            "desk": f"{bank_name} — Cyber Nodal Compliance Desk",
        }
    return {
        "bank_name": bank_name,
        "email": mask_email(entry["email"]) if is_viewer else entry["email"],
        "desk": entry["desk"],
    }


def get_smtp_config() -> Dict[str, Any]:
    """Read optional agency/local SMTP relay settings from environment variables."""
    host = os.getenv("KAUTILYA_SMTP_HOST", "").strip()
    port_raw = os.getenv("KAUTILYA_SMTP_PORT", "587").strip() or "587"
    try:
        port = int(port_raw)
    except ValueError:
        port = 587
    user = os.getenv("KAUTILYA_SMTP_USER", "").strip()
    password = os.getenv("KAUTILYA_SMTP_PASS", "")
    settings = _gmail_settings()
    if settings.get("KAUTILYA_DEMO_GMAIL") == "1":
        user = (settings.get("KAUTILYA_SMTP_USER") or "").strip()
        password = settings.get("KAUTILYA_SMTP_PASS") or ""
        password = "".join(password.split())
        ready = bool(re.fullmatch(r"[a-zA-Z0-9.]+@gmail[.]com", user)) and len(password) == 16
        return dict(configured=ready, host="smtp.gmail.com", port=587, user=user,
                    password=password, use_tls=True, from_address=user or "demo@kautilya.example")
    use_tls = os.getenv("KAUTILYA_SMTP_USE_TLS", "true").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )
    from_addr = (
        os.getenv("KAUTILYA_SMTP_FROM", "").strip()
        or "cybercell-dispatch@kautilya.local.example"
    )
    return {
        "configured": bool(host),
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "use_tls": use_tls,
        "from_address": from_addr,
    }


def list_bank_targets(
    case_id: str,
    case: Dict[str, Any],
    signed_store: Dict[str, Any],
    is_viewer: bool = False,
) -> List[Dict[str, Any]]:
    """Aggregate freeze targets per bank alongside approval & signature readiness."""
    res = case["result"]
    freeze_items = res.get("freeze_list", [])
    approved_set = set(case.get("approved_accounts", []))
    grouped: Dict[str, Dict[str, Any]] = {}

    for item in freeze_items:
        ent = resolve_entity(item.account_id, is_viewer)
        bname = ent["bank_name"]
        bucket = grouped.setdefault(
            bname,
            {
                "bank_name": bname,
                "account_ids": [],
                "account_count": 0,
                "approved_count": 0,
                "total_held": 0,
            },
        )
        bucket["account_ids"].append(
            mask_account(item.account_id) if is_viewer else item.account_id
        )
        bucket["account_count"] += 1
        if item.account_id in approved_set:
            bucket["approved_count"] += 1
        bucket["total_held"] += int(item.balance)

    targets: List[Dict[str, Any]] = []
    for bname, bucket in sorted(
        grouped.items(), key=lambda kv: kv[1]["total_held"], reverse=True
    ):
        nodal = resolve_nodal_officer(bname, is_viewer=is_viewer)
        report_num = _make_report_number("freeze_letter", case_id, bname)
        signed_res = signed_store.get(f"{case_id}:{report_num}")
        targets.append(
            {
                "bank_name": bname,
                "nodal_email": nodal["email"],
                "nodal_desk": nodal["desk"],
                "account_count": bucket["account_count"],
                "approved_count": bucket["approved_count"],
                "total_held": bucket["total_held"],
                "account_ids": bucket["account_ids"],
                "signed_report_number": signed_res.report_number if signed_res else None,
                "signed_pdf_sha256": signed_res.pdf_sha256 if signed_res else None,
                "ready_to_dispatch": bucket["approved_count"] > 0,
            }
        )
    return targets


@dataclass
class PreparedDispatchPacket:
    bank_name: str
    recipient_email: str
    nodal_desk: str
    from_address: str
    subject: str
    message_id: str
    eml_bytes: bytes
    filename: str
    report_number: str
    pdf_filename: str
    pdf_sha256: str
    pdf_signed: bool
    cert_fingerprint: Optional[str]
    total_held: int
    approved_accounts: List[str]
    candidate_accounts: List[str]
    evidence_hash: str


def _resolve_bank_selection(
    case: Dict[str, Any],
    bank_name: str,
) -> tuple[List[Any], List[str], int]:
    res = case["result"]
    approved_set = set(case.get("approved_accounts", []))
    selected: List[Any] = []
    approved_for_bank: List[str] = []
    total_held = 0
    for item in res.get("freeze_list", []):
        ent = resolve_entity(item.account_id, is_viewer=False)
        if ent["bank_name"] == bank_name:
            selected.append((item, ent))
            total_held += int(item.balance)
            if item.account_id in approved_set:
                approved_for_bank.append(item.account_id)
    if not selected:
        raise KeyError(f"No freeze candidates found for bank '{bank_name}'")
    return selected, approved_for_bank, total_held


def _get_or_create_freeze_pdf(
    case_id: str,
    case: Dict[str, Any],
    signed_store: Dict[str, Any],
    bank_name: str,
    role: Role,
    actor: str,
    require_signed: bool,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> GeneratedReportResult:
    report_number = _make_report_number("freeze_letter", case_id, bank_name)
    key = f"{case_id}:{report_number}"
    existing = signed_store.get(key)
    if existing is not None:
        return existing

    if require_signed:
        if role != Role.SUPERVISOR:
            raise PermissionError("Only a supervisor may sign and dispatch freeze orders")
        res = generate_report_pdf(
            report_type="freeze_letter",
            case_id=case_id,
            case=case,
            role=role,
            actor=actor,
            bank_name=bank_name,
            sign=True,
            cert_dir=cert_dir,
            passphrase=passphrase,
        )
        signed_store[key] = res
        return res

    # If supervisor exports .eml directly, also sign & cache so the packet carries a PKCS#7 signature.
    if role == Role.SUPERVISOR:
        res = generate_report_pdf(
            report_type="freeze_letter",
            case_id=case_id,
            case=case,
            role=role,
            actor=actor,
            bank_name=bank_name,
            sign=True,
            cert_dir=cert_dir,
            passphrase=passphrase,
        )
        signed_store[key] = res
        return res

    return generate_report_pdf(
        report_type="freeze_letter",
        case_id=case_id,
        case=case,
        role=role,
        actor=actor,
        bank_name=bank_name,
        sign=False,
    )


def _signed_bank_proof(case, pdf, actor, cert_dir, passphrase):
    """Attach only transaction legs involving this letter's approved accounts."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen.canvas import Canvas
    from kautilya.reports.signing import sign_pdf_bytes
    from textwrap import wrap

    approval = case["_approval"]
    letter = approval["letter"]
    if not pdf.signed or hashlib.sha256(pdf.pdf_bytes).hexdigest() != letter["pdf_sha256"]:
        raise ValueError("Signed letter does not match this approval. Restore the original signed letter.")
    evidence = approval["evidence"]
    lines = [
        "Approval ID " + approval["id"], "Report " + pdf.report_number,
        "Letter SHA-256 " + letter["pdf_sha256"],
        "Sealed snapshot SHA-256 " + approval["snapshot_hash"],
        "Audit chain tip at submission " + str(evidence["latest_audit_hash"]),
        "Evidence Merkle root at submission " + evidence["merkle_root"],
        "Compare the attached letter's SHA-256 and verify both PDF signatures.",
        "The case custodian retains the full ledger and sealed snapshot.",
        "Transaction references below show only the approved account side. Amounts in INR.",
    ]
    for account in letter["account_ids"]:
        lines.append("Approved account " + account)
        for t in case["transactions"]:
            if account in (t.from_account, t.to_account):
                direction = "SELF" if t.from_account == t.to_account else "IN" if t.to_account == account else "OUT"
                lines.append(f"{t.timestamp}  {t.txn_id}  {direction}  {t.amount}  {t.channel}")
    stream = io.BytesIO()
    canvas = Canvas(stream, pagesize=A4)
    y = 0
    for line in lines:
        for part in wrap(line, 100):
            if y < 90:
                if y:
                    canvas.showPage()
                canvas.setFont("Helvetica-Bold", 12)
                canvas.drawString(36, 800, "DEMO ONLY - NO ACTION | " + letter["bank_name"] + " | Supporting evidence")
                canvas.setFont("Courier", 8)
                y = 770
            canvas.drawString(36, y, part)
            y -= 13
    canvas.save()
    return sign_pdf_bytes(stream.getvalue(), actor, "Bank evidence for " + pdf.report_number,
                          cert_dir=cert_dir, passphrase=passphrase)[0]


def prepare_freeze_dispatch_packet(
    case_id: str,
    case: Dict[str, Any],
    signed_store: Dict[str, Any],
    bank_name: str,
    role: Role,
    actor: str,
    recipient_override: Optional[str] = None,
    note: str = "",
    require_signed: bool = False,
    require_bank_approval: bool = False,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> PreparedDispatchPacket:
    """Build an RFC 5322 email (.eml) carrying the KAUTILYA freeze request letter PDF."""
    selected, approved_for_bank, total_held = _resolve_bank_selection(case, bank_name)
    if require_bank_approval and not approved_for_bank:
        raise ValueError(
            f"Approve at least one freeze hold for '{bank_name}' before dispatching."
        )

    actor_name = actor.strip() or role.value
    pdf_res = _get_or_create_freeze_pdf(
        case_id=case_id,
        case=case,
        signed_store=signed_store,
        bank_name=bank_name,
        role=role,
        actor=actor_name,
        require_signed=require_signed,
        cert_dir=cert_dir,
        passphrase=passphrase,
    )

    nodal = resolve_nodal_officer(bank_name, is_viewer=False)
    recipient = (recipient_override or "").strip() or nodal["email"]
    if "@" not in recipient or any(c in recipient for c in ("\r", "\n")):
        raise ValueError("Invalid recipient email address")

    smtp_cfg = get_smtp_config()
    from_addr = smtp_cfg["from_address"]
    msg_id = make_msgid(domain="kautilya.local.example")
    now_utc = datetime.now(timezone.utc)
    status_label = "SIGNED ORDER" if pdf_res.signed else "UNSIGNED DRAFT"
    label = "Freeze request" if pdf_res.signed else "Draft freeze request"
    subject = f"[DEMO ONLY] {label} | {bank_name} | {pdf_res.report_number}"
    if not demo_mail_enabled():
        subject = f"[{status_label}] {bank_name} | {pdf_res.report_number}"

    holds_map = case.get("holds", {})
    accounts = []
    lines = [
        "Training simulation only. Do not freeze funds or take real banking action.",
        "",
        f"{bank_name} | {label}",
        f"Reference: {pdf_res.report_number}",
        f"Requested amount: {format_inr(total_held)}",
        "",
        "Accounts",
    ]
    for item, ent in selected:
        hold_meta = holds_map.get(item.account_id)
        is_confirmed = (
            isinstance(hold_meta, dict)
            and hold_meta.get("status") == "confirmed"
            and bool(hold_meta.get("bank_confirmation_reference"))
        )
        status = (
            "HOLD CONFIRMED"
            if is_confirmed
            else "BANK CONFIRMATION PENDING"
            if item.account_id in approved_for_bank
            else "PENDING APPROVAL"
        )
        accounts.append((item, ent, status))
        lines.append(
            f"  - {ent['display_name']} ({ent['account_id']}) | A/C {ent['masked_account']} | "
            f"IFSC {ent['ifsc_code']} | Traced Balance {format_inr(int(item.balance))} | Risk {item.risk:.1f} [{status}]"
        )
    if note.strip():
        lines.extend(["", f"Supervisor Dispatch Note: {note.strip()}"])
    lines.extend([
        "", "Attachments: Freeze request letter" + (" and supporting evidence" if case.get("_approval") else ""),
        "", "Verification details", f"Case ID: {case_id}", f"Generated: {pdf_res.generated_at_ist}",
        f"Prepared by: {actor_name}", f"Status: {status_label}",
        f"Letter SHA-256: {pdf_res.pdf_sha256}", f"Custody hash: {pdf_res.evidence_hash}",
    ])

    msg = EmailMessage()
    if demo_mail_enabled():
        msg["Reply-To"] = from_addr
    msg["From"] = f"KAUTILYA Cyber Investigation Unit <{from_addr}>"
    msg["To"] = recipient
    msg["Subject"] = subject
    msg["Date"] = format_datetime(now_utc)
    msg["Message-ID"] = msg_id
    msg["X-Kautilya-Case-ID"] = case_id
    msg["X-Kautilya-Report-Number"] = pdf_res.report_number
    msg["X-Kautilya-Pdf-Sha256"] = pdf_res.pdf_sha256
    msg["X-Kautilya-Signed"] = "true" if pdf_res.signed else "false"
    msg.set_content("\n".join(lines))
    msg.add_alternative(render_bank_email(bank_name, case_id, pdf_res, actor_name, accounts,
                                         total_held, note, bool(case.get("_approval"))), subtype="html")
    msg.add_attachment(
        pdf_res.pdf_bytes,
        maintype="application",
        subtype="pdf",
        filename=pdf_res.filename,
    )

    if case.get("_approval"):
        proof = _signed_bank_proof(case, pdf_res, actor_name, cert_dir, passphrase)
        msg.add_attachment(proof, maintype="application", subtype="pdf", filename="Supporting_Evidence.pdf")

    eml_bytes = msg.as_bytes()
    safe_bank = "".join(ch if ch.isalnum() else "_" for ch in bank_name).strip("_").lower()
    eml_filename = f"kautilya_dispatch_{safe_bank}_{case_id[:8]}.eml"

    return PreparedDispatchPacket(
        bank_name=bank_name,
        recipient_email=recipient,
        nodal_desk=nodal["desk"],
        from_address=from_addr,
        subject=subject,
        message_id=msg_id,
        eml_bytes=eml_bytes,
        filename=eml_filename,
        report_number=pdf_res.report_number,
        pdf_filename=pdf_res.filename,
        pdf_sha256=pdf_res.pdf_sha256,
        pdf_signed=pdf_res.signed,
        cert_fingerprint=pdf_res.cert_fingerprint,
        total_held=total_held,
        approved_accounts=approved_for_bank,
        candidate_accounts=[item.account_id for item, _ in selected],
        evidence_hash=pdf_res.evidence_hash,
    )


def send_freeze_dispatch(
    case_id: str,
    case: Dict[str, Any],
    signed_store: Dict[str, Any],
    outbox_store: Dict[str, List[Dict[str, Any]]],
    bank_name: str,
    actor: str,
    role: Role,
    mode: str = "local_outbox",
    recipient_override: Optional[str] = None,
    note: str = "",
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> Dict[str, Any]:
    """Supervisor-gated dispatch of a signed Freeze Request Letter via air-gapped outbox or SMTP."""
    if role != Role.SUPERVISOR:
        raise PermissionError("Only a supervisor may dispatch official freeze orders")
    if mode not in ("local_outbox", "smtp"):
        raise ValueError("mode must be 'local_outbox' or 'smtp'")

    if mode == "smtp" and demo_mail_enabled():
        if not case.get("demo_mail_case"):
            raise ValueError("Load a fresh sample case to use demo Gmail.")
        target = DEMO_BANKS.get(bank_name)
        if not target or (recipient_override or "").strip() not in ("", target):
            raise ValueError("Demo Gmail only supports the registered inbox for Bharat or Kaveri.")
        recipient_override = target
        if not get_smtp_config()["configured"]:
            raise ValueError("Configure the supervisor Gmail address and app password first.")

    packet = prepare_freeze_dispatch_packet(
        case_id=case_id,
        case=case,
        signed_store=signed_store,
        bank_name=bank_name,
        role=role,
        actor=actor,
        recipient_override=recipient_override,
        note=note,
        require_signed=True,
        require_bank_approval=True,
        cert_dir=cert_dir,
        passphrase=passphrase,
    )

    smtp_cfg = get_smtp_config()
    if mode == "smtp":
        if not smtp_cfg["configured"]:
            raise ValueError(
                "SMTP relay is not configured (set KAUTILYA_SMTP_HOST). "
                "Use Air-Gapped Local Outbox or Download .eml Packet instead."
            )
        with smtplib.SMTP(smtp_cfg["host"], smtp_cfg["port"], timeout=10) as client:
            if smtp_cfg["use_tls"]:
                client.starttls(context=ssl.create_default_context())
            if smtp_cfg["user"]:
                client.login(smtp_cfg["user"], smtp_cfg["password"])
            message = _parse_email_bytes_for_smtp(packet.eml_bytes, packet.from_address, packet.recipient_email)
            if case.get("_bank_url"):
                body = message.get_body(preferencelist=("plain",))
                url = case["_bank_url"]
                text = body.get_content()
                body.set_content(text.replace("\nAccounts\n", f"\nOpen the demo bank portal (one use, 24 hours, demo PC):\n{url}\n\nAccounts\n", 1))
                # Keep the bearer link out of the archived EML.
                html = message.get_body(preferencelist=("html",))
                html.set_content(html.get_content().replace("<!--BANK_RESPONSE-->", response_button(url), 1),
                                 subtype="html")
            client.send_message(message)
        delivery_status = f"Sent via SMTP ({smtp_cfg['host']}:{smtp_cfg['port']})"
    else:
        delivery_status = "Dispatched to Air-Gapped Outbox (Offline)"

    now_utc = datetime.now(timezone.utc).isoformat()
    now_ist = format_ist_timestamp(now_utc)
    dispatch_id = f"DSP-{uuid.uuid4().hex[:10].upper()}"
    eml_sha256 = hashlib.sha256(packet.eml_bytes).hexdigest()

    audit_log.log_action(
        action="freeze_dispatch_sent",
        actor=actor.strip() or role.value,
        case_id=case_id,
        account_id=packet.approved_accounts[0] if packet.approved_accounts else None,
        model_version="v1.0.0",
        details={
            "dispatch_id": dispatch_id,
            "bank_name": packet.bank_name,
            "recipient_email": packet.recipient_email,
            "message_id": packet.message_id,
            "report_number": packet.report_number,
            "pdf_sha256": packet.pdf_sha256,
            "eml_sha256": eml_sha256,
            "delivery_mode": mode,
            "approved_accounts": packet.approved_accounts,
        },
        timestamp=now_utc,
    )
    latest_hash = _latest_audit_hash()

    record: Dict[str, Any] = {
        "dispatch_id": dispatch_id,
        "case_id": case_id,
        "bank_name": packet.bank_name,
        "nodal_desk": packet.nodal_desk,
        "recipient_email": packet.recipient_email,
        "from_address": packet.from_address,
        "subject": packet.subject,
        "message_id": packet.message_id,
        "report_number": packet.report_number,
        "pdf_filename": packet.pdf_filename,
        "pdf_sha256": packet.pdf_sha256,
        "eml_filename": packet.filename,
        "eml_sha256": eml_sha256,
        "cert_fingerprint": packet.cert_fingerprint,
        "total_held": packet.total_held,
        "approved_accounts": list(packet.approved_accounts),
        "dispatched_by": actor.strip() or role.value,
        "dispatched_at_utc": now_utc,
        "dispatched_at_ist": now_ist,
        "delivery_mode": mode,
        "delivery_status": delivery_status,
        "approval_id": case.get("_approval", {}).get("id"),
        "note": note.strip() or None,
        "evidence_hash": latest_hash,
        "_eml_bytes": packet.eml_bytes,
    }
    outbox_store.setdefault(case_id, []).insert(0, record)
    return record


def _parse_email_bytes_for_smtp(
    eml_bytes: bytes,
    from_addr: str,
    recipient: str,
) -> EmailMessage:
    from email import policy
    from email.parser import BytesParser

    parsed = BytesParser(policy=policy.default).parsebytes(eml_bytes)
    if "From" not in parsed:
        parsed["From"] = from_addr
    if "To" not in parsed:
        parsed["To"] = recipient
    return parsed  # type: ignore[return-value]


def serialize_dispatch_record(rec: Dict[str, Any], is_viewer: bool = False) -> Dict[str, Any]:
    """Strip binary EML payload and apply Viewer PII masking for JSON API responses."""
    return {
        "dispatch_id": rec["dispatch_id"],
        "case_id": rec["case_id"],
        "bank_name": rec["bank_name"],
        "nodal_desk": rec["nodal_desk"],
        "recipient_email": mask_email(rec["recipient_email"])
        if is_viewer
        else rec["recipient_email"],
        "from_address": rec["from_address"],
        "subject": rec["subject"],
        "message_id": rec["message_id"],
        "report_number": rec["report_number"],
        "pdf_filename": rec["pdf_filename"],
        "pdf_sha256": rec["pdf_sha256"],
        "eml_filename": rec["eml_filename"],
        "eml_sha256": rec["eml_sha256"],
        "cert_fingerprint": rec.get("cert_fingerprint"),
        "total_held": rec["total_held"],
        "approved_accounts": [
            mask_account(a) if is_viewer else a for a in rec.get("approved_accounts", [])
        ],
        "dispatched_by": rec["dispatched_by"],
        "dispatched_at_utc": rec["dispatched_at_utc"],
        "dispatched_at_ist": rec["dispatched_at_ist"],
        "delivery_mode": rec["delivery_mode"],
        "delivery_status": rec["delivery_status"],
        "note": rec.get("note"),
        "evidence_hash": rec["evidence_hash"],
    }
