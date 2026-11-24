"""Tests for model evaluation suite and performance metrics."""

import json
from pathlib import Path
import pytest
import numpy as np

from kautilya.config import PROJECT_ROOT
from kautilya.evaluation.evaluate import compute_binary_metrics, evaluate_recoverable_accuracy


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


def test_metrics_json_schema():
    """evaluation/metrics.json must exist and have all required sections."""
    json_path = PROJECT_ROOT / "backend" / "evaluation" / "metrics.json"
    if not json_path.exists():
        json_path = PROJECT_ROOT / "evaluation" / "metrics.json"

    assert json_path.exists()
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    for key in ["rules_only", "logistic_only", "xgboost_only", "isolation_forest_only", "blend", "recovery_accuracy"]:
        assert key in data, f"Missing {key} in metrics.json"

    blend = data["blend"]
    assert "precision" in blend
    assert "recall" in blend
    assert "f1" in blend
    assert "fpr" in blend


def test_docs_report_exists():
    """docs/evaluation_results.md must exist and contain summary tables."""
    docs_path = PROJECT_ROOT / "docs" / "evaluation_results.md"
    assert docs_path.exists()
    content = docs_path.read_text(encoding="utf-8")
    assert "Kautilya Fraud Detection Evaluation Report" in content
    assert "Blended Model (Hybrid)" in content
