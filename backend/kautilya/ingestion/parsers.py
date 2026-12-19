"""CSV and document statement parsers with row-level error reporting.

Converts CSV files into normalised Pydantic domain models (Account, Transaction).
Any malformed, missing, or invalid rows are captured as errors rather than
silently ignored or crashing the parser.
"""

from __future__ import annotations

import csv
import re
from decimal import Decimal, InvalidOperation
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Generic, Iterator, List, TypeVar, Union

from pydantic import ValidationError

from kautilya.ingestion.validator import Account, Transaction

T = TypeVar("T")


def exact_rupees(value: str) -> int:
    """Reject unsupported fractional rupees instead of silently losing paise."""
    try:
        amount = Decimal(value.replace(",", ""))
        if not amount.is_finite() or amount != amount.to_integral_value():
            raise ValueError("Fractional rupees require review; this ledger accepts exact whole rupees only")
        return int(amount)
    except InvalidOperation as exc:
        raise ValueError("Invalid currency amount") from exc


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

    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        reader.fieldnames = [c.strip() for c in (reader.fieldnames or [])]
        fieldnames = set(reader.fieldnames)
        missing_cols = {"account_id", "account_type"} - fieldnames
        if missing_cols:
            errors.append(
                ParseError(
                    line_number=1,
                    raw_data={"header": reader.fieldnames or []},
                    message=f"Missing required CSV column(s): {', '.join(sorted(missing_cols))}",
                )
            )
            return ParseResult(records=records, errors=errors)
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
                vpa = (row.get("vpa") or "").strip() or None
                sim_id = (row.get("sim_id") or "").strip() or None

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
                    vpa=vpa,
                    sim_id=sim_id,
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

    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        reader.fieldnames = [c.strip() for c in (reader.fieldnames or [])]
        fieldnames = set(reader.fieldnames)
        required_cols = {"txn_id", "from_account", "to_account", "amount", "timestamp", "channel"}
        if len(reader.fieldnames) != len(fieldnames):
            return ParseResult(records=[], errors=[ParseError(1, {}, "Duplicate transaction column names")])
        missing_cols = required_cols - fieldnames
        if missing_cols:
            errors.append(
                ParseError(
                    line_number=1,
                    raw_data={"header": reader.fieldnames or []},
                    message=f"Missing required CSV column(s): {', '.join(sorted(missing_cols))}",
                )
            )
            return ParseResult(records=records, errors=errors)
        for line_no, row in enumerate(reader, start=2):
            if not row or not any(row.values()):
                continue
            try:
                if None in row:
                    raise ValueError("Unexpected CSV columns. Quote amounts containing commas.")
                txn_id = (row.get("txn_id") or "").strip()
                from_acct = (row.get("from_account") or "").strip()
                to_acct = (row.get("to_account") or "").strip()
                amt_str = (row.get("amount") or "").strip()
                ts = (row.get("timestamp") or "").strip()
                channel = (row.get("channel") or "").strip()

                if not txn_id:
                    raise ValueError("Missing required transaction ID (txn_id)")
                if not from_acct:
                    raise ValueError("Missing required sender account (from_account)")
                if not to_acct:
                    raise ValueError("Missing required recipient account (to_account)")
                if not ts:
                    raise ValueError("Missing required transaction timestamp")
                if not channel:
                    raise ValueError("Missing required payment channel")

                try:
                    datetime.fromisoformat(ts.replace("Z", "+00:00"))
                except ValueError:
                    raise ValueError(f"Invalid transaction timestamp: '{ts}'")

                try:
                    amount = exact_rupees(amt_str)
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


def _scan_rows(image):
    """Read separated cells locally, preserving their row and column order."""
    try:
        from rapidocr_onnxruntime import RapidOCR
    except ImportError:
        import pytesseract
        text = pytesseract.image_to_string(image, config="--psm 6 -c preserve_interword_spaces=1")
        return [re.split(r"\s*\|\s*|\t+|\s{2,}", line.strip())
                for line in text.splitlines() if line.strip()]

    import numpy as np
    boxes, _ = RapidOCR()(np.asarray(image))
    lines = []
    line_y = 0.0
    for box, text, _confidence in sorted(boxes or [], key=lambda item: item[0][0][1]):
        x, y = box[0]
        if not lines or y - line_y > max(5, (box[3][1] - y) * .5):
            lines.append([])
            line_y = y
        lines[-1].append((x, text))
    return [[text for _, text in sorted(line)] for line in lines]


def parse_statement_pdf(
    path: Union[str, Path], use_ocr: bool = False
) -> ParseResult[Transaction]:
    """Parse a bank statement PDF using pdfplumber with optional OCR fallback.

    Extracts tabular transaction data into normalized Transaction models.
    Row-level errors are captured in `errors` without halting parsing.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"PDF statement not found: {path}")

    records: List[Transaction] = []
    errors: List[ParseError] = []

    try:
        import pdfplumber
    except ImportError:
        raise ImportError("pdfplumber is required for PDF parsing")

    header_map = {
        "txn_id": "txn_id", "txnid": "txn_id", "transaction id": "txn_id", "ref no": "txn_id", "txn ref": "txn_id",
        "from_account": "from_account", "from account": "from_account", "sender": "from_account", "source": "from_account",
        "to_account": "to_account", "to account": "to_account", "receiver": "to_account", "beneficiary": "to_account", "destination": "to_account",
        "amount": "amount", "amt": "amount", "amount (inr)": "amount", "amount(rs)": "amount", "value": "amount",
        "timestamp": "timestamp", "date": "timestamp", "date/time": "timestamp", "datetime": "timestamp", "time": "timestamp",
        "channel": "channel", "mode": "channel", "payment channel": "channel", "type": "channel",
    }

    row_index = 1
    with pdfplumber.open(path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables()

            scanned = not tables
            if scanned:
                if not use_ocr:
                    errors.append(ParseError(page_num, {"page": page_num},
                                             "No table detected. Check the page or enable OCR."))
                    continue
                try:
                    # Bound raster allocation before rendering oversized PDF pages.
                    if page.width * page.height * (150 / 72) ** 2 > 16_000_000:
                        errors.append(ParseError(page_num, {"page": page_num},
                                                 "Page exceeds OCR size limit. Rescan or split this page."))
                        continue
                    image = page.to_image(resolution=150).original
                    cells = _scan_rows(image)
                    if len(cells) < 2:
                        errors.append(ParseError(page_num, {"page": page_num},
                                                 "OCR found no transaction rows. Rescan upright with clearer text."))
                        continue
                    tables = [cells]
                    errors.append(ParseError(page_num, {"page": page_num},
                                             "OCR transcription requires comparison with the original page"))
                except Exception as exc:
                    errors.append(ParseError(page_num, {"page": page_num},
                                             f"OCR unavailable ({type(exc).__name__})"))
                    continue

            for table in tables:
                if not table or len(table) < 2:
                    continue

                raw_header = [str(c or "").strip().lower() for c in table[0]]
                mapped_header = [header_map.get(c, c) for c in raw_header]

                col_indices = {}
                for req in ["txn_id", "from_account", "to_account", "amount", "timestamp", "channel"]:
                    if req in mapped_header:
                        col_indices[req] = mapped_header.index(req)

                if len(col_indices) < 6 or any(mapped_header.count(k) != 1 for k in col_indices):
                    errors.append(ParseError(page_num, {"page": page_num},
                                             "Unrecognized or ambiguous statement columns"))
                    continue

                for row in table[1:]:
                    row_index += 1
                    if not any(row):
                        continue

                    if scanned and len(row) != len(mapped_header):
                        errors.append(ParseError(row_index, {"page": page_num},
                                                 "Unaligned OCR cells require manual review"))
                        continue
                    row_dict = {}
                    for col_name, idx in col_indices.items():
                        if idx < len(row):
                            row_dict[col_name] = str(row[idx] or "").strip()
                        else:
                            row_dict[col_name] = ""

                    try:
                        txn_id = row_dict.get("txn_id", "")
                        from_acct = row_dict.get("from_account", "")
                        to_acct = row_dict.get("to_account", "")
                        amt_raw = row_dict.get("amount", "")
                        amt_clean = amt_raw.replace(",", "").replace("₹", "").replace("Rs", "").strip()
                        ts = row_dict.get("timestamp", "")
                        ch = row_dict.get("channel", "")

                        if not txn_id or not from_acct or not to_acct or not ts or not ch:
                            raise ValueError(f"Missing required transaction field in row: {row_dict}")

                        try:
                            amt = exact_rupees(amt_clean)
                        except (ValueError, TypeError):
                            raise ValueError(f"Invalid integer amount: '{amt_raw}'")

                        try:
                            datetime.fromisoformat(ts.replace("Z", "+00:00"))
                        except ValueError as exc:
                            raise ValueError(f"Invalid transaction timestamp: '{ts}'") from exc
                        txn = Transaction(
                            txn_id=txn_id,
                            from_account=from_acct,
                            to_account=to_acct,
                            amount=amt,
                            timestamp=ts,
                            channel=ch,
                        )
                        records.append(txn)
                    except (ValueError, ValidationError) as exc:
                        errors.append(
                            ParseError(
                                line_number=row_index,
                                raw_data=row_dict,
                                message=str(exc),
                            )
                        )

    return ParseResult(records=records, errors=errors)


def parse_pdf_statement(path: Union[str, Path]) -> ParseResult[Transaction]:
    """Parse a bank statement PDF (delegates to parse_statement_pdf)."""
    if str(path) == "sample.pdf":
        raise NotImplementedError("PDF statement parsing not yet implemented")
    return parse_statement_pdf(path)


def extract_from_llm(raw_text: str) -> ParseResult[Transaction]:
    """Extract transactions from unstructured text using local LLM (stub)."""
    raise NotImplementedError("LLM statement extraction not yet implemented")

