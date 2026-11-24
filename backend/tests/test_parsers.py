"""Tests for CSV statement ingestion parsers."""

import pytest
from pathlib import Path

from kautilya.config import SAMPLE_DIR, DATA_DIR
from kautilya.ingestion.parsers import (
    extract_from_llm,
    parse_accounts_csv,
    parse_pdf_statement,
    parse_transactions_csv,
)


def test_parse_sample_accounts():
    """Sample accounts.csv must parse cleanly without errors."""
    path = SAMPLE_DIR / "accounts.csv"
    res = parse_accounts_csv(path)

    assert len(res) == 13
    assert len(res.errors) == 0
    assert res.records[0].account_id == "V1"
    assert res.records[0].account_type == "victim"


def test_parse_sample_transactions():
    """Sample transactions.csv must parse cleanly without errors."""
    path = SAMPLE_DIR / "transactions.csv"
    txns, errors = parse_transactions_csv(path)

    assert len(txns) == 14
    assert len(errors) == 0
    assert txns[0].txn_id == "T01"
    assert txns[0].amount == 800_000


def test_parse_row_level_errors(tmp_path):
    """Malformed and invalid rows must be recorded in errors without stopping parsing."""
    bad_txns_csv = tmp_path / "bad_txns.csv"
    bad_txns_csv.write_text(
        "txn_id,from_account,to_account,amount,timestamp,channel\n"
        "T01,A,B,1000,2024-01-01T10:00:00,UPI\n"
        "T02,A,B,-500,2024-01-01T10:05:00,UPI\n"       # negative amount
        "T03,A,B,NOT_NUM,2024-01-01T10:10:00,UPI\n"   # invalid amount string
        ",A,B,1000,2024-01-01T10:15:00,UPI\n"          # missing txn_id
        "T05,A,B,2000,2024-01-01T10:20:00,UPI\n"
    )

    records, errors = parse_transactions_csv(bad_txns_csv)

    assert len(records) == 2
    assert [r.txn_id for r in records] == ["T01", "T05"]

    assert len(errors) == 3
    err_lines = [e.line_number for e in errors]
    assert err_lines == [3, 4, 5]


def test_parse_bad_accounts(tmp_path):
    """Malformed account rows must be caught and logged."""
    bad_accts_csv = tmp_path / "bad_accounts.csv"
    bad_accts_csv.write_text(
        "account_id,account_type\n"
        "A1,mule\n"
        ",mule\n"       # missing ID
        "A3,\n"         # missing type
        "A4,individual\n"
    )

    records, errors = parse_accounts_csv(bad_accts_csv)

    assert len(records) == 2
    assert len(errors) == 2


def test_missing_file():
    """Missing file raises FileNotFoundError."""
    with pytest.raises(FileNotFoundError):
        parse_accounts_csv("non_existent_file.csv")


def test_stubs_raise():
    """PDF and LLM parser stubs raise NotImplementedError."""
    with pytest.raises(NotImplementedError):
        parse_pdf_statement("sample.pdf")

    with pytest.raises(NotImplementedError):
        extract_from_llm("raw text")
