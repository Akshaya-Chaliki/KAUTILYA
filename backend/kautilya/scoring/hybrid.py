"""Phase 2 risk ranking and exact tree contributions in raw margin space."""
from functools import lru_cache
from pathlib import Path
import numpy as np
import xgboost as xgb

from .ml_models import (FEATURE_NAMES, MODELS_DIR, feature_matrix, load_models,
                        predict_isolation_forest_risk, predict_xgboost_risk)
from .rules import ALL_RULES

VERSION = "hybrid-v1"
WEIGHTS = {"rules": 0.20, "xgboost": 0.65, "isolation": 0.15}


@lru_cache(maxsize=2)
def _cached_models(directory, stamps):
    return load_models(directory)


def score_accounts(features, flags, graph, pr, bc, models=None, models_dir=None):
    if models is None:
        directory = Path(models_dir or MODELS_DIR)
        files = ("metadata.json", "xgboost_model.joblib", "isolation_forest.joblib")
        models = _cached_models(directory, tuple((directory / f).stat().st_mtime_ns for f in files))
    classifier, forest, meta = models
    if meta.get("features", FEATURE_NAMES) != FEATURE_NAMES:
        raise ValueError("Feature order mismatch")
    matrix, ids, values = feature_matrix(features, graph, pr, bc)
    probabilities = predict_xgboost_risk(classifier, matrix)
    anomalies = predict_isolation_forest_risk(forest, matrix)
    # XGBoost returns exact TreeSHAP with a final bias column.
    contributions = classifier.get_booster().predict(
        xgb.DMatrix(matrix, nthread=1), pred_contribs=True, approx_contribs=False
    )
    if not all(np.isfinite(a).all() for a in (probabilities, anomalies, contributions)):
        raise ValueError("Invalid scoring output")
    if not np.allclose(100 / (1 + np.exp(-contributions.sum(axis=1))), probabilities, atol=0.001):
        raise ValueError("SHAP reconstruction failed")
    scores, details = {}, {}
    for i, aid in enumerate(ids):
        parts = dict(rules=100 * len(flags.get(aid, [])) / len(ALL_RULES),
                     xgboost=float(probabilities[i]), isolation=float(anomalies[i]))
        scores[aid] = sum(parts[k] * w for k, w in WEIGHTS.items())
        terms = contributions[i, :-1]
        total = float(np.abs(terms).sum()) or 1.0
        reasons = [
            dict(feature=name, value=values[aid][name], shap_value=float(term),
                 contribution_pct=100 * abs(float(term)) / total,
                 method="xgboost_tree_shap", model_version=VERSION)
            for name, term in zip(FEATURE_NAMES, terms, strict=True)
        ]
        details[aid] = dict(components=parts, weights=WEIGHTS, version=VERSION,
                            base_margin=float(contributions[i, -1]),
                            reasons=sorted(reasons, key=lambda r: -abs(r["shap_value"])))
    return scores, details
