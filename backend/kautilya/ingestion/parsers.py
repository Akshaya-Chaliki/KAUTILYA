"""CSV and document statement parsers with row-level error reporting.

Converts CSV files into normalised Pydantic domain models (Account, Transaction).
Any malformed, missing, or invalid rows are captured as errors rather than
silently ignored or crashing the parser.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Generic, Iterator, List, Tuple, TypeVar, Union

from pydantic import ValidationError

from kautilya.ingestion.validator import Account, Transaction

T = TypeVar("T")


@dataclass
class ParseError:
    """Row-level validation or format error."""

    line_number: int
    raw_data: Dict[str, Any]
    message: str


@dataclass
class ParseResult(Generic[T]):
    """Result of parsing containing successful records and row-level errors."""

    records: List[T]
    errors: List[ParseError]

    @property
    def items(self) -> List[T]:
        """Alias for records."""
        return self.records

    def __iter__(self) -> Iterator[Union[List[T], List[ParseError]]]:
        """Support tuple unpacking: ``records, errors = parse_...()``."""
        return iter((self.records, self.errors))

    def __len__(self) -> int:
        return len(self.records)


def parse_accounts_csv(path: Union[str, Path]) -> ParseResult[Account]:
    """Parse an accounts CSV into Pydantic Account models with row-level error reporting.

    Expected columns: ``account_id``, ``account_type``.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Accounts CSV not found: {path}")

    records: List[Account] = []
    errors: List[ParseError] = []

    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for line_no, row in enumerate(reader, start=2):
            if not row or not any(row.values()):
                continue  # skip completely blank rows
            try:
                acct_id = (row.get("account_id") or "").strip()
                acct_type = (row.get("account_type") or "").strip()
                if not acct_id:
                    raise ValueError("account_id is required")
                if not acct_type:
                    raise ValueError("account_type is required")

                phone = (row.get("phone") or "").strip() or None
                device_id = (row.get("device_id") or "").strip() or None
                ip = (row.get("ip") or "").strip() or None
                address = (row.get("address") or "").strip() or None
                director = (row.get("director") or "").strip() or None
                inc_date = (row.get("incorporation_date") or "").strip() or None
                turnover_raw = (row.get("declared_turnover") or "").strip()
                turnover = int(turnover_raw) if turnover_raw else None

                acct = Account(
                    account_id=acct_id,
                    account_type=acct_type,
                    phone=phone,
                    device_id=device_id,
                    ip=ip,
                    address=address,
                    director=director,
                    incorporation_date=inc_date,
                    declared_turnover=turnover,
                )
                records.append(acct)
            except (ValueError, ValidationError) as exc:
                errors.append(
                    ParseError(
                        line_number=line_no,
                        raw_data=dict(row),
                        message=str(exc),
                    )
                )

    return ParseResult(records=records, errors=errors)


def parse_transactions_csv(path: Union[str, Path]) -> ParseResult[Transaction]:
    """Parse a transactions CSV into Pydantic Transaction models with row-level error reporting.

    Expected columns: ``txn_id``, ``from_account``, ``to_account``, ``amount``, ``timestamp``, ``channel``.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Transactions CSV not found: {path}")

    records: List[Transaction] = []
    errors: List[ParseError] = []

    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for line_no, row in enumerate(reader, start=2):
            if not row or not any(row.values()):
                continue
            try:
                txn_id = (row.get("txn_id") or "").strip()
                from_acct = (row.get("from_account") or "").strip()
                to_acct = (row.get("to_account") or "").strip()
                amt_str = (row.get("amount") or "").strip()
                ts = (row.get("timestamp") or "").strip()
                channel = (row.get("channel") or "").strip()

                if not txn_id or not from_acct or not to_acct or not ts or not channel:
                    raise ValueError("Missing required transaction field")

                try:
                    amount = int(float(amt_str)) if "." in amt_str else int(amt_str)
                except (ValueError, TypeError):
                    raise ValueError(f"Invalid integer amount: '{amt_str}'")

                txn = Transaction(
                    txn_id=txn_id,
                    from_account=from_acct,
                    to_account=to_acct,
                    amount=amount,
                    timestamp=ts,
                    channel=channel,
                )
                records.append(txn)
            except (ValueError, ValidationError) as exc:
                errors.append(
                    ParseError(
                        line_number=line_no,
                        raw_data=dict(row),
                        message=str(exc),
                    )
                )

    return ParseResult(records=records, errors=errors)


def parse_pdf_statement(path: Union[str, Path]) -> ParseResult[Transaction]:
    """Parse a bank statement PDF (stub for future optical/layout extraction)."""
    raise NotImplementedError("PDF statement parsing not yet implemented")


def extract_from_llm(raw_text: str) -> ParseResult[Transaction]:
    """Extract transactions from unstructured text using local LLM (stub)."""
    raise NotImplementedError("LLM statement extraction not yet implemented")
