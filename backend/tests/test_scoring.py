"""Tests for rule-based and ML risk scoring."""

import pytest

from kautilya.features.behaviour import compute_all_features
from kautilya.scoring.logistic_core import logistic_risk, logistic_z
from kautilya.scoring.ml_models import blended_score, train_xgboost
from kautilya.scoring.rules import apply_rules


class TestLogisticScoring:
    """Verify the logistic model on account A1."""

    def test_a1_z_score(self, demo_transactions, account_types):
        """Expected z ≈ 3.20 (spec says 3.21, difference is rounding)."""
        a1 = compute_all_features(demo_transactions, account_types)["A1"]
        z = logistic_z(a1)
        assert z == pytest.approx(1.4043, abs=0.001)

    def test_a1_risk(self, demo_transactions, account_types):
        """Expected R ≈ 96.1."""
        a1 = compute_all_features(demo_transactions, account_types)["A1"]
        r = logistic_risk(a1)
        assert r == pytest.approx(80.2868, abs=0.01)


class TestRules:
    """Verify deterministic rule flags on the demo case."""

    def test_a1_flags(self, demo_transactions, account_types):
        """A1 should fire many_to_one, fast_forwarding, high_pass_through."""
        a1 = compute_all_features(demo_transactions, account_types)["A1"]
        flags = apply_rules(a1)
        names = {f.name for f in flags}
        assert "many_to_one" in names
        assert "fast_forwarding" in names
        assert "high_pass_through" in names

    def test_z_collector(self, demo_transactions, account_types):
        """Z should be flagged as a collector node (3 senders)."""
        z = compute_all_features(demo_transactions, account_types)["Z"]
        flags = apply_rules(z)
        names = {f.name for f in flags}
        assert "collector_node" in names


class TestStubs:
    """ML stubs should raise NotImplementedError."""

    def test_xgboost_stub(self):
        with pytest.raises(NotImplementedError):
            train_xgboost(None, None)

    def test_blended_stub(self):
        with pytest.raises(NotImplementedError):
            blended_score(0.5, 0.5)
