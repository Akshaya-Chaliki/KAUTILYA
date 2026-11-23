"""Transaction service — business logic for transaction CRUD.

This module sits between the API layer and the database layer. It
enforces business rules (e.g. duplicate rejection) and translates
database exceptions into domain-specific errors.
"""

import logging
import math
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models.transaction import TransactionRecord
from app.schemas.transaction import TransactionCreate

logger = logging.getLogger(__name__)


# ======================================================================
# Domain exceptions
# ======================================================================


class DuplicateTransactionError(Exception):
    """Raised when a (transaction_id, bank_id) pair already exists."""

    pass


class TransactionNotFoundError(Exception):
    """Raised when a requested transaction does not exist."""

    pass


# ======================================================================
# Service functions
# ======================================================================


def create_transaction(
    db: Session,
    payload: TransactionCreate,
) -> TransactionRecord:
    """Persist a validated transaction.

    Raises:
        DuplicateTransactionError: if the ``(transaction_id, bank_id)``
            pair already exists in the database.
    """
    record = TransactionRecord(
        transaction_id=payload.transaction_id,
        bank_id=payload.bank_id,
        sender_account_id=payload.sender_account_id,
        receiver_account_id=payload.receiver_account_id,
        amount=payload.amount,
        currency=payload.currency,
        timestamp=payload.timestamp,
        transaction_type=payload.transaction_type,
        transaction_status=payload.transaction_status,
        reference_id=payload.reference_id,
    )

    db.add(record)
    try:
        db.commit()
        db.refresh(record)
        logger.info(
            "Stored transaction %s from bank %s (amount=%s %s)",
            payload.transaction_id,
            payload.bank_id,
            payload.amount,
            payload.currency,
        )
    except IntegrityError:
        db.rollback()
        logger.warning(
            "Duplicate transaction rejected: %s / %s",
            payload.transaction_id,
            payload.bank_id,
        )
        raise DuplicateTransactionError(
            f"Transaction '{payload.transaction_id}' already exists "
            f"for bank '{payload.bank_id}'"
        )

    return record


def get_transaction(
    db: Session,
    transaction_id: str,
) -> TransactionRecord:
    """Retrieve a single transaction by its ``transaction_id``.

    Raises:
        TransactionNotFoundError: if no matching record exists.
    """
    record = (
        db.query(TransactionRecord)
        .filter(TransactionRecord.transaction_id == transaction_id)
        .first()
    )
    if record is None:
        raise TransactionNotFoundError(
            f"Transaction '{transaction_id}' not found"
        )
    return record


def list_transactions(
    db: Session,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[TransactionRecord], int]:
    """Return a paginated list of transactions ordered by newest first.

    Returns:
        A tuple of ``(items, total_count)``.
    """
    total: int = db.query(func.count(TransactionRecord.id)).scalar() or 0
    items: list[TransactionRecord] = (
        db.query(TransactionRecord)
        .order_by(TransactionRecord.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    logger.debug(
        "Listed transactions: page=%d size=%d total=%d",
        page, page_size, total,
    )
    return items, total
