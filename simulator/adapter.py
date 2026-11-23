"""Adapter: SimBank format → Kautilya canonical schema.

Validates every source field, converts monetary values to ``Decimal``,
normalises timestamps to IST (Asia/Kolkata, UTC+05:30), and maps
channel / status codes to Kautilya's vocabulary.

The adapter **never** silently invents missing financial values.
If a source record is invalid, an ``AdapterError`` is raised.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from simulator.bank_format import SimBankTransaction
from app.schemas.transaction import TransactionCreate

logger = logging.getLogger(__name__)

# Indian Standard Time (UTC+05:30)
IST = timezone(timedelta(hours=5, minutes=30))

# SimBank status code → Kautilya canonical status
STATUS_MAP: dict[str, str] = {
    "S": "COMPLETED",
    "F": "FAILED",
    "P": "PENDING",
}

VALID_CHANNELS: frozenset[str] = frozenset({"UPI", "IMPS", "NEFT", "RTGS"})


class AdapterError(Exception):
    """Raised when a source record cannot be converted to canonical form."""

    pass


def adapt(txn: SimBankTransaction) -> TransactionCreate:
    """Convert a single SimBank transaction to Kautilya's canonical schema.

    Raises:
        AdapterError: when any required field is missing, malformed, or
            violates a business rule.
    """
    errors: list[str] = []

    # --- identity fields ---
    if not txn.txn_ref or not txn.txn_ref.strip():
        errors.append("txn_ref is empty")
    if not txn.bank_code or not txn.bank_code.strip():
        errors.append("bank_code is empty")

    # --- account fields ---
    if not txn.debit_ac or not txn.debit_ac.strip():
        errors.append("debit_ac (sender) is empty")
    if not txn.credit_ac or not txn.credit_ac.strip():
        errors.append("credit_ac (receiver) is empty")
    if txn.debit_ac and txn.credit_ac and txn.debit_ac == txn.credit_ac:
        errors.append("debit_ac and credit_ac must differ")

    # --- channel / status ---
    if txn.channel not in VALID_CHANNELS:
        errors.append(f"Unknown channel: '{txn.channel}'")
    if txn.txn_status not in STATUS_MAP:
        errors.append(f"Unknown status code: '{txn.txn_status}'")

    # --- amount (float → Decimal, safely) ---
    amount: Decimal | None = None
    try:
        amount = Decimal(str(txn.txn_amt))
        if amount <= 0:
            errors.append(f"txn_amt must be > 0, got {txn.txn_amt}")
    except (InvalidOperation, ValueError, TypeError):
        errors.append(f"Invalid txn_amt: {txn.txn_amt!r}")

    # --- timestamp (string → timezone-aware datetime) ---
    dt: datetime | None = None
    try:
        dt = datetime.strptime(txn.txn_time, "%Y-%m-%d %H:%M:%S")  # noqa: DTZ007
        # SimBank timestamps are implicitly IST
        dt = dt.replace(tzinfo=IST)
    except (ValueError, TypeError):
        errors.append(f"Invalid txn_time: {txn.txn_time!r}")

    if errors:
        msg = f"Cannot adapt '{txn.txn_ref}': {'; '.join(errors)}"
        logger.warning(msg)
        raise AdapterError(msg)

    return TransactionCreate(
        transaction_id=txn.txn_ref.strip(),
        bank_id=txn.bank_code.strip(),
        sender_account_id=txn.debit_ac.strip(),
        receiver_account_id=txn.credit_ac.strip(),
        amount=amount,  # type: ignore[arg-type]
        currency="INR",
        timestamp=dt,  # type: ignore[arg-type]
        transaction_type=txn.channel,
        transaction_status=STATUS_MAP[txn.txn_status],
        reference_id=txn.remarks,
    )


def adapt_batch(
    transactions: list[SimBankTransaction],
) -> tuple[list[TransactionCreate], list[tuple[SimBankTransaction, str]]]:
    """Adapt a batch of SimBank transactions.

    Returns:
        A tuple of ``(adapted, rejected)`` where *rejected* contains
        ``(original_txn, error_message)`` pairs.
    """
    adapted: list[TransactionCreate] = []
    rejected: list[tuple[SimBankTransaction, str]] = []

    for txn in transactions:
        try:
            adapted.append(adapt(txn))
        except AdapterError as exc:
            rejected.append((txn, str(exc)))

    return adapted, rejected
