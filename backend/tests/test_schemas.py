"""Schema-level validation tests (Part E, tests 1–7).

These tests exercise the Pydantic ``TransactionCreate`` schema directly,
without hitting the API or the database.
"""

import pytest
from datetime import datetime, timezone
from decimal import Decimal

from app.schemas.transaction import TransactionCreate


def _valid_payload(**overrides) -> dict:
    """Return a minimal valid transaction payload with optional overrides."""
    base: dict = {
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
    base.update(overrides)
    return base


class TestTransactionSchemaValid:
    """Test 1 — valid payloads are accepted."""

    def test_valid_transaction_accepted(self) -> None:
        """A fully valid payload should produce a TransactionCreate instance."""
        txn = TransactionCreate(**_valid_payload())
        assert txn.transaction_id == "TXN-001"
        assert txn.amount == Decimal("1500.00")
        assert txn.currency == "USD"

    def test_valid_transaction_with_reference(self) -> None:
        """Optional reference_id should be accepted."""
        txn = TransactionCreate(**_valid_payload(reference_id="REF-XYZ"))
        assert txn.reference_id == "REF-XYZ"


class TestTransactionSchemaAmount:
    """Tests 2–3 — amount validation."""

    def test_negative_amount_rejected(self) -> None:
        """Negative amounts must be rejected."""
        with pytest.raises(ValueError, match="greater than"):
            TransactionCreate(**_valid_payload(amount=Decimal("-100.00")))

    def test_zero_amount_rejected(self) -> None:
        """Zero amount must be rejected."""
        with pytest.raises(ValueError, match="greater than"):
            TransactionCreate(**_valid_payload(amount=Decimal("0")))


class TestTransactionSchemaCurrency:
    """Test 4 — currency code validation."""

    def test_lowercase_currency_rejected(self) -> None:
        """Lowercase currency code must be rejected."""
        with pytest.raises(ValueError, match="[Cc]urrency"):
            TransactionCreate(**_valid_payload(currency="usd"))

    def test_too_short_currency_rejected(self) -> None:
        """Two-letter currency code must be rejected."""
        with pytest.raises(ValueError):
            TransactionCreate(**_valid_payload(currency="US"))

    def test_numeric_currency_rejected(self) -> None:
        """Numeric currency code must be rejected."""
        with pytest.raises(ValueError, match="[Cc]urrency"):
            TransactionCreate(**_valid_payload(currency="123"))


class TestTransactionSchemaAccounts:
    """Tests 5–6 — account identifier validation."""

    def test_empty_sender_rejected(self) -> None:
        """Empty sender_account_id must be rejected."""
        with pytest.raises(ValueError):
            TransactionCreate(**_valid_payload(sender_account_id=""))

    def test_empty_receiver_rejected(self) -> None:
        """Empty receiver_account_id must be rejected."""
        with pytest.raises(ValueError):
            TransactionCreate(**_valid_payload(receiver_account_id=""))

    def test_same_sender_receiver_rejected(self) -> None:
        """Sender and receiver must differ."""
        with pytest.raises(ValueError, match="different"):
            TransactionCreate(
                **_valid_payload(
                    sender_account_id="ACCT-SAME",
                    receiver_account_id="ACCT-SAME",
                )
            )


class TestTransactionSchemaTimestamp:
    """Test 7 — timezone-aware timestamp validation."""

    def test_naive_timestamp_rejected(self) -> None:
        """A datetime without timezone info must be rejected."""
        naive_dt = datetime(2024, 1, 15, 10, 30, 0)
        with pytest.raises(ValueError, match="timezone"):
            TransactionCreate(**_valid_payload(timestamp=naive_dt))

    def test_aware_timestamp_accepted(self) -> None:
        """A timezone-aware datetime must be accepted."""
        aware_dt = datetime(2024, 1, 15, 10, 30, 0, tzinfo=timezone.utc)
        txn = TransactionCreate(**_valid_payload(timestamp=aware_dt))
        assert txn.timestamp.tzinfo is not None
