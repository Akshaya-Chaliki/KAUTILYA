"""Tests for PDF statement ingestion, OCR fallback, and complaint text extraction."""

from pathlib import Path
import pytest

from kautilya.config import SAMPLE_DIR
from kautilya.ingestion.extractor import (
    ComplaintExtraction,
    SAMPLE_COMPLAINT_1_DIGITAL_ARREST,
    SAMPLE_COMPLAINT_2_TASK_FRAUD,
    SAMPLE_COMPLAINT_3_AMBIGUOUS_SMS,
    extract_complaint_llm,
    extract_from_complaint,
    parse_indian_amount,
)
from kautilya.ingestion.parsers import (
    parse_accounts_csv,
    parse_statement_pdf,
    parse_transactions_csv,
)
from kautilya.pipeline import run_case


# ── PDF Statement Parsing ────────────────────────────────────────────────


def test_parse_statement_pdf_roundtrip():
    """PDF parsing of statement_demo.pdf must match source transactions.csv exactly."""
    pdf_path = SAMPLE_DIR / "statement_demo.pdf"
    csv_path = SAMPLE_DIR / "transactions.csv"

    pdf_res = parse_statement_pdf(pdf_path)
    csv_txns, csv_errors = parse_transactions_csv(csv_path)

    assert len(pdf_res.errors) == 0
    assert len(pdf_res.records) == len(csv_txns) == 14

    for p_txn, c_txn in zip(pdf_res.records, csv_txns):
        assert p_txn.txn_id == c_txn.txn_id
        assert p_txn.from_account == c_txn.from_account
        assert p_txn.to_account == c_txn.to_account
        assert p_txn.amount == c_txn.amount
        assert p_txn.channel == c_txn.channel


def test_parse_statement_pdf_noisy_row_level_errors():
    """Noisy PDF statement with malformed rows must capture row-level errors without halting."""
    noisy_pdf_path = SAMPLE_DIR / "statement_noisy.pdf"
    res = parse_statement_pdf(noisy_pdf_path)

    assert len(res.records) == 14  # 14 valid rows
    assert len(res.errors) >= 2    # Malformed rows caught

    err_msgs = " ".join(e.message for e in res.errors)
    assert "Invalid integer amount" in err_msgs or "Missing required" in err_msgs


def test_ocr_cleanly_handled():
    """Calling parse_statement_pdf with use_ocr=True handles OCR cleanly without crashing."""
    pdf_path = SAMPLE_DIR / "statement_demo.pdf"
    res = parse_statement_pdf(pdf_path, use_ocr=True)
    assert len(res.records) == 14


# ── Indian Amount Extraction ─────────────────────────────────────────────


def test_parse_indian_amounts():
    """Indian currency representations must parse into exact integer rupees."""
    assert parse_indian_amount("8,00,000") == 800_000
    assert parse_indian_amount("Rs. 7,50,000/-") == 750_000
    assert parse_indian_amount("INR 12,50,000") == 1_250_000
    assert parse_indian_amount("₹ 600000") == 600_000
    assert parse_indian_amount("8 lakh") == 800_000
    assert parse_indian_amount("8.5 lakhs") == 850_000
    assert parse_indian_amount("1.2 crore") == 12_000_000
    assert parse_indian_amount("50k") == 50_000
    assert parse_indian_amount("25 thousand") == 25_000
    assert parse_indian_amount("") is None
    assert parse_indian_amount("invalid") is None


# ── Complaint Narrative Extraction ───────────────────────────────────────


def test_extract_complaint_digital_arrest():
    """Extractor must parse digital arrest narrative into structured ComplaintExtraction."""
    res = extract_from_complaint(SAMPLE_COMPLAINT_1_DIGITAL_ARREST, complaint_id="CMP_001")

    assert res.complaint_id == "CMP_001"
    assert res.victim_account == "V1"
    assert "A1" in res.suspect_accounts
    assert "+919876543210" in res.suspect_phones
    assert res.total_amount_claimed == 800_000
    assert len(res.transactions) == 1

    t0 = res.transactions[0]
    assert t0.from_account == "V1"
    assert t0.to_account == "A1"
    assert t0.amount == 800_000
    assert t0.channel == "UPI"


def test_extract_complaint_task_scam():
    """Extractor must parse part-time task scam narrative."""
    res = extract_from_complaint(SAMPLE_COMPLAINT_2_TASK_FRAUD, complaint_id="CMP_002")

    assert res.victim_account == "V2"
    assert "A1" in res.suspect_accounts
    assert res.total_amount_claimed == 750_000
    assert len(res.transactions) == 1
    assert res.transactions[0].channel == "IMPS"


def test_extract_complaint_ambiguous_sms_flags_human():
    """Ambiguous complaint narratives must flag unclear fields for human review."""
    res = extract_from_complaint(SAMPLE_COMPLAINT_3_AMBIGUOUS_SMS, complaint_id="CMP_003")

    assert len(res.flagged_for_human) > 0
    # Phone was extracted
    assert "+919812345678" in res.suspect_phones
    # Unclear recipient was flagged
    assert any("unclear" in f.lower() or "without clear" in f.lower() for f in res.flagged_for_human)


def test_extract_complaint_llm_stub():
    """LLM second-pass extraction hook raises NotImplementedError for Dec 18 roadmap."""
    with pytest.raises(NotImplementedError) as exc_info:
        extract_complaint_llm("test narrative")
    assert "Dec 18" in str(exc_info.value)


# ── GATE: Demo Case Runs from PDF + Complaint ────────────────────────────


def test_gate_demo_case_runs_from_pdf_and_complaint():
    """GATE: Full demo case runs end-to-end from PDF statement + complaint text into scored case."""
    # 1. Parse statement PDF
    pdf_path = SAMPLE_DIR / "statement_demo.pdf"
    pdf_res = parse_statement_pdf(pdf_path)
    assert len(pdf_res.records) == 14

    # 2. Extract complaint text to confirm victim & initial transfer
    cmp_res = extract_from_complaint(SAMPLE_COMPLAINT_1_DIGITAL_ARREST)
    assert cmp_res.victim_account == "V1"
    assert cmp_res.transactions[0].amount == 800_000

    # 3. Load accounts
    accts_res = parse_accounts_csv(SAMPLE_DIR / "accounts.csv")
    assert len(accts_res.records) == 13
    acct_types = {a.account_id: a.account_type for a in accts_res.records}

    # 4. Run pipeline
    result = run_case(pdf_res.records, acct_types)

    # 5. Verify case scoring & recovery
    assert result["validation"].conserved is True
    assert result["graph"]["top_collector"] == "Z"

    # Mule A1 scored
    from kautilya.ingestion.parsers import parse_transactions_csv
    ledger, _ = parse_transactions_csv(SAMPLE_DIR / "transactions.csv")
    assert result["scoring_mode"] == "hybrid"
    assert result["scores"] == pytest.approx(run_case(ledger, acct_types)["scores"])

    # Recovery freeze list prioritized
    fl_accounts = [item.account_id for item in result["freeze_list"]]
    assert len(fl_accounts) == 6
    assert set(fl_accounts) == {"Z", "CO_Y", "CO_X", "A1", "A3", "A4"}
    assert result["recovery"].total_recoverable == 1_300_000
