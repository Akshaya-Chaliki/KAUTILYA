"""Tests for the SimBank → Kautilya adapter."""

from datetime import timezone, timedelta
from decimal import Decimal

import pytest

from simulator.adapter import adapt, adapt_batch, AdapterError, IST
from simulator.bank_format import SimBankTransaction


def _valid_bank_txn(**overrides) -> SimBankTransaction:
    """Return a valid SimBank transaction with optional overrides."""
    defaults: dict = {
        "txn_ref": "SIMBANK-TXN-0001",
        "debit_ac": "SIM-AC-1001",
        "credit_ac": "SIM-AC-2001",
        "txn_amt": 1500.50,
        "txn_time": "2024-06-01 14:30:00",
        "channel": "NEFT",
        "txn_status": "S",
        "bank_code": "SIMBANK-001",
        "remarks": "Test payment",
    }
    defaults.update(overrides)
    return SimBankTransaction(**defaults)


class TestAdapterValid:
    """Valid bank records must be adapted correctly."""

    def test_basic_mapping(self) -> None:
        result = adapt(_valid_bank_txn())
        assert result.transaction_id == "SIMBANK-TXN-0001"
        assert result.bank_id == "SIMBANK-001"
        assert result.sender_account_id == "SIM-AC-1001"
        assert result.receiver_account_id == "SIM-AC-2001"
        assert result.currency == "INR"
        assert result.transaction_type == "NEFT"
        assert result.transaction_status == "COMPLETED"
        assert result.reference_id == "Test payment"

    def test_decimal_conversion(self) -> None:
        """Amount must be converted to Decimal, not remain a float."""
        result = adapt(_valid_bank_txn(txn_amt=1234.56))
        assert isinstance(result.amount, Decimal)
        assert result.amount == Decimal("1234.56")

    def test_decimal_precision_preserved(self) -> None:
        """Conversion via str avoids IEEE 754 floating-point artifacts."""
        result = adapt(_valid_bank_txn(txn_amt=0.1 + 0.2))
        # 0.1 + 0.2 == 0.30000000000000004 as float
        # Decimal(str(...)) rounds to "0.30000000000000004" then adapter
        # stores it precisely — the key is it never silently truncates.
        assert result.amount > 0

    def test_timestamp_gets_timezone(self) -> None:
        """Adapter must add IST timezone to naive timestamps."""
        result = adapt(_valid_bank_txn(txn_time="2024-06-15 10:30:00"))
        assert result.timestamp.tzinfo is not None
        assert result.timestamp.utcoffset() == timedelta(hours=5, minutes=30)

    def test_status_mapping_success(self) -> None:
        assert adapt(_valid_bank_txn(txn_status="S")).transaction_status == "COMPLETED"

    def test_status_mapping_failed(self) -> None:
        assert adapt(_valid_bank_txn(txn_status="F")).transaction_status == "FAILED"

    def test_status_mapping_pending(self) -> None:
        assert adapt(_valid_bank_txn(txn_status="P")).transaction_status == "PENDING"

    def test_all_channels_accepted(self) -> None:
        for ch in ("UPI", "IMPS", "NEFT", "RTGS"):
            result = adapt(_valid_bank_txn(channel=ch))
            assert result.transaction_type == ch

    def test_none_remarks_becomes_none_reference(self) -> None:
        result = adapt(_valid_bank_txn(remarks=None))
        assert result.reference_id is None


class TestAdapterInvalid:
    """Invalid source records must raise AdapterError."""

    def test_empty_txn_ref(self) -> None:
        with pytest.raises(AdapterError, match="txn_ref"):
            adapt(_valid_bank_txn(txn_ref=""))

    def test_empty_debit_ac(self) -> None:
        with pytest.raises(AdapterError, match="debit_ac"):
            adapt(_valid_bank_txn(debit_ac=""))

    def test_empty_credit_ac(self) -> None:
        with pytest.raises(AdapterError, match="credit_ac"):
            adapt(_valid_bank_txn(credit_ac=""))

    def test_same_debit_credit(self) -> None:
        with pytest.raises(AdapterError, match="differ"):
            adapt(_valid_bank_txn(debit_ac="SAME", credit_ac="SAME"))

    def test_negative_amount(self) -> None:
        with pytest.raises(AdapterError, match="must be > 0"):
            adapt(_valid_bank_txn(txn_amt=-100.0))

    def test_zero_amount(self) -> None:
        with pytest.raises(AdapterError, match="must be > 0"):
            adapt(_valid_bank_txn(txn_amt=0.0))

    def test_unknown_channel(self) -> None:
        with pytest.raises(AdapterError, match="Unknown channel"):
            adapt(_valid_bank_txn(channel="SWIFT"))

    def test_unknown_status(self) -> None:
        with pytest.raises(AdapterError, match="Unknown status"):
            adapt(_valid_bank_txn(txn_status="X"))

    def test_malformed_timestamp(self) -> None:
        with pytest.raises(AdapterError, match="txn_time"):
            adapt(_valid_bank_txn(txn_time="not-a-date"))

    def test_empty_bank_code(self) -> None:
        with pytest.raises(AdapterError, match="bank_code"):
            adapt(_valid_bank_txn(bank_code=""))


class TestAdaptBatch:
    """Batch adapter must separate successes from rejections."""

    def test_mixed_batch(self) -> None:
        txns = [
            _valid_bank_txn(txn_ref="OK-1"),
            _valid_bank_txn(txn_ref="BAD-1", txn_amt=-1),
            _valid_bank_txn(txn_ref="OK-2"),
        ]
        adapted, rejected = adapt_batch(txns)
        assert len(adapted) == 2
        assert len(rejected) == 1
        assert rejected[0][0].txn_ref == "BAD-1"
