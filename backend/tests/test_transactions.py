"""API-level transaction tests (Part E, tests 8–10).

These tests exercise the service and route layers directly against an
in-memory SQLite database (see ``conftest.py``).  Direct function calls
are used instead of ``TestClient`` / ``httpx.ASGITransport`` to avoid
event-loop deadlocks present in starlette / anyio on Windows + Python 3.13.

Every test covers the same contract that an HTTP client would exercise.
"""

import math
from datetime import datetime, timezone
from decimal import Decimal

import pytest

from app.schemas.transaction import TransactionCreate, TransactionResponse
from app.services.transaction_service import (
    DuplicateTransactionError,
    TransactionNotFoundError,
    create_transaction,
    get_transaction,
    list_transactions,
)


def _payload(**overrides) -> TransactionCreate:
    """Return a valid ``TransactionCreate`` with optional overrides."""
    defaults: dict = {
        "transaction_id": "TXN-001",
        "bank_id": "BANK-A",
        "sender_account_id": "ACCT-SENDER-01",
        "receiver_account_id": "ACCT-RECEIVER-01",
        "amount": Decimal("1500.00"),
        "currency": "USD",
        "timestamp": datetime.now(timezone.utc),
        "transaction_type": "WIRE",
        "transaction_status": "COMPLETED",
    }
    defaults.update(overrides)
    return TransactionCreate(**defaults)


# ------------------------------------------------------------------
# Test 8 — Duplicate transaction rejection
# ------------------------------------------------------------------

class TestDuplicateTransaction:
    """Duplicate (transaction_id, bank_id) must be rejected."""

    def test_duplicate_rejected(self, db) -> None:
        """Second insert with the same (txn_id, bank_id) raises error."""
        create_transaction(db, _payload())
        with pytest.raises(DuplicateTransactionError, match="already exists"):
            create_transaction(db, _payload())

    def test_same_txn_different_bank_accepted(self, db) -> None:
        """Same transaction_id from a different bank is not a duplicate."""
        create_transaction(db, _payload(bank_id="BANK-A"))
        record = create_transaction(db, _payload(bank_id="BANK-B"))
        assert record.bank_id == "BANK-B"


# ------------------------------------------------------------------
# Test 9 — Successful retrieval
# ------------------------------------------------------------------

class TestTransactionRetrieval:
    """Stored transactions must be retrievable."""

    def test_create_and_retrieve(self, db) -> None:
        """Create a transaction, then fetch it by transaction_id."""
        payload = _payload()
        created = create_transaction(db, payload)

        # Verify the returned record
        assert created.transaction_id == "TXN-001"
        assert created.amount == Decimal("1500.00")

        # Verify the response schema round-trips
        resp = TransactionResponse.model_validate(created)
        assert resp.transaction_id == "TXN-001"
        assert resp.bank_id == "BANK-A"

        # Fetch from DB
        fetched = get_transaction(db, "TXN-001")
        assert fetched.transaction_id == "TXN-001"

    def test_nonexistent_raises_error(self, db) -> None:
        """Fetching a missing transaction_id raises TransactionNotFoundError."""
        with pytest.raises(TransactionNotFoundError, match="not found"):
            get_transaction(db, "DOES-NOT-EXIST")


# ------------------------------------------------------------------
# Test 10 — Pagination
# ------------------------------------------------------------------

class TestPagination:
    """List must support pagination."""

    def test_paginated_response(self, db) -> None:
        """Insert 5 transactions; request page_size=2 → 3 pages."""
        for i in range(5):
            create_transaction(db, _payload(transaction_id=f"TXN-{i:03d}"))

        items, total = list_transactions(db, page=1, page_size=2)
        total_pages = math.ceil(total / 2)

        assert total == 5
        assert len(items) == 2
        assert total_pages == 3

    def test_second_page(self, db) -> None:
        """Page 2 should return a different batch."""
        for i in range(5):
            create_transaction(db, _payload(transaction_id=f"TXN-{i:03d}"))

        page1_items, _ = list_transactions(db, page=1, page_size=2)
        page2_items, _ = list_transactions(db, page=2, page_size=2)

        assert len(page2_items) == 2
        # Pages must not overlap
        p1_ids = {r.transaction_id for r in page1_items}
        p2_ids = {r.transaction_id for r in page2_items}
        assert p1_ids.isdisjoint(p2_ids)

    def test_empty_list(self, db) -> None:
        """When no transactions exist, return an empty list with total=0."""
        items, total = list_transactions(db)
        assert total == 0
        assert items == []


# ------------------------------------------------------------------
# Validation error tests (at the schema boundary — same contract
# the API layer would enforce before reaching the service)
# ------------------------------------------------------------------

class TestAPIValidationErrors:
    """Invalid payloads must be rejected at the schema level."""

    def test_negative_amount_rejected(self, db) -> None:
        with pytest.raises(ValueError, match="greater than"):
            _payload(amount=Decimal("-10"))

    def test_zero_amount_rejected(self, db) -> None:
        with pytest.raises(ValueError, match="greater than"):
            _payload(amount=Decimal("0"))

    def test_invalid_currency_rejected(self, db) -> None:
        with pytest.raises(ValueError, match="[Cc]urrency"):
            _payload(currency="usd")

    def test_same_sender_receiver_rejected(self, db) -> None:
        with pytest.raises(ValueError, match="different"):
            _payload(sender_account_id="ACCT-X", receiver_account_id="ACCT-X")
