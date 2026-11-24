"""CLI script to retrain scoring models on user feedback + baseline data.

Usage:
    python -m scripts.retrain
    python scripts/retrain.py
"""

from __future__ import annotations

import sys
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import joblib
import numpy as np

from kautilya.config import MODELS_DIR
from kautilya.feedback.store import feedback_store
from kautilya.scoring.retrain import ModelRegressionError, retrain_model_pipeline


def run_retrain():
    """Run model retraining with regression verification."""
    model_path = MODELS_DIR / "xgboost_model.joblib"
    if not model_path.exists():
        print(f"Error: Base model not found at {model_path}. Train baseline first.")
        sys.exit(1)

    current_model = joblib.load(model_path)

    # Synthetic baseline and hold-out sets for demo retraining
    rng = np.random.default_rng(42)
    X_base = rng.uniform(0.1, 0.9, size=(500, 4))
    y_base = (X_base[:, 0] > 0.6).astype(int)

    X_holdout = rng.uniform(0.1, 0.9, size=(200, 4))
    y_holdout = (X_holdout[:, 0] > 0.6).astype(int)

    print("Running retraining pipeline with hold-out regression guard...")
    try:
        res = retrain_model_pipeline(
            current_model=current_model,
            X_baseline=X_base,
            y_baseline=y_base,
            feedback_store=feedback_store,
            X_holdout=X_holdout,
            y_holdout=y_holdout,
            save_dir=MODELS_DIR,
        )
        print("\n=== RETRAINING SUCCESSFUL ===")
        print(res["table"])
    except ModelRegressionError as exc:
        print("\n=== RETRAINING ABORTED: REGRESSION DETECTED ===")
        print(exc)
        sys.exit(2)


if __name__ == "__main__":
    run_retrain()
