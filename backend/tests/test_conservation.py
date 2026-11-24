"""Test money-conservation invariant — total in == total out per case."""

from kautilya.ingestion.validator import (
    ConservationResult,
    Transaction,
    flag_unknown_accounts,
    money_conservation,
    reject_non_positive,
    remove_duplicates,
)


def test_money_conservation(demo_transactions, victims, offramps):
    """Expected: 3 100 000 = 1 800 000 + 1 300 000."""
    result = money_conservation(demo_transactions, victims, offramps)

    assert result.victim_outflow == 3_100_000
    assert result.offramp_inflow == 1_800_000
    assert result.intermediary_balances == 1_300_000
    assert result.conserved is True


def test_remove_duplicates(demo_transactions):
    """Duplicating a transaction and deduping must shrink the list."""
    duped = demo_transactions + [demo_transactions[0]]
    cleaned = remove_duplicates(duped)
    assert len(cleaned) == len(demo_transactions)


def test_reject_non_positive(demo_transactions):
    """A zero-amount transaction must be dropped."""
    bad = Transaction(
        txn_id="BAD", from_account="X", to_account="Y",
        amount=1, timestamp="2024-01-15T00:00:00", channel="TEST",
    )
    # We cannot create amount=0 via the model (validator rejects it),
    # so we patch after creation.
    bad_obj = bad.model_copy(update={"amount": -100})
    cleaned = reject_non_positive(demo_transactions + [bad_obj])
    assert len(cleaned) == len(demo_transactions)


def test_flag_unknown_accounts(demo_transactions, account_types):
    """All demo accounts are known — should return an empty list."""
    known = set(account_types.keys())
    unknown = flag_unknown_accounts(demo_transactions, known)
    assert unknown == []
