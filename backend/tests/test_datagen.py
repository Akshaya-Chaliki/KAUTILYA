"""Tests for synthetic data generation and fraud typologies."""

import pytest
from kautilya.datagen.generator import generate_dataset
from kautilya.ingestion.validator import (
    Transaction,
    flag_unknown_accounts,
    money_conservation,
    reject_non_positive,
    remove_duplicates,
)


def test_determinism():
    """Generating with the same seed must produce identical outputs."""
    accts1, txns1, labels1, _ = generate_dataset(num_accounts=200, target_txns=1000, seed=123)
    accts2, txns2, labels2, _ = generate_dataset(num_accounts=200, target_txns=1000, seed=123)

    assert accts1 == accts2
    assert txns1 == txns2
    assert labels1 == labels2


def test_validator_passes():
    """Synthetic dataset must pass all data validation checks."""
    accts, txns_raw, labels, _ = generate_dataset(num_accounts=300, target_txns=2000, seed=42)

    known_accounts = {a[0] for a in accts}
    txns = [
        Transaction(
            txn_id=t[0],
            from_account=t[1],
            to_account=t[2],
            amount=t[3],
            timestamp=t[4],
            channel=t[5],
        )
        for t in txns_raw
    ]

    # No unknown accounts
    unknown = flag_unknown_accounts(txns, known_accounts)
    assert len(unknown) == 0

    # No duplicate txn_ids
    dedup = remove_duplicates(txns)
    assert len(dedup) == len(txns)

    # All amounts positive
    pos = reject_non_positive(txns)
    assert len(pos) == len(txns)


def test_typologies_and_labels():
    """Fraud cases must inject ground truth labels with correct typology names."""
    _, _, labels, cases = generate_dataset(num_accounts=300, target_txns=2000, seed=42)

    typologies = {l["typology"] for l in labels}
    assert "layering" in typologies
    assert "fan_in_out" in typologies
    assert "circular" in typologies
    assert "structuring" in typologies
    assert "dormant" in typologies
    assert "hard_negative" in typologies

    mules = [l for l in labels if l["is_mule"] == 1]
    assert len(mules) > 0

    # Hard negatives must have is_mule == 0
    hn = [l for l in labels if l["typology"] == "hard_negative"]
    assert len(hn) > 0
    assert all(l["is_mule"] == 0 for l in hn)


def test_money_conservation_in_cases():
    """Layering cases must satisfy money conservation."""
    _, _, _, cases = generate_dataset(num_accounts=300, target_txns=2000, seed=42)

    layering_cases = [c for c in cases if c.typology == "layering"]
    assert len(layering_cases) > 0

    for c in layering_cases:
        txns = [
            Transaction(
                txn_id=t[0],
                from_account=t[1],
                to_account=t[2],
                amount=t[3],
                timestamp=t[4],
                channel=t[5],
            )
            for t in c.transactions
        ]
        result = money_conservation(txns, c.victims, c.offramps)
        assert result.conserved, (
            f"Case {c.case_id} failed conservation: "
            f"outflow={result.victim_outflow}, offramp={result.offramp_inflow}, "
            f"intermediaries={result.intermediary_balances}"
        )


def test_dataset_generation_scale(tmp_path):
    """CLI / generator should output ~2000 accounts and ~30000 transactions."""
    accts, txns, labels, cases = generate_dataset(
        num_accounts=2000, target_txns=30000, seed=42, out_dir=tmp_path
    )

    assert (tmp_path / "accounts.csv").exists()
    assert (tmp_path / "transactions.csv").exists()
    assert (tmp_path / "labels.csv").exists()

    assert 1800 <= len(accts) <= 2200
    assert len(txns) >= 25000
    assert len(labels) == len(accts)
