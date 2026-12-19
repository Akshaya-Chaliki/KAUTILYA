from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from kautilya.api.roles import Role, mask_account
from kautilya.audit.log import audit_log
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.evidence.merkle import build_merkle_tree, verify_bundle
from kautilya.recovery.attribution import attribute_victim_funds
from kautilya.recovery.deadlines import evaluate_hold_deadline
from kautilya.reports.formatting import (
    build_qr_payload,
    compute_content_hash,
    format_inr,
    format_ist_timestamp,
    make_qr_svg,
    resolve_entity,
)
from kautilya.reports.pdf_builder import PdfReportPayload, PdfTableSpec, render_pdf_bytes
from kautilya.reports.signing import (
    SignatureVerificationResult,
    async_verify_pdf_bytes,
    get_signing_cert_fingerprint,
    sign_pdf_bytes,
    verify_pdf_bytes,
)

REPORT_TYPES = ("freeze_letter", "refund_attribution", "crypto_str", "evidence_dossier")


@dataclass
class GeneratedReportResult:
    report_number: str
    report_type: str
    case_id: str
    filename: str
    generated_at_utc: str
    generated_at_ist: str
    prepared_by: str
    role: str
    masked: bool
    signed: bool
    signed_by: Optional[str]
    signed_at_ist: Optional[str]
    cert_fingerprint: Optional[str]
    evidence_hash: str
    content_hash: str
    pdf_sha256: str
    qr_payload: str
    qr_svg: str
    pdf_bytes: bytes
    metadata: Dict[str, Any]


def _make_report_number(report_type: str, case_id: str, suffix: str = "") -> str:
    prefix_map = {
        "freeze_letter": "FRL",
        "refund_attribution": "RAR",
        "crypto_str": "STR",
        "evidence_dossier": "EVD",
    }
    prefix = prefix_map[report_type]
    seed = f"{report_type}|{case_id}|{suffix}".encode("utf-8")
    digest = hashlib.sha256(seed).hexdigest()[:8].upper()
    return f"KTY-{prefix}-{case_id[:6].upper()}-{digest}"


def _latest_audit_hash() -> str:
    blocks = audit_log.chain.blocks
    return blocks[-1].block_hash if blocks else ("0" * 64)


def _log_report_event(
    action: str,
    actor: str,
    case_id: str,
    report_number: str,
    report_type: str,
    pdf_sha256: str,
    account_id: Optional[str] = None,
    extra: Optional[Dict[str, Any]] = None,
) -> str:
    ts = datetime.now(timezone.utc).isoformat()
    details: Dict[str, Any] = {
        "report_number": report_number,
        "report_type": report_type,
        "pdf_sha256": pdf_sha256,
    }
    if extra:
        details.update(extra)
    audit_log.log_action(
        action=action,
        actor=actor,
        case_id=case_id,
        account_id=account_id,
        model_version="v1.0.0",
        details=details,
        timestamp=ts,
    )
    return _latest_audit_hash()


def _build_freeze_letter_payload(
    case_id: str,
    case: Dict[str, Any],
    role: Role,
    bank_name: Optional[str],
    actor: str,
    generated_utc: str,
    generated_ist: str,
    is_draft: bool,
    signed_by: Optional[str],
    signed_at_ist: Optional[str],
    cert_fingerprint: Optional[str],
) -> tuple[PdfReportPayload, str, Dict[str, Any], str]:
    is_viewer = role == Role.VIEWER
    res = case["result"]
    freeze_items = res["freeze_list"]
    approved_set = set(case.get("approved_accounts", []))
    if not is_draft:
        freeze_items = [item for item in freeze_items if item.account_id in approved_set]
        if not freeze_items:
            raise ValueError("A separately reviewed freeze request is required before signing bank letters")
    holds_map = case.get("holds", {})

    grouped: Dict[str, List[tuple[Any, Dict[str, Any]]]] = {}
    for item in freeze_items:
        ent = resolve_entity(item.account_id, is_viewer)
        grouped.setdefault(ent["bank_name"], []).append((item, ent))

    if not grouped:
        target_bank = bank_name or "All Mapped Institutions"
        selected = []
    elif bank_name:
        if bank_name not in grouped:
            raise KeyError(f"No freeze candidates found for bank '{bank_name}'")
        target_bank = bank_name
        selected = grouped[bank_name]
    else:
        target_bank = sorted(grouped.keys())[0]
        selected = grouped[target_bank]

    total_held = int(sum(item.balance for item, _ in selected))
    rows: List[List[str]] = []
    hold_rows: List[List[str]] = []

    for item, ent in selected:
        approved = item.account_id in approved_set
        confirmed_hold = (
            isinstance(holds_map.get(item.account_id), dict)
            and holds_map[item.account_id].get("status") == "confirmed"
            and bool(holds_map[item.account_id].get("bank_confirmation_reference"))
        )
        status_label = (
            "Hold Confirmed"
            if confirmed_hold
            else "Confirmation Pending"
            if approved
            else "Pending"
        )
        rows.append(
            [
                ent["display_name"],
                ent["account_id"],
                ent["masked_account"],
                ent["ifsc_code"],
                format_inr(int(item.balance)),
                f"{item.risk:.1f}",
                status_label,
            ]
        )
        if item.account_id in holds_map:
            meta = holds_map[item.account_id]
            st = evaluate_hold_deadline(
                account_id=ent["account_id"],
                start_date=meta["start_date"],
                extension_days=meta.get("extension_days", 0),
                covered_by_legal_direction=meta.get("covered_by_legal_direction", False),
                legal_direction_ref=meta.get("legal_direction_ref"),
            )
            hold_rows.append(
                [
                    ent["account_id"],
                    st.start_date,
                    st.sho_notice_due_date,
                    st.expiry_date,
                    st.status,
                    st.legal_direction_ref or "—",
                ]
            )

    report_number = _make_report_number("freeze_letter", case_id, target_bank)
    evidence_hash = _latest_audit_hash()
    content_obj = {
        "report_type": "freeze_letter",
        "case_id": case_id,
        "bank_name": target_bank,
        "total_held": total_held,
        "accounts": [r[1] for r in rows],
        "masked": is_viewer,
    }
    content_hash = compute_content_hash(content_obj)
    qr_payload = build_qr_payload(case_id, report_number, content_hash)

    tables = [
        PdfTableSpec(
            heading=f"Target Accounts — {target_bank}",
            headers=["Account Holder", "Node ID", "Account", "IFSC", "Held Balance", "Risk", "Status"],
            rows=rows,
            col_widths_mm=[34.0, 18.0, 26.0, 24.0, 32.0, 16.0, 24.0],
            mono_cols=[1, 2, 3],
            right_cols=[4, 5],
        )
    ]
    if hold_rows:
        tables.append(
            PdfTableSpec(
                heading="90-Day Hold Deadline Tracking",
                headers=["Account", "Hold Start", "SHO Notice Due", "Hold Expiry", "Status", "Legal Ref"],
                rows=hold_rows,
                col_widths_mm=[24.0, 25.0, 27.0, 25.0, 34.0, 39.0],
                mono_cols=[0, 1, 2, 3],
            )
        )

    payload = PdfReportPayload(
        title=f"Freeze Request Letter — {target_bank}",
        issuer_subtitle="Draft request prepared with KAUTILYA",
        report_number=report_number,
        case_id=case_id,
        generated_at_ist=generated_ist,
        prepared_by=f"{actor} ({role.value})",
        classification="SYNTHETIC DEMO DATA — DRAFT UNSIGNED" if is_draft else "SYNTHETIC DEMO DATA — SUPERVISOR SIGNED",
        summary_pairs=[
            ("Addressed To", f"Nodal Officer, {target_bank}"),
            ("Target Accounts", str(len(selected))),
            ("Total Freeze Amount", format_inr(total_held)),
            ("Role / Masking", "Viewer (PII Masked)" if is_viewer else role.value.title()),
        ],
        narrative_paragraphs=[
            "This requisition covers balances traced directly to suspected layering/collector accounts identified on the offline KAUTILYA transaction graph. Figures reflect integer-rupee balances verified from case ingestion data."
        ],
        tables=tables,
        legal_basis=(
            "Pursuant to Section 106 and Section 94 of the Bharatiya Nagarik Suraksha Sanhita (BNSS, 2023), "
            "read with Sections 4 & 5 of the Prevention of Money-Laundering Act (PMLA, 2002) and FIU-IND cyber-fraud "
            "reporting directions, please mark an immediate debit freeze / lien on the suspected mule/collector accounts "
            "listed above pending supervisory adjudication."
        ),
        warnings=[
            "SYNTHETIC DEMO DATA: All entity names, banks, IFSCs, and balances belong to an offline simulation dataset.",
            "90-day bank hold expiry requires SHO notice at least 15 days before expiry unless extended or covered by judicial order under BNSS.",
        ],
        evidence_hash=evidence_hash,
        qr_payload=qr_payload,
        is_draft=is_draft,
        signed_by=signed_by,
        signed_at_ist=signed_at_ist,
        signer_role="supervisor" if not is_draft else None,
        cert_fingerprint=cert_fingerprint,
    )
    safe_bank = "".join(ch if ch.isalnum() else "_" for ch in target_bank).strip("_").lower()
    return payload, content_hash, {"bank_name": target_bank, "total_held": total_held}, f"kautilya_freeze_{safe_bank}_{case_id[:8]}.pdf"


def _build_refund_attribution_payload(
    case_id: str,
    case: Dict[str, Any],
    role: Role,
    method: str,
    victim_id: Optional[str],
    actor: str,
    generated_utc: str,
    generated_ist: str,
    is_draft: bool,
    signed_by: Optional[str],
    signed_at_ist: Optional[str],
    cert_fingerprint: Optional[str],
) -> tuple[PdfReportPayload, str, Dict[str, Any], str]:
    if method not in ("traced", "loss_pro_rata"):
        raise ValueError("method must be 'traced' or 'loss_pro_rata'")
    if victim_id and victim_id not in case["victims"]:
        raise KeyError(f"Victim '{victim_id}' not found in case")

    is_viewer = role == Role.VIEWER
    result = attribute_victim_funds(
        case["transactions"],
        case["victims"],
        case["offramps"],
        method=method,
    )
    raw_victims = result.victims
    if victim_id:
        raw_victims = [v for v in raw_victims if v.victim_id == victim_id]

    scope_label = f"Victim {mask_account(victim_id) if (is_viewer and victim_id) else victim_id}" if victim_id else "Consolidated Case"
    report_number = _make_report_number(
        "refund_attribution",
        case_id,
        f"{method}:{victim_id or 'all'}",
    )
    evidence_hash = _latest_audit_hash()

    victim_rows: List[List[str]] = []
    path_rows: List[List[str]] = []
    total_scope_loss = 0
    total_scope_share = 0

    for v in raw_victims:
        ent = resolve_entity(v.victim_id, is_viewer)
        total_scope_loss += int(v.loss)
        total_scope_share += int(v.proposed_share)
        holds_text = (
            ", ".join(
                f"{mask_account(h.account_id) if is_viewer else h.account_id}: {format_inr(int(h.amount))}"
                for h in v.holding_accounts
            )
            or "None"
        )
        victim_rows.append(
            [
                f"{ent['display_name']} ({ent['account_id']})",
                format_inr(int(v.loss)),
                format_inr(int(v.proposed_share)),
                f"{v.share_pct:.2f}%",
                f"{v.loss_recovery_pct:.2f}%",
                holds_text,
            ]
        )
        if not v.paths:
            path_rows.append([ent["account_id"], "No direct path", "—"])
        else:
            for idx, p in enumerate(v.paths, start=1):
                masked_p = [mask_account(n) if is_viewer else n for n in p]
                dest = masked_p[-1]
                path_rows.append([ent["account_id"], f"Path {idx}: " + " -> ".join(masked_p), dest])

    if not victim_id:
        if result.unattributed_amount > 0:
            unattr_pct = round((result.unattributed_amount / result.total_held) * 100.0, 2) if result.total_held > 0 else 0.0
            victim_rows.append(
                [
                    "Unattributed Shortfall Pool",
                    "—",
                    format_inr(int(result.unattributed_amount)),
                    f"{unattr_pct:.2f}%",
                    "—",
                    "Held pool shortfall",
                ]
            )
        victim_rows.append(
            [
                "TOTAL RECONCILED POOL",
                format_inr(int(result.total_victim_loss)),
                format_inr(int(result.total_held)),
                "100.00%" if result.total_held > 0 else "0.00%",
                f"{round((result.total_held / result.total_victim_loss) * 100.0, 2):.2f}%" if result.total_victim_loss > 0 else "0.00%",
                f"Matches held total {format_inr(int(result.total_held))}",
            ]
        )

    method_name = "Traced pro-rata" if method == "traced" else "Loss pro-rata"
    method_desc = (
        "Transactions replayed chronologically using exact rational fractions (fractions.Fraction); outgoing transfers draw proportionally from victim balances and round via largest remainder so shares sum exactly to the held pool."
        if method == "traced"
        else "Total held recoverable pool divided proportionally to each victim's verified loss using exact fractions and largest-remainder integer rupee rounding."
    )

    content_obj = {
        "report_type": "refund_attribution",
        "case_id": case_id,
        "method": method,
        "victim_id": mask_account(victim_id) if (is_viewer and victim_id) else victim_id,
        "total_held": result.total_held,
        "scope_share": total_scope_share,
        "masked": is_viewer,
    }
    content_hash = compute_content_hash(content_obj)
    qr_payload = build_qr_payload(case_id, report_number, content_hash)

    warnings = list(result.warnings) if not is_viewer else (
        ["One or more transfers exceeded known intermediary balances; shortfall treated as unattributed."]
        if result.warnings
        else []
    )
    warnings.append("Every refund figure is labelled: Proposed share, for investigating officer review.")
    warnings.append("SYNTHETIC DEMO DATA: Figures are computed from offline case records for judicial/IO review.")

    payload = PdfReportPayload(
        title=f"Refund Attribution Report — {scope_label}",
        issuer_subtitle="Draft request prepared with KAUTILYA",
        report_number=report_number,
        case_id=case_id,
        generated_at_ist=generated_ist,
        prepared_by=f"{actor} ({role.value})",
        classification="SYNTHETIC DEMO DATA — DRAFT UNSIGNED" if is_draft else "SYNTHETIC DEMO DATA — SUPERVISOR SIGNED",
        summary_pairs=[
            ("Report Scope", scope_label),
            ("Attribution Method", method_name),
            ("Total Victim Loss", format_inr(int(result.total_victim_loss))),
            ("Total Held Pool", format_inr(int(result.total_held))),
            ("Scope Victim Loss", format_inr(total_scope_loss)),
            ("Proposed Share (For IO Review)", format_inr(total_scope_share)),
        ],
        narrative_paragraphs=[
            "Proposed share, for investigating officer review. All amounts are integer rupees with exact largest-remainder reconciliation.",
            f"Method applied ({method_name}): {method_desc}",
        ],
        tables=[
            PdfTableSpec(
                heading="Victim-Wise Refund Attribution (Proposed Share, For Investigating Officer Review)",
                headers=[
                    "Victim",
                    "Victim Loss",
                    "Proposed Share (For IO Review)",
                    "Share of held pool",
                    "Share of victim's loss",
                    "Holding Accounts",
                ],
                rows=victim_rows,
                col_widths_mm=[34.0, 26.0, 28.0, 22.0, 22.0, 42.0],
                right_cols=[1, 2, 3, 4],
            ),
            PdfTableSpec(
                heading="Traced Trails to Holding Accounts",
                headers=["Victim ID", "Chronological Flow Path", "Holding Node"],
                rows=path_rows,
                col_widths_mm=[28.0, 114.0, 32.0],
                mono_cols=[0, 1, 2],
            ),
        ],
        legal_basis=(
            f"Prepared under {method_name} forensic accounting attribution to assist court-ordered restitution applications under BNSS 2023. "
            "Final disbursement remains subject to judicial/investigating officer verification."
        ),
        warnings=warnings,
        evidence_hash=evidence_hash,
        qr_payload=qr_payload,
        is_draft=is_draft,
        signed_by=signed_by,
        signed_at_ist=signed_at_ist,
        signer_role="supervisor" if not is_draft else None,
        cert_fingerprint=cert_fingerprint,
    )
    suffix = mask_account(victim_id) if (is_viewer and victim_id) else (victim_id or "consolidated")
    return payload, content_hash, {"method": method, "victim_id": suffix, "total_held": result.total_held}, f"kautilya_attribution_{suffix.lower()}_{case_id[:8]}.pdf"


def _build_crypto_str_payload(
    case_id: str,
    case: Dict[str, Any],
    role: Role,
    account_id: Optional[str],
    actor: str,
    generated_utc: str,
    generated_ist: str,
    is_draft: bool,
    signed_by: Optional[str],
    signed_at_ist: Optional[str],
    cert_fingerprint: Optional[str],
) -> tuple[PdfReportPayload, str, Dict[str, Any], str]:
    is_viewer = role == Role.VIEWER
    res = case["result"]
    features = res["features"]
    crypto_matches = res.get("crypto_matches", {})
    txns = case["transactions"]
    paths = case.get("victim_offramp_paths", [])

    matched_ids = [
        aid for aid, m in sorted(crypto_matches.items()) if getattr(m, "matched", False)
    ]
    if account_id:
        if account_id not in crypto_matches or not getattr(crypto_matches[account_id], "matched", False):
            if account_id not in crypto_watchlist.entries:
                raise KeyError(f"Watchlist entry '{account_id}' not found")
        target_ids = [account_id]
    else:
        target_ids = matched_ids

    match_rows: List[List[str]] = []
    outbound_rows: List[List[str]] = []
    narrative_clauses: List[str] = []
    total_matched_inr = 0
    target_set = set(target_ids)

    for aid in target_ids:
        match = crypto_matches.get(aid) or crypto_watchlist.match_account(aid)
        feat = features.get(aid)
        inflow = int(feat.inflow) if feat else 0
        total_matched_inr += inflow
        disp_aid = mask_account(aid) if is_viewer else aid
        disp_wallet = mask_account(match.wallet_address) if (is_viewer and match.wallet_address) else (match.wallet_address or "—")
        match_rows.append(
            [
                disp_aid,
                match.exchange_name or "—",
                match.asset or "—",
                disp_wallet,
                match.risk_level or "CRITICAL",
                format_inr(inflow),
            ]
        )
        snippet = crypto_watchlist.generate_str_snippet(aid, inflow)
        if snippet:
            if is_viewer:
                snippet = snippet.replace(aid, disp_aid)
                if match.wallet_address:
                    snippet = snippet.replace(match.wallet_address, disp_wallet)
            narrative_clauses.append(snippet)

    for t in txns:
        if t.to_account in target_set or t.from_account in target_set:
            outbound_rows.append(
                [
                    mask_account(t.txn_id) if is_viewer else t.txn_id,
                    format_ist_timestamp(t.timestamp),
                    f"{mask_account(t.from_account) if is_viewer else t.from_account} -> {mask_account(t.to_account) if is_viewer else t.to_account}",
                    t.channel,
                    format_inr(int(t.amount)),
                ]
            )

    filtered_paths = [
        " -> ".join(mask_account(n) if is_viewer else n for n in p)
        for p in paths
        if not target_set or (p and p[-1] in target_set)
    ]
    trail_rows = [[str(i), txt] for i, txt in enumerate(filtered_paths, start=1)]

    report_number = _make_report_number("crypto_str", case_id, account_id or "all")
    evidence_hash = _latest_audit_hash()
    content_obj = {
        "report_type": "crypto_str",
        "case_id": case_id,
        "targets": [mask_account(a) if is_viewer else a for a in target_ids],
        "total_matched_inr": total_matched_inr,
        "masked": is_viewer,
    }
    content_hash = compute_content_hash(content_obj)
    qr_payload = build_qr_payload(case_id, report_number, content_hash)

    if not narrative_clauses:
        narrative_clauses.append("No active outbound transfers matched synthetic crypto off-ramp indicators in this case.")

    payload = PdfReportPayload(
        title="Draft Suspicious Transaction Report (STR) — Crypto Watchlist",
        issuer_subtitle="Draft request prepared with KAUTILYA",
        report_number=report_number,
        case_id=case_id,
        generated_at_ist=generated_ist,
        prepared_by=f"{actor} ({role.value})",
        classification="SYNTHETIC DEMO DATA — DRAFT STR (UNSIGNED)" if is_draft else "SYNTHETIC DEMO DATA — SUPERVISOR SIGNED STR",
        summary_pairs=[
            ("Registry Mode", "Synthetic watchlist, offline match"),
            ("Matched Endpoints", str(len(target_ids))),
            ("Matched Outbound Value", format_inr(total_matched_inr)),
            ("Role / Masking", "Viewer (PII Masked)" if is_viewer else role.value.title()),
        ],
        narrative_paragraphs=narrative_clauses,
        tables=[
            PdfTableSpec(
                heading="Matched Synthetic VASP Endpoints",
                headers=["Account ID", "Synthetic VASP / Exchange", "Asset", "Wallet Address", "Risk", "Matched Amount"],
                rows=match_rows,
                col_widths_mm=[22.0, 46.0, 24.0, 34.0, 18.0, 30.0],
                mono_cols=[0, 3],
                right_cols=[5],
            ),
            PdfTableSpec(
                heading="Outbound Transfers to Watchlisted Off-Ramps",
                headers=["Txn Ref", "Timestamp (IST)", "Route", "Channel", "Amount"],
                rows=outbound_rows,
                col_widths_mm=[22.0, 38.0, 56.0, 22.0, 36.0],
                mono_cols=[0, 2],
                right_cols=[4],
            ),
            PdfTableSpec(
                heading="Upstream Victim-to-Offramp Paths",
                headers=["#", "Traced Path"],
                rows=trail_rows,
                col_widths_mm=[14.0, 160.0],
                mono_cols=[0, 1],
            ),
        ],
        legal_basis=(
            "Prepared for FIU-IND Suspicious Transaction Report review alongside Section 94 BNSS, 2023 preservation/KYC disclosure requests "
            "and Prevention of Money-Laundering Act (PMLA, 2002) reporting directions."
        ),
        warnings=[
            "Synthetic watchlist, offline match: All VASP/exchange names and wallet strings are fictional synthetic test fixtures; no live blockchain tracing is performed.",
            "Draft STR preview for supervisor verification prior to official FIU-IND portal submission.",
        ],
        evidence_hash=evidence_hash,
        qr_payload=qr_payload,
        is_draft=is_draft,
        signed_by=signed_by,
        signed_at_ist=signed_at_ist,
        signer_role="supervisor" if not is_draft else None,
        cert_fingerprint=cert_fingerprint,
    )
    return payload, content_hash, {"matched_count": len(target_ids), "total_matched_inr": total_matched_inr}, f"kautilya_draft_str_{case_id[:8]}.pdf"


def _case_tables(case_id, case, masked):
    """Verify archived bytes before showing digests. Preserve every accepted transfer."""
    from kautilya.ingestion.evidence import list_sources, read_source
    sources = list_sources(case_id)
    rows = []
    for doc in sources:
        content = read_source(case_id, doc["filename"])
        if content is None or hashlib.sha256(content).hexdigest() != doc["sha256"]:
            raise ValueError("Source evidence failed its SHA-256 integrity check")
        rows.append([doc["filename"], str(len(content)), doc["sha256"]])

    transactions = case["transactions"]
    normalized = json.dumps([t.model_dump() for t in transactions], sort_keys=True,
                            indent=2, default=str).encode("utf-8")
    rows.append(["transaction_ledger.json (derived)", str(len(normalized)),
                 hashlib.sha256(normalized).hexdigest()])
    tables = [PdfTableSpec(
        heading="Evidence inventory and file hashes",
        headers=["File", "Bytes", "SHA-256"], rows=rows,
        col_widths_mm=[48, 20, 106], mono_cols=[2], right_cols=[1],
    )]
    # Distinct aliases avoid conflating accounts that have the same last four digits.
    ids = sorted({a for t in transactions for a in (t.from_account, t.to_account)})
    labels = {a: f"Node {i}" if masked else a for i, a in enumerate(ids, 1)}
    trail = []
    for index, txn in enumerate(sorted(transactions, key=lambda t: (t.timestamp, t.txn_id)), 1):
        start = "Victim " if txn.from_account in case["victims"] else ""
        end = "Exit " if txn.to_account in case["offramps"] else ""
        trail.append([str(index) if masked else txn.txn_id, txn.timestamp,
                      start + labels[txn.from_account], end + labels[txn.to_account],
                      txn.channel, f"{txn.amount:,}"])
    # Keep pagination work bounded for long ledgers.
    for offset in range(0, len(trail), 40):
        tables.append(PdfTableSpec(
            heading=f"Money trail | transfers {offset+1} to {min(offset+40, len(trail))} of {len(trail)}",
            headers=["Reference", "Statement time", "From", "To", "Channel", "INR"],
            rows=trail[offset:offset+40], col_widths_mm=[27, 36, 27, 27, 25, 32],
            mono_cols=[0], right_cols=[5],
        ))
    return tables, len(sources)


def _build_evidence_dossier_payload(
    case_id: str,
    case: Dict[str, Any],
    role: Role,
    actor: str,
    generated_utc: str,
    generated_ist: str,
    is_draft: bool,
    signed_by: Optional[str],
    signed_at_ist: Optional[str],
    cert_fingerprint: Optional[str],
) -> tuple[PdfReportPayload, str, Dict[str, Any], str]:
    is_viewer = role == Role.VIEWER
    res = case["result"]
    case_tables, source_count = _case_tables(case_id, case, is_viewer)

    evidence_items: List[Dict[str, Any]] = [
        {
            "item_id": "conservation_summary",
            "conserved": res["validation"].conserved,
            "victim_outflow": res["validation"].victim_outflow,
            "offramp_inflow": res["validation"].offramp_inflow,
            "held_balances": res["validation"].intermediary_balances,
        },
        {
            "item_id": "graph_topology",
            "num_nodes": res["graph"]["num_nodes"],
            "num_edges": res["graph"]["num_edges"],
            "top_collector": res["graph"]["top_collector"],
        },
        {
            "item_id": "recovery_plan",
            "total_recoverable": res["recovery"].total_recoverable,
            "recovery_share": round(res["recovery"].recovery_share, 4),
            "freeze_accounts": [e.account_id for e in res["freeze_list"]],
        },
        {
            "item_id": "crypto_offramp_matches",
            "matched": [
                aid
                for aid, m in res["crypto_matches"].items()
                if getattr(m, "matched", False)
            ],
        },
        {
            "item_id": "human_approvals",
            "approved_accounts": list(case.get("approved_accounts", [])),
        },
    ]

    tree = build_merkle_tree(case_id, evidence_items)
    bundle_valid = verify_bundle(tree, evidence_items) is None
    tampered_idx = audit_log.verify_integrity()
    chain_valid = tampered_idx is None
    raw_blocks = audit_log.chain.to_list()
    tree_dict = tree.to_dict()

    leaf_rows = [
        [str(lf["index"]), str(lf["item_id"]), str(lf["data_hash"])]
        for lf in tree_dict["leaves"]
    ]

    chain_rows: List[List[str]] = []
    for b in raw_blocks:
        p = b.get("payload") or {}
        if p.get("case_id") != case_id:
            continue
        raw_acct = p.get("account_id")
        acct_disp = (
            mask_account(str(raw_acct))
            if (is_viewer and raw_acct)
            else (str(raw_acct) if raw_acct else "—")
        )
        chain_rows.append(
            [
                f"#{b['index']}",
                str(p.get("action", "event")),
                str(p.get("actor", "system")),
                acct_disp,
                format_ist_timestamp(str(b.get("timestamp", ""))),
                str(b.get("block_hash", "")),
            ]
        )

    from .narrative import approved_for
    reviewed = None if is_viewer else approved_for(case_id, case)
    suffix = tree.root_hash[:12] + (reviewed["digest"] if reviewed else "")
    report_number = _make_report_number("evidence_dossier", case_id, suffix)
    content_hash = tree.root_hash
    qr_payload = build_qr_payload(case_id, report_number, content_hash)

    payload = PdfReportPayload(
        title="Court-Ready Chain-of-Custody Evidence Dossier",
        issuer_subtitle="Draft request prepared with KAUTILYA",
        report_number=report_number,
        case_id=case_id,
        generated_at_ist=generated_ist,
        prepared_by=f"{actor} ({role.value})",
        classification="SYNTHETIC DEMO DATA — DRAFT DOSSIER (UNSIGNED)" if is_draft else "SYNTHETIC DEMO DATA — SUPERVISOR SIGNED DOSSIER",
        summary_pairs=[
            ("Hash Chain Integrity", f"INTACT ({len(raw_blocks)} blocks)" if chain_valid else f"TAMPERED (#{tampered_idx})"),
            ("Merkle Bundle", f"VALID ({tree_dict['leaf_count']} leaves)" if bundle_valid else "INVALID"),
            ("Merkle Root (SHA-256)", tree.root_hash),
            ("Accepted transfers", str(len(case["transactions"]))),
            ("Archived files verified", str(source_count) if source_count else "No original files archived"),
            ("Estimated balance", format_inr(int(res["recovery"].total_recoverable))),
        ],
        narrative_paragraphs=[
            "Compare the file hashes with SHA-256 of the archived intake files. The derived ledger uses the accepted records in the evidence ZIP. The Merkle root below covers the listed evidence summaries.",
            "The trail shows recorded transfers. Estimated balances do not establish a bank hold or recovery. Exit labels use case roles and require confirmation."
        ],
        tables=[
            *case_tables,
            PdfTableSpec(
                heading=f"Merkle Evidence Tree Leaves ({tree_dict['leaf_count']} leaves)",
                headers=["#", "Evidence Artifact", "SHA-256 Leaf Digest"],
                rows=leaf_rows,
                col_widths_mm=[14.0, 56.0, 104.0],
                mono_cols=[0, 2],
            ),
            PdfTableSpec(
                heading=f"SHA-256 Custody Hash Chain ({len(chain_rows)} blocks)",
                headers=["Block", "Action", "Actor", "Account", "Timestamp (IST)", "Block Hash (SHA-256)"],
                rows=chain_rows,
                col_widths_mm=[12.0, 31.0, 23.0, 20.0, 34.0, 54.0],
                mono_cols=[0, 1, 3, 5],
            ),
        ],
        legal_basis=(
            "Prepared offline with deterministic SHA-256 hash chaining and Merkle tree root sealing to support digital record "
            "integrity certification under Section 63 of the Bharatiya Sakshya Adhiniyam (BSA, 2023) / Section 65B IT Act."
        ),
        warnings=[
            "SYNTHETIC DEMO DATA: Generated from offline demonstration case state.",
            "Viewer PII masking applied strictly on server when accessed with Viewer credentials."
            if is_viewer
            else "Investigator/Supervisor role: full entity references included for enforcement processing.",
        ],
        evidence_hash=tree.root_hash,
        qr_payload=qr_payload,
        is_draft=is_draft,
        signed_by=signed_by,
        signed_at_ist=signed_at_ist,
        signer_role="supervisor" if not is_draft else None,
        cert_fingerprint=cert_fingerprint,
    )
    if reviewed:
        payload.narrative_paragraphs.extend([
            f"Reviewed AI narrative | {reviewed['report']} | {reviewed['provider']}",
            f"Prepared by {reviewed['author']} | Reviewed by {reviewed['reviewer']} at {reviewed['reviewed']}",
            "Draft SHA-256 " + reviewed["digest"], *reviewed["text"].splitlines(),
            *[f"[E{i}] {row['label']} - {row['detail']}" for i,row in enumerate(reviewed["sources"],1)]
        ])
    return payload, content_hash, {"blocks": len(chain_rows), "merkle_root": tree.root_hash}, f"kautilya_evidence_dossier_{case_id[:8]}.pdf"


def generate_report_pdf(
    report_type: str,
    case_id: str,
    case: Dict[str, Any],
    role: Role,
    actor: str = "",
    bank_name: Optional[str] = None,
    method: str = "traced",
    victim_id: Optional[str] = None,
    account_id: Optional[str] = None,
    sign: bool = False,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> GeneratedReportResult:
    if report_type not in REPORT_TYPES:
        raise ValueError(f"Unsupported report type: {report_type}")
    if sign and role != Role.SUPERVISOR:
        raise PermissionError("Only a supervisor may approve and cryptographically sign reports")

    actor_name = actor.strip() or role.value
    generated_utc = datetime.now(timezone.utc).isoformat()
    generated_ist = format_ist_timestamp(generated_utc)
    is_draft = not sign
    signed_by = actor_name if sign else None
    signed_at_ist = generated_ist if sign else None
    cert_fp: Optional[str] = (
        get_signing_cert_fingerprint(cert_dir=cert_dir, passphrase=passphrase)
        if sign
        else None
    )

    if report_type == "freeze_letter":
        payload, content_hash, extra, filename = _build_freeze_letter_payload(
            case_id,
            case,
            role,
            bank_name,
            actor_name,
            generated_utc,
            generated_ist,
            is_draft,
            signed_by,
            signed_at_ist,
            cert_fp,
        )
    elif report_type == "refund_attribution":
        payload, content_hash, extra, filename = _build_refund_attribution_payload(
            case_id,
            case,
            role,
            method,
            victim_id,
            actor_name,
            generated_utc,
            generated_ist,
            is_draft,
            signed_by,
            signed_at_ist,
            cert_fp,
        )
    elif report_type == "crypto_str":
        payload, content_hash, extra, filename = _build_crypto_str_payload(
            case_id,
            case,
            role,
            account_id,
            actor_name,
            generated_utc,
            generated_ist,
            is_draft,
            signed_by,
            signed_at_ist,
            cert_fp,
        )
    else:
        payload, content_hash, extra, filename = _build_evidence_dossier_payload(
            case_id,
            case,
            role,
            actor_name,
            generated_utc,
            generated_ist,
            is_draft,
            signed_by,
            signed_at_ist,
            cert_fp,
        )

    pdf_bytes = render_pdf_bytes(payload)
    pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()

    if sign:
        pdf_bytes, cert_fp, pdf_sha256 = sign_pdf_bytes(
            pdf_bytes,
            signer_name=actor_name,
            reason=f"Supervisor approval & official execution of {payload.report_number}",
            cert_dir=cert_dir,
            passphrase=passphrase,
        )
        filename = filename.replace(".pdf", "_signed.pdf")

    is_viewer = role == Role.VIEWER
    target_acct = victim_id or account_id
    logged_acct = mask_account(target_acct) if (is_viewer and target_acct) else target_acct
    latest_hash = _log_report_event(
        action="report_signed" if sign else "report_generated",
        actor=actor_name,
        case_id=case_id,
        report_number=payload.report_number,
        report_type=report_type,
        pdf_sha256=pdf_sha256,
        account_id=logged_acct,
        extra={"signed": sign, **extra},
    )

    qr_svg = make_qr_svg(payload.qr_payload)
    meta_out = {
        "report_number": payload.report_number,
        "report_type": report_type,
        "case_id": case_id,
        "filename": filename,
        "generated_at_utc": generated_utc,
        "generated_at_ist": generated_ist,
        "prepared_by": actor_name,
        "role": role.value,
        "masked": is_viewer,
        "signed": sign,
        "signed_by": signed_by,
        "signed_at_ist": signed_at_ist,
        "cert_fingerprint": cert_fp,
        "evidence_hash": latest_hash,
        "content_hash": content_hash,
        "pdf_sha256": pdf_sha256,
        "qr_payload": payload.qr_payload,
        "qr_svg": qr_svg,
    }

    return GeneratedReportResult(
        report_number=payload.report_number,
        report_type=report_type,
        case_id=case_id,
        filename=filename,
        generated_at_utc=generated_utc,
        generated_at_ist=generated_ist,
        prepared_by=actor_name,
        role=role.value,
        masked=is_viewer,
        signed=sign,
        signed_by=signed_by,
        signed_at_ist=signed_at_ist,
        cert_fingerprint=cert_fp,
        evidence_hash=latest_hash,
        content_hash=content_hash,
        pdf_sha256=pdf_sha256,
        qr_payload=payload.qr_payload,
        qr_svg=qr_svg,
        pdf_bytes=pdf_bytes,
        metadata=meta_out,
    )


def verify_generated_pdf(
    pdf_bytes: bytes,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> SignatureVerificationResult:
    return verify_pdf_bytes(pdf_bytes, cert_dir=cert_dir, passphrase=passphrase)


async def async_verify_generated_pdf(
    pdf_bytes: bytes,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> SignatureVerificationResult:
    return await async_verify_pdf_bytes(pdf_bytes, cert_dir=cert_dir, passphrase=passphrase)
