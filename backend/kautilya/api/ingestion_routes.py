"""Custom case ingestion, preset test-case catalog, and synthetic generator routes."""

from __future__ import annotations

from functools import partial

import base64
import csv
import io
import json
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

import numpy as np
from fastapi import APIRouter, Depends, HTTPException

from kautilya.api.roles import Role, get_current_user, mask_account, mask_phone, require_csrf, require_case_writer
from kautilya.auth.service import AuthenticatedUser

from kautilya.api.schemas import (
    CasePresetSummary,
    ConservationCheckOut,
    CustomUploadRequest,
    CustomUploadResponse,
    ExtractedComplaintOut,
    ExtractedTransactionOut,
    GenerateCaseRequest,
    IngestionErrorOut,
    PresetFilesResponse,
    PresetsListResponse,
)
from kautilya.datagen.typologies import (
    generate_circular_case,
    generate_dormant_activation_case,
    generate_fan_in_out_case,
    generate_layering_case,
    generate_structuring_case,
)
from kautilya.datagen.upi_typologies import (
    generate_collect_request_scam,
    generate_digital_arrest_case,
    generate_mule_vpa_churn_case,
    generate_qr_swap_case,
    generate_refund_fraud_case,
)
from kautilya.ingestion.evidence import archive_sources
from kautilya.ingestion.extractor import (
    SAMPLE_COMPLAINT_1_DIGITAL_ARREST,
    SAMPLE_COMPLAINT_2_TASK_FRAUD,
    SAMPLE_COMPLAINT_3_AMBIGUOUS_SMS,
    extract_from_complaint,
)
from kautilya.ingestion.parsers import (
    parse_accounts_csv,
    parse_statement_pdf,
    parse_transactions_csv,
)
from kautilya.ingestion.validator import Account, Transaction, remove_duplicates

_ROOT_DIR = Path(__file__).resolve().parents[3]
_SAMPLE_DIR = _ROOT_DIR / "data" / "sample"
_TEST_CASES_DIR = _SAMPLE_DIR / "test_cases"

_KNOWN_COMPLAINT_TEMPLATES = {
    "layering": SAMPLE_COMPLAINT_1_DIGITAL_ARREST,
    "upi_digital_arrest": SAMPLE_COMPLAINT_1_DIGITAL_ARREST,
    "upi_collect_scam": SAMPLE_COMPLAINT_2_TASK_FRAUD,
    "upi_qr_swap": SAMPLE_COMPLAINT_3_AMBIGUOUS_SMS,
}


def _infer_account_types(
    txns: List[Transaction],
    victim_hints: Optional[Set[str]] = None,
    suspect_hints: Optional[Set[str]] = None,
) -> Tuple[List[Account], Dict[str, str], Set[str], Set[str]]:
    """Infer victim/mule/control/offramp roles cleanly when accounts.csv is omitted."""
    victim_hints = victim_hints or set()
    suspect_hints = suspect_hints or set()
    inflow: Dict[str, int] = {}
    outflow: Dict[str, int] = {}
    in_deg: Dict[str, int] = {}
    out_deg: Dict[str, int] = {}
    nodes: Set[str] = set()

    for t in txns:
        nodes.add(t.from_account)
        nodes.add(t.to_account)
        outflow[t.from_account] = outflow.get(t.from_account, 0) + t.amount
        inflow[t.to_account] = inflow.get(t.to_account, 0) + t.amount
        out_deg[t.from_account] = out_deg.get(t.from_account, 0) + 1
        in_deg[t.to_account] = in_deg.get(t.to_account, 0) + 1

    exit_targets = {t.to_account for t in txns
                    if t.channel.strip().upper() in {"ATM", "CRYPTO", "MERCHANT"}}
    # Detect sinks (no outflow) and sources (no inflow)
    sinks = {a for a in nodes if outflow.get(a, 0) == 0 and inflow.get(a, 0) > 0}
    sources = {a for a in nodes if inflow.get(a, 0) == 0 and outflow.get(a, 0) > 0}

    acct_types: Dict[str, str] = {}
    for a in sorted(nodes):
        if a in victim_hints or (a in sources and a not in suspect_hints):
            acct_types[a] = "victim"
        elif a in sinks and (a in exit_targets or a.upper().startswith("OFF") or len(sinks) <= 2):
            acct_types[a] = "offramp"
        else:
            acct_types[a] = "mule"

    # Promote top fan-in non-victim/non-offramp node to 'control' collector if any intermediaries exist
    intermediaries = [a for a, t in acct_types.items() if t == "mule"]
    if intermediaries:
        top_node = max(
            intermediaries,
            key=lambda a: (in_deg.get(a, 0), inflow.get(a, 0)),
        )
        if in_deg.get(top_node, 0) >= 2:
            acct_types[top_node] = "control"

    accounts = [Account(account_id=a, account_type=acct_types[a]) for a in sorted(acct_types)]
    victims = {a for a, t in acct_types.items() if t == "victim"}
    offramps = {a for a, t in acct_types.items() if t == "offramp"}
    return accounts, acct_types, victims, offramps


def _to_error_list(
    parse_errors: List[Any], default_file: str = "unknown"
) -> List[IngestionErrorOut]:
    out: List[IngestionErrorOut] = []
    for e in parse_errors:
        raw_val = getattr(e, "raw_line", None)
        if raw_val is None:
            raw_data = getattr(e, "raw_data", None)
            if isinstance(raw_data, dict):
                raw_val = ", ".join(f"{k}={v}" for k, v in raw_data.items() if k)
            else:
                raw_val = str(raw_data or "")
        reason_val = getattr(e, "reason", None) or getattr(e, "message", "")
        out.append(
            IngestionErrorOut(
                file=str(getattr(e, "file", None) or default_file),
                line_number=int(getattr(e, "line_number", 0)),
                raw_line=str(raw_val),
                reason=str(reason_val),
            )
        )
    return out


def _to_complaint_out(extraction: Any) -> ExtractedComplaintOut:
    txns = list(getattr(extraction, "transactions", []) or [])
    v_acct = getattr(extraction, "victim_account", None)
    victim_accounts = [v_acct] if v_acct else []
    amounts = [int(t.amount) for t in txns if getattr(t, "amount", None)]
    claimed = getattr(extraction, "total_amount_claimed", 0) or 0
    if not amounts and int(claimed) > 0:
        amounts = [int(claimed)]
    channels = sorted({str(t.channel) for t in txns if getattr(t, "channel", None)})
    ambiguity_reasons: List[str] = []
    for t in txns:
        unclear = getattr(t, "unclear_fields", None) or []
        for field_name in unclear:
            reason = f"Unclear field: {field_name}"
            if reason not in ambiguity_reasons:
                ambiguity_reasons.append(reason)
    if getattr(extraction, "flagged_for_human", False) and not ambiguity_reasons:
        ambiguity_reasons.append("Flagged for human verification due to incomplete or ambiguous fields")

    return ExtractedComplaintOut(
        complaint_id=str(extraction.complaint_id),
        victim_accounts=victim_accounts,
        suspect_accounts=list(getattr(extraction, "suspect_accounts", []) or []),
        phone_numbers=list(getattr(extraction, "suspect_phones", []) or []),
        amounts=amounts,
        channels=channels,
        flagged_for_human=bool(getattr(extraction, "flagged_for_human", False)),
        ambiguity_reasons=ambiguity_reasons,
        extracted_transactions=[
            ExtractedTransactionOut(
                from_account=str(t.from_account or ""),
                to_account=str(t.to_account or ""),
                amount=int(t.amount or 0),
                timestamp=str(t.timestamp or ""),
                channel=str(t.channel or ""),
                confidence=0.6 if getattr(t, "unclear_fields", None) else 0.95,
                flagged_for_human=t.flagged_for_human,
                unclear_fields=t.unclear_fields,
            )
            for t in txns
        ],
    )


def _load_preset_catalog() -> List[CasePresetSummary]:
    presets: List[CasePresetSummary] = []

    # 1. Canonical hackathon demo case (always first)
    if (_SAMPLE_DIR / "accounts.csv").exists() and (_SAMPLE_DIR / "transactions.csv").exists():
        presets.append(
            CasePresetSummary(
                preset_id="demo_case",
                title="Operation Golden Hour (Canonical Demo)",
                description="Primary 13-node shell layering ring targeting Z with Rs.13,00,000 recoverable (41.9%).",
                typology="layering",
                source_kind="csv_bundle",
                num_accounts=13,
                num_transactions=14,
                total_volume=10_000_000,
                recoverable_amount=1_300_000,
                share_pct=41.9,
                top_collector="Z",
                has_complaint=False,
                has_pdf=(_SAMPLE_DIR / "statement_demo.pdf").exists(),
            )
        )

    # 2. Pre-generated multi-typology bundles under data/sample/test_cases/
    if _TEST_CASES_DIR.exists():
        for cdir in sorted(_TEST_CASES_DIR.iterdir()):
            manifest_path = cdir / "manifest.json"
            if not cdir.is_dir() or not manifest_path.exists():
                continue
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
            presets.append(
                CasePresetSummary(
                    preset_id=data["preset_id"],
                    title=data["title"],
                    description=data["description"],
                    typology=data["typology"],
                    source_kind="csv_bundle",
                    num_accounts=int(data["num_accounts"]),
                    num_transactions=int(data["num_transactions"]),
                    total_volume=int(data["total_volume"]),
                    recoverable_amount=int(data["recoverable_amount"]),
                    share_pct=float(data.get("share_pct", 0.0)),
                    top_collector=data.get("top_collector"),
                    has_complaint=bool(data.get("has_complaint", False)),
                    has_pdf=False,
                )
            )

    # 3. PDF + Complaint ingestion presets (clean PDF & noisy PDF with malformed rows)
    if (_SAMPLE_DIR / "statement_demo.pdf").exists():
        presets.append(
            CasePresetSummary(
                preset_id="pdf_clean_statement",
                title="Bank Statement PDF (Clean 14-Txn Ledger)",
                description="Extracts structured NEFT/RTGS/UPI rows directly from binary bank statement PDF via pdfplumber.",
                typology="pdf_ingestion",
                source_kind="pdf_statement",
                num_accounts=13,
                num_transactions=14,
                total_volume=10_000_000,
                recoverable_amount=1_300_000,
                share_pct=41.9,
                top_collector="Z",
                has_complaint=False,
                has_pdf=True,
            )
        )

    if (_SAMPLE_DIR / "statement_noisy.pdf").exists():
        presets.append(
            CasePresetSummary(
                preset_id="pdf_noisy_complaint",
                title="Noisy Statement PDF + Digital Arrest FIR",
                description="Demonstrates row-level malformed line flagging alongside English complaint entity extraction.",
                typology="pdf_plus_complaint",
                source_kind="pdf_plus_complaint",
                num_accounts=13,
                num_transactions=14,
                total_volume=10_000_000,
                recoverable_amount=1_300_000,
                share_pct=41.9,
                top_collector="Z",
                has_complaint=True,
                has_pdf=True,
            )
        )

    return presets


def _build_upload_response(
    *,
    register_case_fn: Callable[..., Dict[str, Any]],
    case_name: str,
    source_summary: str,
    accounts: List[Account],
    txns: List[Transaction],
    acct_types: Dict[str, str],
    victims: Set[str],
    offramps: Set[str],
    account_types_inferred: bool,
    parse_errors: List[IngestionErrorOut],
    extracted_complaint: Optional[ExtractedComplaintOut],
    duplicates_removed: int = 0,
    duplicate_txn_ids: Optional[List[str]] = None,
    unrecognized_accounts: Optional[List[str]] = None,
    invalid_account_types: Optional[List[str]] = None,
) -> CustomUploadResponse:
    case_id, entry = register_case_fn(accounts, txns, acct_types, victims, offramps)
    rec = entry["result"]["recovery"]
    top_col = entry["result"]["graph"]["top_collector"]
    val = entry["result"]["validation"]
    discrepancy = int(val.victim_outflow) - (
        int(val.offramp_inflow) + int(val.intermediary_balances)
    )
    conservation = ConservationCheckOut(
        victim_outflow=int(val.victim_outflow),
        offramp_inflow=int(val.offramp_inflow),
        intermediary_balances=int(val.intermediary_balances),
        discrepancy=discrepancy,
        conserved=bool(val.conserved),
    )
    return CustomUploadResponse(
        case_id=case_id,
        case_name=case_name,
        source_summary=source_summary,
        num_transactions=len(txns),
        num_accounts=len(acct_types),
        recoverable_amount=int(rec.total_recoverable),
        share_pct=round(float(rec.recovery_share) * 100.0, 1),
        top_collector=top_col,
        account_types_inferred=account_types_inferred,
        parse_errors=parse_errors,
        extracted_complaint=extracted_complaint,
        duplicates_removed=duplicates_removed,
        duplicate_txn_ids=duplicate_txn_ids or [],
        unrecognized_accounts=unrecognized_accounts or [],
        invalid_account_types=invalid_account_types or [],
        conservation_check=conservation,
    )


def _ingest_payload(
    req: CustomUploadRequest,
    register_case_fn: Callable[..., Dict[str, Any]],
    *, archive: bool = True,
) -> CustomUploadResponse:
    parse_errors: List[IngestionErrorOut] = []
    txns: List[Transaction] = []
    accounts: List[Account] = []
    acct_types: Dict[str, str] = {}
    extracted_complaint: Optional[ExtractedComplaintOut] = None
    sources: List[str] = []
    pdf_bytes: Optional[bytes] = None

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)

        # 1. Optional complaint text extraction
        victim_hints: Set[str] = set()
        suspect_hints: Set[str] = set()
        if req.complaint_text and req.complaint_text.strip():
            ext = extract_from_complaint(req.complaint_text, complaint_id="CUSTOM_FIR")
            extracted_complaint = _to_complaint_out(ext)
            victim_hints.update(extracted_complaint.victim_accounts)
            suspect_hints.update(extracted_complaint.suspect_accounts)
            sources.append("Complaint NLP")

        # 2. Transactions CSV and/or Statement PDF
        if req.transactions_csv_text and req.transactions_csv_text.strip():
            t_path = tmp / "transactions.csv"
            t_path.write_text(req.transactions_csv_text, encoding="utf-8")
            pt = parse_transactions_csv(t_path)
            txns.extend(pt.records)
            parse_errors.extend(_to_error_list(pt.errors, "transactions.csv"))
            sources.append("Transactions CSV")

        if req.statement_pdf_base64 and req.statement_pdf_base64.strip():
            raw_b64 = req.statement_pdf_base64.strip()
            if "," in raw_b64 and raw_b64.startswith("data:"):
                raw_b64 = raw_b64.split(",", 1)[1]
            try:
                pdf_bytes = base64.b64decode(raw_b64, validate=True)
            except Exception as exc:
                raise HTTPException(
                    status_code=422,
                    detail=f"Invalid base64 PDF payload: {exc}",
                ) from exc
            if not pdf_bytes.startswith(b"%PDF-"):
                raise HTTPException(
                    status_code=422,
                    detail="Unsupported file format: expected a valid PDF document (%PDF- header missing).",
                )
            p_path = tmp / "statement.pdf"
            p_path.write_bytes(pdf_bytes)
            pp = parse_statement_pdf(p_path, use_ocr=req.use_ocr)
            txns.extend(pp.records)
            parse_errors.extend(_to_error_list(pp.errors, "statement.pdf"))
            sources.append("Statement PDF")

        # 3. Fallback: if only complaint narrative was provided with extracted txns
        if not txns and extracted_complaint is not None:
            for idx, et in enumerate(extracted_complaint.extracted_transactions, start=1):
                if et.amount > 0 and et.from_account and et.to_account and et.timestamp and et.channel and not et.flagged_for_human:
                    txns.append(
                        Transaction(
                            txn_id=f"FIR_TX_{idx:03d}",
                            from_account=et.from_account or "COMPLAINANT_VICTIM",
                            to_account=et.to_account or "SUSPECT_MULE_1",
                            amount=int(et.amount),
                            timestamp=et.timestamp,
                            channel=et.channel or "UPI",
                        )
                    )

        if not txns:
            detail_msg = "No complete transactions could be parsed. Review the extraction and supply sender, recipient, exact amount, date/time and channel in the CSV; missing facts are never invented."
            if parse_errors:
                detail_msg = f"{detail_msg} First diagnostic: {parse_errors[0].reason}"
            raise HTTPException(
                status_code=422,
                detail=detail_msg,
            )

        # Deduplicate transactions cleanly while recording removed duplicate IDs
        seen_txn_ids: Dict[str, Transaction] = {}
        duplicate_txn_ids: List[str] = []
        for t in txns:
            if t.txn_id in seen_txn_ids:
                if seen_txn_ids[t.txn_id] != t:
                    raise HTTPException(422, "Conflicting rows share a transaction ID. Reconcile the source files before import.")
                duplicate_txn_ids.append(t.txn_id)
            else:
                seen_txn_ids[t.txn_id] = t
        deduped_txns = remove_duplicates(txns)

        # 4. Accounts CSV or role inference
        account_types_inferred = False
        unrecognized_accounts: List[str] = []
        invalid_account_types: List[str] = []
        valid_account_types = {"victim", "mule", "company", "control", "offramp"}

        if req.accounts_csv_text and req.accounts_csv_text.strip():
            a_path = tmp / "accounts.csv"
            a_path.write_text(req.accounts_csv_text, encoding="utf-8")
            pa = parse_accounts_csv(a_path)
            accounts.extend(pa.records)
            parse_errors.extend(_to_error_list(pa.errors, "accounts.csv"))
            acct_types = {a.account_id: a.account_type for a in accounts}
            invalid_account_types = [
                f"{a.account_id} ({a.account_type})"
                for a in accounts
                if a.account_type not in valid_account_types
            ]
            sources.append("Accounts CSV")

            # Ensure every account appearing in txns exists in acct_types
            seen = {t.from_account for t in deduped_txns} | {t.to_account for t in deduped_txns}
            missing = seen - set(acct_types)
            unrecognized_accounts = sorted(missing)
            if missing and req.auto_generate_accounts:
                _, inferred_map, _, _ = _infer_account_types(deduped_txns, victim_hints, suspect_hints)
                for m_acc in unrecognized_accounts:
                    role = inferred_map.get(m_acc, "mule")
                    acct_types[m_acc] = role
                    accounts.append(Account(account_id=m_acc, account_type=role))
            victims = {a for a, t in acct_types.items() if t == "victim"}
            offramps = {a for a, t in acct_types.items() if t == "offramp"}
        else:
            if not req.auto_generate_accounts:
                raise HTTPException(
                    status_code=422,
                    detail="accounts_csv_text is required when auto_generate_accounts=false.",
                )
            account_types_inferred = True
            accounts, acct_types, victims, offramps = _infer_account_types(
                deduped_txns, victim_hints, suspect_hints
            )

    response = _build_upload_response(
        register_case_fn=register_case_fn,
        case_name=req.case_name or "Custom Uploaded Investigation",
        source_summary=" + ".join(sources) if sources else "Custom Ingestion",
        accounts=accounts,
        txns=deduped_txns,
        acct_types=acct_types,
        victims=victims,
        offramps=offramps,
        account_types_inferred=account_types_inferred,
        parse_errors=parse_errors,
        extracted_complaint=extracted_complaint,
        duplicates_removed=len(duplicate_txn_ids),
        duplicate_txn_ids=duplicate_txn_ids,
        unrecognized_accounts=unrecognized_accounts,
        invalid_account_types=invalid_account_types,
    )

    if not archive:
        return response
    originals: Dict[str, bytes] = {}
    for name, value in (
        ("complaint.txt", req.complaint_text),
        ("transactions.csv", req.transactions_csv_text),
        ("accounts.csv", req.accounts_csv_text),
    ):
        if value:
            originals[name] = value.encode("utf-8")
    if pdf_bytes is not None:
        originals["statement.pdf"] = pdf_bytes
    archive_sources(response.case_id, originals)
    return response


def _mask_upload_response(resp: CustomUploadResponse) -> CustomUploadResponse:
    if resp.top_collector:
        resp.top_collector = mask_account(resp.top_collector)
    if resp.unrecognized_accounts:
        resp.unrecognized_accounts = [mask_account(a) for a in resp.unrecognized_accounts]
    if resp.invalid_account_types:
        resp.invalid_account_types = [
            f"{mask_account(item.split(' (', 1)[0])} ({item.split(' (', 1)[1]}"
            if " (" in item
            else mask_account(item)
            for item in resp.invalid_account_types
        ]
    if resp.extracted_complaint:
        ec = resp.extracted_complaint
        ec.victim_accounts = [mask_account(v) for v in ec.victim_accounts]
        ec.suspect_accounts = [mask_account(s) for s in ec.suspect_accounts]
        ec.phone_numbers = [mask_phone(p) or "" for p in ec.phone_numbers]
        for t in ec.extracted_transactions:
            t.from_account = mask_account(t.from_account)
            t.to_account = mask_account(t.to_account)
    return resp


def _get_preset_files_raw(preset_id: str) -> PresetFilesResponse:
    if preset_id == "demo_case":
        return PresetFilesResponse(
            preset_id="demo_case",
            title="Operation Golden Hour (Canonical Demo)",
            typology="layering",
            accounts_csv=(_SAMPLE_DIR / "accounts.csv").read_text(encoding="utf-8"),
            transactions_csv=(_SAMPLE_DIR / "transactions.csv").read_text(encoding="utf-8"),
            complaint_text=None,
            statement_pdf_base64=None,
        )

    if preset_id in ("pdf_clean_statement", "pdf_noisy_complaint"):
        pdf_name = "statement_demo.pdf" if preset_id == "pdf_clean_statement" else "statement_noisy.pdf"
        pdf_path = _SAMPLE_DIR / pdf_name
        if not pdf_path.exists():
            raise HTTPException(status_code=404, detail=f"Preset PDF {pdf_name} not found")
        pdf_b64 = base64.b64encode(pdf_path.read_bytes()).decode("ascii")
        return PresetFilesResponse(
            preset_id=preset_id,
            title=pdf_name,
            typology="pdf_ingestion" if preset_id == "pdf_clean_statement" else "pdf_plus_complaint",
            accounts_csv=(_SAMPLE_DIR / "accounts.csv").read_text(encoding="utf-8"),
            transactions_csv="",
            complaint_text=(
                SAMPLE_COMPLAINT_1_DIGITAL_ARREST
                if preset_id == "pdf_noisy_complaint"
                else None
            ),
            statement_pdf_base64=pdf_b64,
        )

    cdir = _TEST_CASES_DIR / preset_id
    if not cdir.exists() or not (cdir / "manifest.json").exists():
        raise HTTPException(status_code=404, detail=f"Preset {preset_id!r} not found")
    meta = json.loads((cdir / "manifest.json").read_text(encoding="utf-8"))
    complaint_path = cdir / "complaint.txt"
    return PresetFilesResponse(
        preset_id=preset_id,
        title=meta["title"],
        typology=meta["typology"],
        accounts_csv=(cdir / "accounts.csv").read_text(encoding="utf-8"),
        transactions_csv=(cdir / "transactions.csv").read_text(encoding="utf-8"),
        complaint_text=complaint_path.read_text(encoding="utf-8") if complaint_path.exists() else None,
        statement_pdf_base64=None,
    )


def create_ingestion_router(register_case_fn: Callable[..., Tuple[str, Dict[str, Any]]],
                            *, register_demo_fn: Optional[Callable] = None) -> APIRouter:
    router = APIRouter(tags=["ingestion"])

    @router.get("/cases/presets", response_model=PresetsListResponse)
    def list_presets(user: AuthenticatedUser = Depends(get_current_user)) -> PresetsListResponse:
        presets = _load_preset_catalog()
        if Role(user.role) == Role.VIEWER:
            for p in presets:
                if p.top_collector:
                    p.top_collector = mask_account(p.top_collector)
        return PresetsListResponse(presets=presets)

    @router.get("/cases/presets/{preset_id}/files", response_model=PresetFilesResponse)
    def get_preset_files(
        preset_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> PresetFilesResponse:
        if Role(user.role) == Role.VIEWER:
            raise HTTPException(403, "Viewer role may not download unmasked source files.")
        return _get_preset_files_raw(preset_id)

    @router.post("/cases/presets/{preset_id}/load", response_model=CustomUploadResponse)
    def load_preset_case(
        preset_id: str,
        user: AuthenticatedUser = Depends(require_case_writer),
    ) -> CustomUploadResponse:
        files = _get_preset_files_raw(preset_id)
        req = CustomUploadRequest(
            case_name=files.title,
            accounts_csv_text=files.accounts_csv,
            transactions_csv_text=files.transactions_csv or None,
            statement_pdf_base64=files.statement_pdf_base64,
            complaint_text=files.complaint_text,
            auto_generate_accounts=True,
        )
        register = register_demo_fn if preset_id == "demo_case" and register_demo_fn else register_case_fn
        resp = _ingest_payload(req, partial(register, owner=[user.id, user.username]))
        return _mask_upload_response(resp) if Role(user.role) == Role.VIEWER else resp

    @router.post("/cases/upload", response_model=CustomUploadResponse)
    def upload_custom_case(
        req: CustomUploadRequest,
        user: AuthenticatedUser = Depends(require_case_writer),
    ) -> CustomUploadResponse:
        resp = _ingest_payload(req, partial(register_case_fn, owner=[user.id, user.username]))
        return _mask_upload_response(resp) if Role(user.role) == Role.VIEWER else resp

    @router.post("/cases/generate", response_model=PresetFilesResponse)
    def generate_synthetic_case(
        req: GenerateCaseRequest,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> PresetFilesResponse:
        """Synthesize a reproducible fraud test case on demand across 10 typologies."""
        rng = np.random.default_rng(req.seed)
        base_time = datetime(2025, 3, 1, 10, 0, 0)
        case_num = int(abs(req.seed) % 900) + 100

        generators = {
            "layering": lambda: generate_layering_case(case_num, rng, base_time, req.noise_level),
            "circular": lambda: generate_circular_case(case_num, rng, base_time),
            "fan_in_out": lambda: generate_fan_in_out_case(case_num, rng, base_time),
            "structuring": lambda: generate_structuring_case(case_num, rng, base_time),
            "dormant_activation": lambda: generate_dormant_activation_case(case_num, rng, base_time),
            "upi_collect_scam": lambda: generate_collect_request_scam(case_num, rng, base_time),
            "upi_digital_arrest": lambda: generate_digital_arrest_case(case_num, rng, base_time),
            "upi_mule_vpa_churn": lambda: generate_mule_vpa_churn_case(case_num, rng, base_time),
            "upi_qr_swap": lambda: generate_qr_swap_case(case_num, rng, base_time),
            "upi_refund_fraud": lambda: generate_refund_fraud_case(case_num, rng, base_time),
        }
        gen = generators.get(req.typology)
        if gen is None:
            raise HTTPException(
                status_code=422,
                detail=f"Unknown typology {req.typology!r}. Valid options: {', '.join(sorted(generators))}",
            )

        case = gen()

        acct_buf = io.StringIO()
        aw = csv.writer(acct_buf)
        aw.writerow(["account_id", "account_type"])
        for aid, atype in case.accounts:
            aw.writerow([aid, atype])

        txn_buf = io.StringIO()
        tw = csv.writer(txn_buf)
        tw.writerow(["txn_id", "from_account", "to_account", "amount", "timestamp", "channel"])
        for row in case.transactions:
            tw.writerow(list(row))

        complaint = _KNOWN_COMPLAINT_TEMPLATES.get(req.typology) if req.include_complaint else None
        accounts_csv = acct_buf.getvalue()
        transactions_csv = txn_buf.getvalue()

        loaded_resp: Optional[CustomUploadResponse] = None
        if req.load_immediately and Role(user.role) == Role.VIEWER:
            raise HTTPException(403, "Read-only accounts cannot create cases")
        if req.load_immediately:
            loaded_resp = _ingest_payload(
                CustomUploadRequest(
                    case_name=f"Generated {req.typology} (seed {req.seed})",
                    accounts_csv_text=accounts_csv,
                    transactions_csv_text=transactions_csv,
                    complaint_text=complaint,
                    auto_generate_accounts=True,
                ),
                partial(register_case_fn, owner=[user.id, user.username]),
            )

        if loaded_resp and Role(user.role) == Role.VIEWER:
            loaded_resp = _mask_upload_response(loaded_resp)
        return PresetFilesResponse(
            preset_id=f"gen_{req.typology}_{req.seed}",
            title=f"Generated {req.typology.replace('_', ' ').title()} (Seed {req.seed})",
            typology=req.typology,
            accounts_csv="" if Role(user.role) == Role.VIEWER else accounts_csv,
            transactions_csv="" if Role(user.role) == Role.VIEWER else transactions_csv,
            complaint_text=complaint,
            statement_pdf_base64=None,
            loaded_case=loaded_resp,
        )

    return router
