"""Regex and rule-based extraction from English complaint text into structured schemas.

Handles Indian numbering formats (e.g. 8,00,000, 7.5 lakh, Rs./INR), account numbers,
dates, times, and channels, flagging unclear or ambiguous fields for human review.
"""

from __future__ import annotations

import re
from decimal import Decimal
from kautilya.ingestion.parsers import exact_rupees
from typing import List, Optional
from pydantic import BaseModel, Field


# ── Strict Pydantic Schemas ──────────────────────────────────────────


class ExtractedTransaction(BaseModel):
    """Transaction extracted from complaint narrative."""

    from_account: Optional[str] = None
    to_account: Optional[str] = None
    amount: Optional[int] = None  # Integer rupees
    timestamp: Optional[str] = None  # ISO format or normalized string
    channel: Optional[str] = None
    flagged_for_human: bool = False
    unclear_fields: List[str] = Field(default_factory=list)


class ComplaintExtraction(BaseModel):
    """Structured extraction result from an unformatted victim complaint."""

    complaint_id: Optional[str] = None
    victim_name: Optional[str] = None
    victim_account: Optional[str] = None
    suspect_accounts: List[str] = Field(default_factory=list)
    suspect_phones: List[str] = Field(default_factory=list)
    transactions: List[ExtractedTransaction] = Field(default_factory=list)
    total_amount_claimed: Optional[int] = None
    incident_date: Optional[str] = None
    flagged_for_human: List[str] = Field(default_factory=list)
    raw_text: str = ""


# ── Indian Amount Parser ─────────────────────────────────────────────


def parse_indian_amount(val_str: str) -> Optional[int]:
    """Parse Indian currency representations into exact integer rupees.

    Supports:
    - Standard commas: '8,00,000', '12,50,000', '1,00,000'
    - Currency prefixes: 'Rs. 8,00,000', 'INR 750000', '₹ 6,00,000'
    - Word multipliers: '8 lakh', '8.5 lakhs', '1.2 crore', '50k', '25 thousand'
    """
    if not val_str:
        return None

    cleaned = val_str.strip().lower()
    cleaned = re.sub(r"[₹]|rs\.?|inr|/-", "", cleaned).strip()

    # 1. Crore multiplier (1 Crore = 10,000,000)
    cr_match = re.search(r"([\d\.]+)\s*(?:crores?|cr)\b", cleaned)
    if cr_match:
        try:
            return exact_rupees(str(Decimal(cr_match.group(1)) * 10_000_000))
        except ValueError:
            pass

    # 2. Lakh multiplier (1 Lakh = 100,000)
    lakh_match = re.search(r"([\d\.]+)\s*(?:lakhs?|lacs?)\b", cleaned)
    if lakh_match:
        try:
            return exact_rupees(str(Decimal(lakh_match.group(1)) * 100_000))
        except ValueError:
            pass

    # 3. Thousand / k multiplier (1k = 1,000)
    k_match = re.search(r"([\d\.]+)\s*(?:thousand|k)\b", cleaned)
    if k_match:
        try:
            return exact_rupees(str(Decimal(k_match.group(1)) * 1_000))
        except ValueError:
            pass

    # 4. Standard comma-separated or plain integer
    num_str = re.sub(r"[^\d.]", "", cleaned)
    if num_str:
        try:
            return exact_rupees(num_str)
        except ValueError:
            return None

    return None


# ── Rule-Based Extractor ─────────────────────────────────────────────


def extract_from_complaint(text: str, complaint_id: Optional[str] = None) -> ComplaintExtraction:
    """Extract accounts, amounts, dates, channels from English complaint narrative."""
    complaint_text = text.strip()
    flagged: List[str] = []

    # 1. Extract Accounts
    # Patterns for account IDs like 'V1', 'A1', 'CO_X', or 8-18 digit account numbers
    account_matches: List[str] = []
    acct_pattern = re.compile(
        r"(?:(?:a/c|account|acc|acct)(?:\s*(?:no\.?|number|#))?[:\s]+([a-zA-Z0-9_-]{2,20}))|"
        r"\b([VA]\d|CO_[XY]|OFFRAMP|Z)\b",
        re.IGNORECASE,
    )
    for m in acct_pattern.finditer(complaint_text):
        val = m.group(1) or m.group(2)
        if val and val.upper() not in [a.upper() for a in account_matches]:
            account_matches.append(val.strip())

    # Distinguish victim from suspects
    victim_acct = None
    suspect_accts = []

    victim_pattern = re.search(
        r"(?:my\s+(?:bank\s+)?account\s*(?:no\.?|number)?[:\s]*|from\s+account\s+)([a-zA-Z0-9_-]{2,20})",
        complaint_text,
        re.IGNORECASE,
    )
    if victim_pattern:
        victim_acct = victim_pattern.group(1).strip()
    elif account_matches:
        victim_acct = account_matches[0]

    for a in account_matches:
        if victim_acct and a.upper() != victim_acct.upper():
            suspect_accts.append(a)

    # 2. Extract Phone numbers
    phone_pattern = re.compile(r"(?:\+91[\-\s]?)?[6-9]\d{9}\b")
    phones = [p.strip() for p in phone_pattern.findall(complaint_text)]

    # 3. Extract Amounts
    amt_pattern = re.compile(
        r"(?:(?:Rs\.?|INR|₹)\s*[\d,]+(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|crores?|cr|thousand|k))?)|"
        r"(?:[\d,]+(?:\.\d+)?\s*(?:lakhs?|lacs?|crores?|cr)\b)",
        re.IGNORECASE,
    )
    raw_amts = amt_pattern.findall(complaint_text)
    extracted_amts: List[int] = []
    for ra in raw_amts:
        parsed = parse_indian_amount(ra)
        if parsed and parsed > 0 and parsed not in extracted_amts:
            extracted_amts.append(parsed)

    # 4. Extract Channels
    channel_pattern = re.compile(r"\b(UPI|IMPS|NEFT|RTGS|NetBanking|ATM)\b", re.IGNORECASE)
    channels_found = list(set([c.upper() for c in channel_pattern.findall(complaint_text)]))
    primary_channel = channels_found[0] if len(channels_found) == 1 else None

    # 5. Extract Dates & Times
    iso_date_pattern = re.search(r"\b(\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?)\b", complaint_text)

    ts_str = None
    if iso_date_pattern:
        ts_str = iso_date_pattern.group(1).replace(" ", "T")

    # 6. Build Extracted Transactions
    transactions: List[ExtractedTransaction] = []
    if extracted_amts and suspect_accts:
        for idx, amt in enumerate(extracted_amts):
            dest = suspect_accts[idx] if idx < len(suspect_accts) else suspect_accts[0]
            transactions.append(
                ExtractedTransaction(
                    from_account=victim_acct,
                    to_account=dest,
                    amount=amt,
                    timestamp=ts_str,
                    channel=primary_channel,
                )
            )
    elif extracted_amts:
        for amt in extracted_amts:
            transactions.append(
                ExtractedTransaction(
                    from_account=victim_acct,
                    to_account=None,
                    amount=amt,
                    timestamp=ts_str,
                    channel=primary_channel,
                    flagged_for_human=True,
                    unclear_fields=["to_account"],
                )
            )
            flagged.append(f"Amount Rs {amt:,} found without clear beneficiary account")

    if not victim_acct:
        flagged.append("Victim account number unclear or unstated in narrative")
    if not suspect_accts:
        flagged.append("Suspect beneficiary account numbers not clearly identified")
    if not extracted_amts:
        flagged.append("No valid currency transaction amount found")

    for txn in transactions:
        for name in ("from_account", "to_account", "timestamp", "channel"):
            if getattr(txn, name) is None and name not in txn.unclear_fields:
                txn.unclear_fields.append(name)
        txn.flagged_for_human = bool(txn.unclear_fields)
    if any(t.flagged_for_human for t in transactions):
        flagged.append("Review missing or ambiguous transaction fields before importing evidence")
    total_amt = sum(extracted_amts) if extracted_amts else None

    return ComplaintExtraction(
        complaint_id=complaint_id,
        victim_name="Complainant" if victim_acct else None,
        victim_account=victim_acct,
        suspect_accounts=suspect_accts,
        suspect_phones=phones,
        transactions=transactions,
        total_amount_claimed=total_amt,
        incident_date=ts_str,
        flagged_for_human=flagged,
        raw_text=complaint_text,
    )


# ── LLM Hook (Dec 18 Roadmap) ────────────────────────────────────────


def extract_complaint_llm(raw_text: str) -> ComplaintExtraction:
    """Extract structured complaint entities using a local LLM second pass.

    TODO (Dec 18): Integrate local Mistral-7B via Ollama for multi-lingual
    narratives, Hindi/Hinglish statements, and complex cross-jurisdictional stories.
    """
    raise NotImplementedError(
        "LLM second-pass extraction hook scheduled for Dec 18 on-premise Ollama integration"
    )


# ── 3 Sample English Complaints ──────────────────────────────────────


SAMPLE_COMPLAINT_1_DIGITAL_ARREST = """
Subject: Cyber Fraud Complaint regarding unauthorized transfer
I, Rajesh Verma, holder of savings account V1, was victim of a digital arrest scam on 2024-01-01.
Fraudsters posing as CBI officers called me from +919876543210 and coerced me into transferring
Rs. 8,00,000 (Eight Lakh Rupees) from my account V1 to beneficiary account A1 via UPI at 10:05 AM.
Kindly freeze the recipient account A1 immediately and help recover my hard-earned funds.
"""

SAMPLE_COMPLAINT_2_TASK_FRAUD = """
Complaint against Online Telegram Part-time Job Scam:
I transferred money in multiple tranches. From my account V2, I was asked to transfer Rs. 7,50,000
to account A1 via IMPS on 2024-01-01 at 10:05 AM as a security deposit for crypto rating tasks.
Total amount lost is INR 7,50,000. Beneficiary account is A1.
"""

SAMPLE_COMPLAINT_3_AMBIGUOUS_SMS = """
Sir, someone sent me an SMS saying my electricity would be disconnected. I called +919812345678 and
they made me install an app. Around 10k or maybe 1 lakh was debited, but my statement is unclear.
The debit went to some unknown account ending in 99. Please check what happened.
"""
