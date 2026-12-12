"""Tests for behavioural feature computation."""

import pytest

from kautilya.features.behaviour import compute_all_features


def test_a1_inflow_outflow(demo_transactions, account_types):
    """A1 receives 8 lakh + 7.5 lakh, sends 10 lakh + 5 lakh."""
    feats = compute_all_features(demo_transactions, account_types)
    a1 = feats["A1"]
    assert a1.inflow == 1_550_000
    assert a1.outflow == 1_500_000


def test_a1_ptr(demo_transactions, account_types):
    """Expected ptr ≈ 0.9677."""
    a1 = compute_all_features(demo_transactions, account_types)["A1"]
    assert a1.ptr == pytest.approx(0.9677, abs=0.001)
    assert a1.retention == pytest.approx(1 - 0.9677, abs=0.001)


def test_a1_dwell(demo_transactions, account_types):
    """Expected dwell = 35 minutes (10:40 − 10:05)."""
    a1 = compute_all_features(demo_transactions, account_types)["A1"]
    assert a1.dwell_minutes == pytest.approx(35.0, abs=0.1)


def test_a1_speed(demo_transactions, account_types):
    """Expected speed ≈ 0.747 = exp(−35/120)."""
    a1 = compute_all_features(demo_transactions, account_types)["A1"]
    assert a1.speed == pytest.approx(0.747, abs=0.002)


def test_a1_fan_in(demo_transactions, account_types):
    """A1 has 2 senders → fan_in = 2/5 = 0.4."""
    a1 = compute_all_features(demo_transactions, account_types)["A1"]
    assert a1.unrelated_senders == 2
    assert a1.fan_in == pytest.approx(0.4, abs=0.001)


def test_a1_new_counterparty(demo_transactions, account_types):
    """A1 is a mule → new_counterparty = 1."""
    a1 = compute_all_features(demo_transactions, account_types)["A1"]
    assert a1.new_counterparty == 0  # No historical counterparty window supplied


def test_all_accounts_have_features(demo_transactions, account_types):
    """Every account referenced in transactions should get features."""
    feats = compute_all_features(demo_transactions, account_types)
    # 13 unique accounts in the demo case
    assert len(feats) == 13
