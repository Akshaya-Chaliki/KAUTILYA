"""Tests for ML risk scoring (XGBoost + Isolation Forest) and SHAP explainability."""

import pytest
import numpy as np

from kautilya.config import PROJECT_ROOT
from kautilya.features.behaviour import compute_all_features
from kautilya.pipeline import run_case
from kautilya.scoring.explain import explain_account
from kautilya.scoring.ml_models import (
    FEATURE_NAMES,
    blend_scores,
    blended_score,
    extract_features,
    load_models,
    predict_isolation_forest_risk,
    predict_xgboost_risk,
    train_isolation_forest,
    train_test_split_by_case,
    train_xgboost,
)


def test_train_test_split_by_case():
    """Verify that train/test split has zero case overlap."""
    case_ids = ["case_1"] * 5 + ["case_2"] * 5 + ["case_3"] * 5 + ["case_normal"] * 20
    X = np.random.randn(len(case_ids), len(FEATURE_NAMES))
    y = np.array([1] * 15 + [0] * 20)

    X_tr, X_te, y_tr, y_te, tr_idx, te_idx = train_test_split_by_case(
        X, y, case_ids, test_size=0.33, seed=42
    )

    tr_cases = {case_ids[i] for i in tr_idx if case_ids[i] != "case_normal"}
    te_cases = {case_ids[i] for i in te_idx if case_ids[i] != "case_normal"}

    # Disjoint cases
    assert len(tr_cases.intersection(te_cases)) == 0
    assert len(X_tr) + len(X_te) == len(X)


def test_model_training_and_scores():
    """Trained models must output risk scores bounded in [0, 100]."""
    rng = np.random.default_rng(42)
    X = rng.uniform(0, 10, size=(100, len(FEATURE_NAMES)))
    y = (X[:, 2] > 5).astype(int)  # synthetic label depends on ptr

    xgb_model = train_xgboost(X, y)
    if_model = train_isolation_forest(X)

    r_xgb = predict_xgboost_risk(xgb_model, X)
    r_if = predict_isolation_forest_risk(if_model, X)

    assert r_xgb.shape == (100,)
    assert np.all(r_xgb >= 0.0) and np.all(r_xgb <= 100.0)

    assert r_if.shape == (100,)
    assert np.all(r_if >= 0.0) and np.all(r_if <= 100.0)


def test_blend_scores():
    """Blended score must combine components and stay in [0, 100]."""
    s = blend_scores(r_lr=80.0, r_xgb=90.0, r_if=70.0, alpha=0.3, beta=0.5, gamma=0.2)
    # 0.3*80 + 0.5*90 + 0.2*70 = 24 + 45 + 14 = 83.0
    assert s == pytest.approx(83.0)

    # Extreme bounds check
    assert blend_scores(0.0, 0.0, 0.0) == pytest.approx(0.0)
    assert blend_scores(100.0, 100.0, 100.0) == pytest.approx(100.0)


def test_shap_explain_account():
    """SHAP explanations should return top-k features with relative percentages."""
    rng = np.random.default_rng(42)
    X = rng.uniform(0, 10, size=(100, len(FEATURE_NAMES)))
    y = (X[:, 2] > 5).astype(int)

    model = train_xgboost(X, y)
    sample_feat = {FEATURE_NAMES[i]: float(X[0, i]) for i in range(len(FEATURE_NAMES))}

    explanations = explain_account(model, sample_feat, account_id="TEST_ACCT", top_k=5)

    assert len(explanations) == 5
    assert all("feature" in e and "value" in e and "shap_value" in e and "contribution_pct" in e for e in explanations)
    # Top contributions must be sorted descending by importance
    abs_shaps = [abs(e["shap_value"]) for e in explanations]
    assert abs_shaps == sorted(abs_shaps, reverse=True)


def test_demo_case_ml_scoring(demo_transactions, account_types):
    """Demo case can run with ML scoring without breaking."""
    # Check fallback / logistic baseline
    res_base = run_case(demo_transactions, account_types, use_ml=False)
    assert res_base["scores"]["A1"] == pytest.approx(80.2868, abs=0.01)

    # Check ML run (uses trained models if available or fallback gracefully)
    res_ml = run_case(demo_transactions, account_types, use_ml=True)
    assert "A1" in res_ml["scores"]
    assert 0.0 <= res_ml["scores"]["A1"] <= 100.0


def test_live_score_and_tree_explanations(demo_transactions, account_types):
    from math import exp
    result = run_case(demo_transactions, account_types)
    assert result["scoring_mode"] == "hybrid"
    for aid, score in result["scores"].items():
        d = result["score_details"][aid]
        parts = d["components"]
        assert parts["rules"] == 25 * len(result["rule_flags"].get(aid, []))
        margin = d["base_margin"] + sum(t["shap_value"] for t in d["reasons"])
        assert 100 / (1 + exp(-margin)) == pytest.approx(parts["xgboost"], abs=.001)
        assert score == pytest.approx(.2 * parts["rules"] + .65 * parts["xgboost"] + .15 * parts["isolation"])


def test_unavailable_models_are_visible(demo_transactions, account_types, tmp_path):
    result = run_case(demo_transactions, account_types, models_dir=tmp_path)
    assert result["scoring_mode"] == "degraded"
    assert not result["score_details"]
    assert result["scores"] == run_case(demo_transactions, account_types, use_ml=False)["scores"]


def test_priority_ties_are_deterministic():
    from kautilya.recovery.freeze_list import compute_freeze_list
    rows = compute_freeze_list({"b": 100, "a": 100, "c": 200, "d": 0, "e": 300},
                               {"a": 80, "b": 80, "c": 40, "d": 100, "e": 50})
    assert [(r.account_id, r.priority) for r in rows] == [("e", 150), ("c", 80), ("a", 80), ("b", 80)]
