"""Transaction API routes.

Endpoints
~~~~~~~~~
- ``POST /api/v1/transactions`` — ingest a new transaction.
- ``GET  /api/v1/transactions/{transaction_id}`` — retrieve one transaction.
- ``GET  /api/v1/transactions`` — list transactions (paginated).
"""

import logging
import math

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.schemas.transaction import (
    TransactionCreate,
    TransactionListResponse,
    TransactionResponse,
)
from app.services.transaction_service import (
    DuplicateTransactionError,
    TransactionNotFoundError,
    create_transaction,
    get_transaction,
    list_transactions,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.post(
    "",
    response_model=TransactionResponse,
    status_code=201,
    summary="Ingest a bank transaction",
    description=(
        "Accept a normalized transaction payload from a bank (or adapter), "
        "validate it, and persist it to the database."
    ),
    responses={
        409: {"description": "Duplicate transaction (same transaction_id + bank_id)"},
        422: {"description": "Validation error — invalid or missing fields"},
    },
)
def ingest_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
) -> TransactionResponse:
    """Validate and store a new transaction."""
    try:
        record = create_transaction(db, payload)
    except DuplicateTransactionError as exc:
        logger.warning("Duplicate rejected: %s", exc)
        raise HTTPException(status_code=409, detail=str(exc))

    return TransactionResponse.model_validate(record)


@router.get(
    "/{transaction_id}",
    response_model=TransactionResponse,
    summary="Retrieve a transaction by ID",
    description="Look up a single transaction by its bank-assigned transaction_id.",
    responses={404: {"description": "Transaction not found"}},
)
def retrieve_transaction(
    transaction_id: str,
    db: Session = Depends(get_db),
) -> TransactionResponse:
    """Return a single transaction or 404."""
    try:
        record = get_transaction(db, transaction_id)
    except TransactionNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    return TransactionResponse.model_validate(record)


@router.get(
    "",
    response_model=TransactionListResponse,
    summary="List transactions (paginated)",
    description=(
        "Return a paginated list of all ingested transactions, "
        "ordered by newest first."
    ),
)
def list_all_transactions(
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    page_size: int = Query(
        settings.PAGE_SIZE_DEFAULT,
        ge=1,
        le=settings.PAGE_SIZE_MAX,
        description="Number of items per page",
    ),
    db: Session = Depends(get_db),
) -> TransactionListResponse:
    """Return paginated transactions."""
    items, total = list_transactions(db, page=page, page_size=page_size)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    return TransactionListResponse(
        items=[TransactionResponse.model_validate(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
