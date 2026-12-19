"""Independent arithmetic checks for the published synthetic benchmark."""
import hashlib
import json

import pytest

from kautilya.config import PROJECT_ROOT, get_risk_policy
from kautilya.scoring.hybrid import VERSION, WEIGHTS
from scripts.evaluate_phase2 import SEEDS, summarize


@pytest.fixture
def report():
    return json.loads((PROJECT_ROOT / "evaluation/phase2/mule-metrics.json").read_text(encoding="utf8"))


def test_benchmark_provenance(report):
    assert report["version"] == VERSION
    assert report["weights"] == WEIGHTS
    assert report["policy"] == get_risk_policy()
    assert report["artifacts"] == {
        path.name: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in (PROJECT_ROOT / "backend/models").glob("*.joblib")
    }
    assert report["artifacts"]
    assert tuple(run["seed"] for run in report["runs"]) == SEEDS
    assert len(set(SEEDS)) == len(SEEDS)
    assert sum(run["transactions"] for run in report["runs"]) == 90_000
    assert sum(run["scored"] for run in report["runs"]) == 6_043


@pytest.mark.parametrize("scorer", ["hybrid", "rules_only"])
def test_published_account_metrics(report, scorer):
    pooled = dict.fromkeys(("tp", "tn", "fp", "fn"), 0)
    for run in report["runs"]:
        row = run if scorer == "hybrid" else run[scorer]
        assert sum(row[k] for k in pooled) == run["scored"]
        assert row["tp"] + row["fn"] == run["tp"] + run["fn"]
        for key in pooled:
            assert type(row[key]) is int and row[key] >= 0
            pooled[key] += row[key]

    metrics = report if scorer == "hybrid" else report[scorer]
    assert metrics["totals"] == pooled
    precision = pooled["tp"] / (pooled["tp"] + pooled["fp"])
    recall = pooled["tp"] / (pooled["tp"] + pooled["fn"])
    assert metrics["precision"] == pytest.approx(precision)
    assert metrics["recall"] == pytest.approx(recall)
    assert metrics["f1"] == pytest.approx(2 * precision * recall / (precision + recall))
    errors = pooled["fp"] + pooled["fn"]
    assert metrics["accuracy"] == pytest.approx(1 - errors / sum(pooled.values()))
    negatives = pooled["fp"] + pooled["tn"]
    assert metrics["false_positive_rate"] == pytest.approx(pooled["fp"] / negatives)
    if scorer == "hybrid":
        assert report["passed"] is True
        assert precision >= 0.85 and recall >= 0.80


def test_no_alerts_do_not_imply_perfect_detection():
    metrics = summarize(dict(tp=0, tn=95, fp=0, fn=5))
    assert metrics["accuracy"] == 0.95
    assert metrics["precision"] == metrics["recall"] == metrics["f1"] == 0
