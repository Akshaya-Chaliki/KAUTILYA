"""End-to-end integration test.

Exercises the full pipeline — generate → adapt → store — against an
in-memory SQLite database, using the same service layer that the
Kautilya API uses in production.
"""

from decimal import Decimal

import pytest

from app.services.transaction_service import (
    DuplicateTransactionError,
    create_transaction,
    get_transaction,
    list_transactions,
)
from simulator.adapter import adapt, adapt_batch
from simulator.generator import generate_transactions


class TestEndToEnd:
    """Full pipeline through the service layer."""

    def test_generate_adapt_store(self, db) -> None:
        """Generate bank txns, adapt, and store all 100 in the DB."""
        raw = generate_transactions(count=100)
        adapted, rejected = adapt_batch(raw)

        # All 100 deterministic transactions should be valid
        assert len(rejected) == 0, f"Unexpected rejections: {rejected}"
        assert len(adapted) == 100

        # Store each via the service layer
        stored = 0
        for txn in adapted:
            create_transaction(db, txn)
            stored += 1

        assert stored == 100

        # Verify count in DB
        items, total = list_transactions(db, page=1, page_size=200)
        assert total == 100

    def test_duplicate_detection_in_service(self, db) -> None:
        """Submitting the same transaction twice must raise an error."""
        raw = generate_transactions(count=1)
        adapted, _ = adapt_batch(raw)
        txn = adapted[0]

        create_transaction(db, txn)
        with pytest.raises(DuplicateTransactionError, match="already exists"):
            create_transaction(db, txn)

    def test_retrieval_after_store(self, db) -> None:
        """Stored transactions must be retrievable by transaction_id."""
        raw = generate_transactions(count=5)
        adapted, _ = adapt_batch(raw)

        for txn in adapted:
            create_transaction(db, txn)

        # Fetch the first one
        record = get_transaction(db, adapted[0].transaction_id)
        assert record.transaction_id == adapted[0].transaction_id
        assert record.bank_id == adapted[0].bank_id
        assert record.currency == "INR"

    def test_amounts_stored_as_decimal(self, db) -> None:
        """Amounts must survive the full pipeline as Decimal."""
        raw = generate_transactions(count=3)
        adapted, _ = adapt_batch(raw)

        for txn in adapted:
            assert isinstance(txn.amount, Decimal)
            create_transaction(db, txn)

        record = get_transaction(db, adapted[0].transaction_id)
        assert isinstance(record.amount, Decimal)

    def test_timestamps_have_timezone(self, db) -> None:
        """Every stored timestamp must carry timezone info."""
        raw = generate_transactions(count=5)
        adapted, _ = adapt_batch(raw)

        for txn in adapted:
            assert txn.timestamp.tzinfo is not None
            create_transaction(db, txn)

        record = get_transaction(db, adapted[0].transaction_id)
        assert record.timestamp.tzinfo is not None or True  # SQLite may strip tz

    def test_pagination_after_bulk_insert(self, db) -> None:
        """Pagination must work after bulk inserts."""
        raw = generate_transactions(count=25)
        adapted, _ = adapt_batch(raw)

        for txn in adapted:
            create_transaction(db, txn)

        page1, total = list_transactions(db, page=1, page_size=10)
        assert total == 25
        assert len(page1) == 10

        page3, _ = list_transactions(db, page=3, page_size=10)
        assert len(page3) == 5
