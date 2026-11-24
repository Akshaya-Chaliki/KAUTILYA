"""Model retraining pipeline with hold-out regression guard.

Retrains scoring models on baseline + user feedback.
Guarantees that a new model is ONLY saved if hold-out metrics do not regress:
assert P >= old_P - 0.01 and R >= old_R - 0.01.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import joblib
import numpy as np
from sklearn.metrics import precision_score, recall_score, f1_score
from xgboost import XGBClassifier

from kautilya.config import MODELS_DIR
from kautilya.feedback.store import FeedbackStore


class ModelRegressionError(Exception):
    """Raised when candidate retrained model regresses on hold-out evaluation."""
    pass


def evaluate_metrics(
    model: Any, X_holdout: np.ndarray, y_holdout: np.ndarray
) -> Dict[str, float]:
    """Compute precision, recall, f1, and fpr on holdout split."""
    if len(y_holdout) == 0:
        return {"precision": 0.0, "recall": 0.0, "f1": 0.0, "fpr": 0.0}

    # XGBoost predict proba or binary
    if hasattr(model, "predict_proba"):
        probs = model.predict_proba(X_holdout)[:, 1]
        preds = (probs >= 0.5).astype(int)
    else:
        preds = model.predict(X_holdout)

    p = float(precision_score(y_holdout, preds, zero_division=0))
    r = float(recall_score(y_holdout, preds, zero_division=0))
    f1 = float(f1_score(y_holdout, preds, zero_division=0))

    negatives = (y_holdout == 0)
    fp = int(np.sum((preds == 1) & negatives))
    tn = int(np.sum((preds == 0) & negatives))
    fpr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0

    return {
        "precision": round(p, 4),
        "recall": round(r, 4),
        "f1": round(f1, 4),
        "fpr": round(fpr, 4),
    }


def format_metrics_table(
    old_metrics: Dict[str, float],
    new_metrics: Dict[str, float],
    passed: bool,
) -> str:
    """Format before/after comparison table."""
    lines = [
        "| Metric    | Baseline Model | Retrained Candidate | Delta   | Status |",
        "|-----------|----------------|---------------------|---------|--------|",
    ]
    for m in ["precision", "recall", "f1", "fpr"]:
        old_val = old_metrics.get(m, 0.0)
        new_val = new_metrics.get(m, 0.0)
        delta = new_val - old_val
        status = "PASS" if passed else "REGRESSED"
        lines.append(
            f"| {m.capitalize():<9} | {old_val:>14.4f} | {new_val:>19.4f} | {delta:>+7.4f} | {status:<6} |"
        )
    return "\n".join(lines)


def retrain_model_pipeline(
    current_model: Any,
    X_baseline: np.ndarray,
    y_baseline: np.ndarray,
    feedback_store: FeedbackStore,
    X_holdout: np.ndarray,
    y_holdout: np.ndarray,
    feature_order: Optional[List[str]] = None,
    tolerance: float = 0.01,
    save_dir: Optional[Path] = None,
    candidate_model_override: Optional[Any] = None,
) -> Dict[str, Any]:
    """Retrain model on baseline + feedback, verifying no regression on holdout.

    Args:
        current_model: Existing production model.
        X_baseline: Baseline training features.
        y_baseline: Baseline training labels.
        feedback_store: Store containing reviewer validated alerts.
        X_holdout: Hold-out test set features.
        y_holdout: Hold-out test set labels.
        tolerance: Allowed metric drop tolerance (default 1% = 0.01).
        save_dir: Directory to save new model if passed.
        candidate_model_override: Optional candidate model (useful for unit testing regressions).

    Returns:
        Dict with metrics, table, and status.

    Raises:
        ModelRegressionError if candidate model metrics regress beyond tolerance.
    """
    # 1. Baseline metrics on hold-out
    old_metrics = evaluate_metrics(current_model, X_holdout, y_holdout)

    # 2. Extract feedback and merge
    X_fb, y_fb, _ = feedback_store.to_training_data(feature_order=feature_order)
    if len(X_fb) > 0 and X_fb.shape[1] == X_baseline.shape[1]:
        X_train = np.vstack([X_baseline, X_fb])
        y_train = np.concatenate([y_baseline, y_fb])
    else:
        X_train = X_baseline
        y_train = y_baseline

    # 3. Train candidate model
    if candidate_model_override is not None:
        candidate_model = candidate_model_override
    else:
        candidate_model = XGBClassifier(
            n_estimators=50,
            max_depth=4,
            learning_rate=0.1,
            eval_metric="logloss",
            random_state=42,
        )
        candidate_model.fit(X_train, y_train)

    # 4. Evaluate candidate on hold-out
    new_metrics = evaluate_metrics(candidate_model, X_holdout, y_holdout)

    # 5. Regression guard check: P >= old_P - tolerance and R >= old_R - tolerance
    p_drop = old_metrics["precision"] - new_metrics["precision"]
    r_drop = old_metrics["recall"] - new_metrics["recall"]

    has_regressed = (p_drop > tolerance) or (r_drop > tolerance)
    table_str = format_metrics_table(old_metrics, new_metrics, passed=not has_regressed)

    if has_regressed:
        error_msg = (
            f"Retraining rejected: Candidate model regressed on hold-out!\n"
            f"Precision: {old_metrics['precision']:.4f} -> {new_metrics['precision']:.4f} (drop={p_drop:+.4f})\n"
            f"Recall:    {old_metrics['recall']:.4f} -> {new_metrics['recall']:.4f} (drop={r_drop:+.4f})\n"
            f"Tolerance: {tolerance:.4f}\n\n{table_str}"
        )
        raise ModelRegressionError(error_msg)

    # 6. Save model if path provided and passed
    if save_dir:
        save_dir = Path(save_dir)
        save_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(candidate_model, save_dir / "xgboost_model.joblib")
        meta = {
            "model_type": "xgboost_retrained",
            "metrics": new_metrics,
            "status": "active",
        }
        with open(save_dir / "metadata.json", "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2)

    return {
        "status": "APPROVED",
        "old_metrics": old_metrics,
        "new_metrics": new_metrics,
        "table": table_str,
        "candidate_model": candidate_model,
    }
