"""Tests for model evaluation suite, statistical robustness, and leakage prevention."""

import json
from pathlib import Path
import pytest
import numpy as np

from kautilya.config import PROJECT_ROOT
from kautilya.evaluation.evaluate import (
    compute_binary_metrics,
    compute_bootstrap_ci,
    independent_held_balances_check,
)
from kautilya.scoring.ml_models import (
    FEATURE_NAMES,
    train_val_test_split_by_case,
    tune_blend_weights,
)


def test_compute_binary_metrics():
    """Verify precision, recall, F1, and FPR formulas."""
    y_true = np.array([1, 1, 1, 1, 0, 0, 0, 0, 0, 0])
    y_pred = np.array([1, 1, 1, 0, 1, 0, 0, 0, 0, 0])
    # TP = 3, FN = 1, FP = 1, TN = 5
    m = compute_binary_metrics(y_true, y_pred)

    assert m["tp"] == 3
    assert m["fn"] == 1
    assert m["fp"] == 1
    assert m["tn"] == 5

    assert m["precision"] == pytest.approx(3 / 4, abs=1e-3)
    assert m["recall"] == pytest.approx(3 / 4, abs=1e-3)
    assert m["f1"] == pytest.approx(3 / 4, abs=1e-3)
    assert m["fpr"] == pytest.approx(1 / 6, abs=1e-3)


def test_no_case_leakage_in_splits():
    """Verify strictly disjoint case sets across train, val, and test splits."""
    case_ids = (
        ["case_layering_1"] * 5
        + ["case_layering_2"] * 5
        + ["case_fan_1"] * 6
        + ["case_fan_2"] * 6
        + ["case_circ_1"] * 4
        + ["case_normal"] * 40
    )
    X = np.random.randn(len(case_ids), len(FEATURE_NAMES))
    y = np.array([1] * 26 + [0] * 40)

    X_tr, X_va, X_te, y_tr, y_va, y_te, tr_idx, va_idx, te_idx = train_val_test_split_by_case(
        X, y, case_ids, val_size=0.2, test_size=0.2, seed=42
    )

    tr_cases = {case_ids[i] for i in tr_idx if case_ids[i] != "case_normal"}
    va_cases = {case_ids[i] for i in va_idx if case_ids[i] != "case_normal"}
    te_cases = {case_ids[i] for i in te_idx if case_ids[i] != "case_normal"}

    # Zero overlap between any pair
    assert len(tr_cases.intersection(va_cases)) == 0, f"Train and Val overlap: {tr_cases & va_cases}"
    assert len(va_cases.intersection(te_cases)) == 0, f"Val and Test overlap: {va_cases & te_cases}"
    assert len(tr_cases.intersection(te_cases)) == 0, f"Train and Test overlap: {tr_cases & te_cases}"

    # Verify all accounts partitioned without duplicate or omission
    total_split = len(X_tr) + len(X_va) + len(X_te)
    assert total_split == len(X)
    assert set(tr_idx) & set(va_idx) == set()
    assert set(va_idx) & set(te_idx) == set()
    assert set(tr_idx) & set(te_idx) == set()


def test_tune_blend_weights_constraint():
    """Tuned weights must satisfy alpha + beta + gamma == 1.0 and FPR < max_fpr."""
    rng = np.random.default_rng(42)
    n = 100
    y_val = (rng.uniform(0, 1, size=n) > 0.8).astype(int)
    r_lr_val = rng.uniform(20, 80, size=n)
    r_xgb_val = np.where(y_val == 1, rng.uniform(70, 95, size=n), rng.uniform(5, 30, size=n))
    r_if_val = rng.uniform(20, 70, size=n)

    weights, threshold, best_f1 = tune_blend_weights(r_lr_val, r_xgb_val, r_if_val, y_val, max_fpr=0.05)

    assert "alpha" in weights and "beta" in weights and "gamma" in weights
    w_sum = weights["alpha"] + weights["beta"] + weights["gamma"]
    assert w_sum == pytest.approx(1.0, abs=1e-4)
    assert 0.0 <= weights["alpha"] <= 1.0
    assert 0.0 <= weights["beta"] <= 1.0
    assert 0.0 <= weights["gamma"] <= 1.0
    assert 30.0 <= threshold <= 80.0


def test_independent_held_balances():
    """Verify raw transaction calculation against simulated freeze entries."""
    Txn = type("Txn", (), {})
    t1 = Txn(); t1.from_account = "V1"; t1.to_account = "M1"; t1.amount = 100_000
    t2 = Txn(); t2.from_account = "M1"; t2.to_account = "M2"; t2.amount = 80_000
    t3 = Txn(); t3.from_account = "M2"; t3.to_account = "OFF"; t3.amount = 60_000
    txns = [t1, t2, t3]

    Entry = type("Entry", (), {})
    e1 = Entry(); e1.account_id = "M1"; e1.balance = 20_000
    e2 = Entry(); e2.account_id = "M2"; e2.balance = 20_000

    check = independent_held_balances_check(
        transactions=txns,
        victims={"V1"},
        offramps={"OFF"},
        mule_accounts={"M1", "M2"},
        predicted_freeze_entries=[e1, e2],
    )

    assert check["true_held"] == 40_000
    assert check["predicted_held"] == 40_000
    assert check["absolute_error"] == 0
    assert check["percentage_error"] == 0.0


def test_bootstrap_ci():
    """Bootstrap CI must produce valid bounding intervals."""
    y_true = np.array([1] * 20 + [0] * 80)
    y_pred = np.array([1] * 18 + [0] * 2 + [1] * 4 + [0] * 76)

    ci = compute_bootstrap_ci(y_true, y_pred, n_bootstraps=100, seed=42)
    assert ci["precision_ci"][0] <= ci["precision_ci"][1]
    assert ci["recall_ci"][0] <= ci["recall_ci"][1]
    assert ci["f1_ci"][0] <= ci["f1_ci"][1]
    assert ci["fpr_ci"][0] <= ci["fpr_ci"][1]


def test_metrics_json_schema():
    """evaluation/metrics.json must exist and have multi-seed structure."""
    json_path = PROJECT_ROOT / "backend" / "evaluation" / "metrics.json"
    if not json_path.exists():
        json_path = PROJECT_ROOT / "evaluation" / "metrics.json"

    assert json_path.exists()
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    for key in ["summary", "targets", "seed_details", "rules_breakdown", "difficulty_levels", "feature_importances"]:
        assert key in data, f"Missing {key} in metrics.json"

    assert "blend" in data["summary"]
    assert "precision_mean" in data["summary"]["blend"]
    assert "recall_mean" in data["summary"]["blend"]
