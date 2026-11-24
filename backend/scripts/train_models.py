"""Train XGBoost and Isolation Forest models on synthetic dataset and save to models/."""

from __future__ import annotations

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sklearn.metrics import classification_report, f1_score, precision_score, recall_score, roc_auc_score

from kautilya.config import DATA_DIR, PROJECT_ROOT
from kautilya.scoring.ml_models import (
    load_dataset_from_csv,
    predict_isolation_forest_risk,
    predict_xgboost_risk,
    save_models,
    train_isolation_forest,
    train_test_split_by_case,
    train_xgboost,
)


def main() -> None:
    data_dir = DATA_DIR / "synthetic"
    models_dir = PROJECT_ROOT / "backend" / "models"

    print(f"Loading data from {data_dir}...")
    X, y, account_ids, case_ids = load_dataset_from_csv(data_dir)
    print(f"Dataset: X shape={X.shape}, mules={y.sum()}/{len(y)} ({y.mean():.1%})")

    # Split by case
    X_train, X_test, y_train, y_test, tr_idx, te_idx = train_test_split_by_case(
        X, y, case_ids, test_size=0.3, seed=42
    )
    print(f"Train set: {len(y_train)} accounts (mules={y_train.sum()})")
    print(f"Test set:  {len(y_test)} accounts (mules={y_test.sum()})")

    print("Training XGBoost...")
    xgb_model = train_xgboost(X_train, y_train)

    print("Training Isolation Forest...")
    if_model = train_isolation_forest(X_train, contamination=0.06)

    # Evaluate on test set
    p_xgb = predict_xgboost_risk(xgb_model, X_test) / 100.0
    y_pred_xgb = (p_xgb >= 0.5).astype(int)

    prec = precision_score(y_test, y_pred_xgb, zero_division=0)
    rec = recall_score(y_test, y_pred_xgb, zero_division=0)
    f1 = f1_score(y_test, y_pred_xgb, zero_division=0)
    roc = roc_auc_score(y_test, p_xgb)

    print(f"\n--- XGBoost Test Results (Split by Case) ---")
    print(f"Precision: {prec:.4f}")
    print(f"Recall:    {rec:.4f}")
    print(f"F1 Score:  {f1:.4f}")
    print(f"ROC-AUC:   {roc:.4f}")

    meta = {
        "precision": round(float(prec), 4),
        "recall": round(float(rec), 4),
        "f1": round(float(f1), 4),
        "roc_auc": round(float(roc), 4),
        "train_samples": len(y_train),
        "test_samples": len(y_test),
    }

    out = save_models(xgb_model, if_model, out_dir=models_dir, metadata=meta)
    print(f"\n✓ Saved model artifacts to {out}")


if __name__ == "__main__":
    main()
