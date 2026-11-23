"""Tests for the SimBank transaction generator."""

from simulator.generator import generate_transactions, SEED, NUM_TRANSACTIONS


class TestGenerator:
    """Generator must produce deterministic, well-formed transactions."""

    def test_generates_correct_count(self) -> None:
        txns = generate_transactions()
        assert len(txns) == NUM_TRANSACTIONS

    def test_deterministic_with_same_seed(self) -> None:
        """Two runs with the same seed must produce identical output."""
        run1 = generate_transactions(seed=SEED)
        run2 = generate_transactions(seed=SEED)
        for a, b in zip(run1, run2, strict=True):
            assert a.model_dump() == b.model_dump()

    def test_different_seed_different_output(self) -> None:
        run1 = generate_transactions(seed=1)
        run2 = generate_transactions(seed=2)
        # At least some transactions should differ
        diffs = sum(
            1 for a, b in zip(run1, run2) if a.txn_amt != b.txn_amt
        )
        assert diffs > 0

    def test_unique_txn_refs(self) -> None:
        txns = generate_transactions()
        refs = [t.txn_ref for t in txns]
        assert len(refs) == len(set(refs)), "txn_ref values must be unique"

    def test_multiple_channels(self) -> None:
        txns = generate_transactions()
        channels = {t.channel for t in txns}
        assert channels == {"UPI", "IMPS", "NEFT", "RTGS"}

    def test_includes_success_and_failure(self) -> None:
        txns = generate_transactions()
        statuses = {t.txn_status for t in txns}
        assert "S" in statuses, "Must include successful transactions"
        assert "F" in statuses, "Must include failed transactions"

    def test_sender_differs_from_receiver(self) -> None:
        txns = generate_transactions()
        for t in txns:
            assert t.debit_ac != t.credit_ac

    def test_positive_amounts(self) -> None:
        txns = generate_transactions()
        for t in txns:
            assert t.txn_amt > 0

    def test_custom_count(self) -> None:
        txns = generate_transactions(count=10)
        assert len(txns) == 10

    def test_bank_code_applied(self) -> None:
        txns = generate_transactions(bank_code="TEST-BANK")
        assert all(t.bank_code == "TEST-BANK" for t in txns)
