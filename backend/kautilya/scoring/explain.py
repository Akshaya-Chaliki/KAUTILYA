"""SHAP-based explanations — per-account reasons for flagging.

Uses TreeExplainer (or native XGBoost Tree SHAP via pred_contribs) to quantify
feature contributions to risk scores.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Union
import numpy as np
import xgboost as xgb

try:
    import shap
    _HAS_SHAP = True
except ImportError:
    _HAS_SHAP = False

from kautilya.scoring.ml_models import FEATURE_NAMES


def explain_account(
    model: Any,
    features: Union[Dict[str, float], np.ndarray, List[float]],
    account_id: str = "",
    top_k: int = 5,
) -> List[Dict[str, Any]]:
    """Generate SHAP feature-importance explanations for *account_id*.

    Returns a list of dicts:
        [
            {
                "feature": str,
                "value": float,
                "shap_value": float,
                "contribution_pct": float,
            },
            ...
        ]
    sorted by importance descending.
    """
    if model is None:
        raise NotImplementedError("SHAP explanations not yet implemented")

    # Format feature vector
    if isinstance(features, dict):
        x_vec = np.array([[features.get(col, 0.0) for col in FEATURE_NAMES]], dtype=np.float32)
    elif isinstance(features, (list, tuple)):
        x_vec = np.array([features], dtype=np.float32)
    elif isinstance(features, np.ndarray):
        x_vec = features.reshape(1, -1) if features.ndim == 1 else features
    else:
        raise ValueError(f"Unsupported features type: {type(features)}")

    if _HAS_SHAP:
        explainer = shap.TreeExplainer(model)
        shap_vals = explainer.shap_values(x_vec)
        if isinstance(shap_vals, list):
            s_vals = shap_vals[1][0] if len(shap_vals) > 1 else shap_vals[0][0]
        elif shap_vals.ndim == 2:
            s_vals = shap_vals[0]
        else:
            s_vals = shap_vals
    else:
        # Native XGBoost Lundberg Tree SHAP implementation
        dmat = xgb.DMatrix(x_vec, feature_names=FEATURE_NAMES)
        contribs = model.get_booster().predict(dmat, pred_contribs=True)
        # Last element in each row is the expected base value / bias
        s_vals = contribs[0][:-1]

    total_magnitude = float(np.sum(np.abs(s_vals)))
    if total_magnitude == 0.0:
        total_magnitude = 1e-6

    contributions: List[Dict[str, Any]] = []
    for i, col in enumerate(FEATURE_NAMES):
        val = float(x_vec[0][i])
        s_val = float(s_vals[i])
        pct = float(abs(s_val) / total_magnitude * 100.0)
        contributions.append({
            "feature": col,
            "value": val,
            "shap_value": round(s_val, 4),
            "contribution_pct": round(pct, 2),
        })

    # Sort descending by absolute SHAP value
    contributions.sort(key=lambda item: abs(item["shap_value"]), reverse=True)
    return contributions[:top_k]
