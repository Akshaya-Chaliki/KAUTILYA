"""Core logistic regression model for baseline risk scoring.

z = b + w₁·ptr + w₂·speed + w₃·fan_in + w₄·new_cp
R = 100 / (1 + exp(−z))

Default weights are loaded from :mod:`kautilya.config` (hand-set values used by
the fallback path when ``pipeline.run_case(..., use_ml=False)`` runs).
Fitted weights can be learned on training data via :func:`fit_logistic_weights`.
"""

from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from kautilya import config as app_config
from kautilya.config import (
    LOGISTIC_BIAS,
    LOGISTIC_W_FAN_IN,
    LOGISTIC_W_NEW_CP,
    LOGISTIC_W_PTR,
    LOGISTIC_W_SPEED,
    MODELS_DIR,
    classify_risk,
    get_risk_policy,
    round_risk_score,
)
from kautilya.features.behaviour import AccountFeatures

DEPLOYED_MODEL_ID: str = "logistic-behaviour-v2"
DEPLOYED_FEATURE_SCHEMA: str = "behaviour-v2-logistic-4f"
DEPLOYED_FEATURE_NAMES: Tuple[str, ...] = (
    "ptr",
    "speed",
    "fan_in",
    "new_counterparty",
)
DEPLOYED_FORMULA: str = (
    "z = bias + w_ptr*ptr + w_speed*speed + w_fan_in*fan_in "
    "+ w_new_cp*new_counterparty; R = 100 / (1 + exp(-z))"
)

_FEATURE_DESCRIPTIONS: List[Dict[str, str]] = [
    {
        "name": "ptr",
        "weight_key": "w_ptr",
        "description": "Pass-through ratio (outflow relative to inflow).",
    },
    {
        "name": "speed",
        "weight_key": "w_speed",
        "description": "Forwarding speed from the latest preceding credit to cumulative debits reaching half of inflow.",
    },
    {
        "name": "fan_in",
        "weight_key": "w_fan_in",
        "description": "Normalized distinct incoming counterparty count.",
    },
    {
        "name": "new_counterparty",
        "weight_key": "w_new_cp",
        "description": "Share or indicator of newly encountered counterparties.",
    },
]


def _sigmoid_100(z: float) -> float:
    """Return 100 * sigmoid(z), avoiding overflow for large negative logits."""
    if z >= -700.0:
        return 100.0 / (1.0 + math.exp(-z))
    ez = math.exp(z)
    return 100.0 * ez / (1.0 + ez)


def get_deployed_weights(
    weights: Optional[Dict[str, float]] = None,
) -> Dict[str, float]:
    """Return the canonical float coefficient mapping for the logistic scorer."""
    base = {
        "bias": float(LOGISTIC_BIAS),
        "w_ptr": float(LOGISTIC_W_PTR),
        "w_speed": float(LOGISTIC_W_SPEED),
        "w_fan_in": float(LOGISTIC_W_FAN_IN),
        "w_new_cp": float(LOGISTIC_W_NEW_CP),
    }
    if weights is not None:
        for key in base:
            if key in weights and weights[key] is not None:
                base[key] = float(weights[key])
    return base


def fit_logistic_weights(X_sub: np.ndarray, y: np.ndarray) -> Dict[str, float]:
    """Fit logistic regression weights on training features [ptr, speed, fan_in, new_counterparty].

    Returns:
        Dict of fitted weights: bias, w_ptr, w_speed, w_fan_in, w_new_cp.
    """
    from sklearn.linear_model import LogisticRegression

    clf = LogisticRegression(class_weight="balanced", random_state=42, max_iter=500)
    clf.fit(X_sub, y)

    coefs = clf.coef_[0]
    intercept = float(clf.intercept_[0])

    return {
        "bias": round(intercept, 4),
        "w_ptr": round(float(coefs[0]), 4),
        "w_speed": round(float(coefs[1]), 4),
        "w_fan_in": round(float(coefs[2]), 4),
        "w_new_cp": round(float(coefs[3]), 4),
    }


def logistic_z(
    f: AccountFeatures,
    weights: Optional[Dict[str, float]] = None,
) -> float:
    """Compute the raw logistic *z*-score for an account."""
    w = get_deployed_weights(weights)
    return (
        w["bias"]
        + w["w_ptr"] * f.ptr
        + w["w_speed"] * f.speed
        + w["w_fan_in"] * f.fan_in
        + w["w_new_cp"] * f.new_counterparty
    )


def logistic_risk(
    f: AccountFeatures,
    weights: Optional[Dict[str, float]] = None,
) -> float:
    """Return risk score *R* ∈ [0, 100] from behavioural features."""
    return _sigmoid_100(logistic_z(f, weights=weights))


def reconstruct_logistic_risk(
    feature_values: Dict[str, float],
    weights: Optional[Dict[str, float]] = None,
) -> float:
    """Reconstruct risk score *R* ∈ [0, 100] from a plain feature dictionary."""
    w = get_deployed_weights(weights)
    z = (
        w["bias"]
        + w["w_ptr"] * float(feature_values.get("ptr", 0.0))
        + w["w_speed"] * float(feature_values.get("speed", 0.0))
        + w["w_fan_in"] * float(feature_values.get("fan_in", 0.0))
        + w["w_new_cp"] * float(feature_values.get("new_counterparty", 0.0))
    )
    return _sigmoid_100(z)


def compute_model_version_hash(
    weights: Optional[Dict[str, float]] = None,
    *,
    flag_threshold: Optional[float] = None,
    medium_threshold: Optional[float] = None,
    feature_names: Tuple[str, ...] = DEPLOYED_FEATURE_NAMES,
    model_id: str = DEPLOYED_MODEL_ID,
) -> str:
    """Return deterministic SHA-256 digest of the deployed scorer spec and active thresholds."""
    policy = get_risk_policy(
        flag_threshold=app_config.FLAG_THRESHOLD
        if flag_threshold is None
        else flag_threshold,
        medium_threshold=app_config.MEDIUM_RISK_THRESHOLD
        if medium_threshold is None
        else medium_threshold,
    )
    spec = {
        "model_id": model_id,
        "feature_schema": DEPLOYED_FEATURE_SCHEMA,
        "features": list(feature_names),
        "formula": DEPLOYED_FORMULA,
        "weights": get_deployed_weights(weights),
        "risk_policy_version": policy["version"],
        "flag_threshold": policy["flag_threshold"],
        "medium_threshold": policy["medium_threshold"],
    }
    encoded = json.dumps(spec, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def explain_logistic_score(
    f: AccountFeatures,
    weights: Optional[Dict[str, float]] = None,
    *,
    flag_threshold: Optional[float] = None,
    medium_threshold: Optional[float] = None,
) -> Dict[str, Any]:
    """Return the logistic score together with exact additive log-odds terms and spec hash."""
    w = get_deployed_weights(weights)
    policy = get_risk_policy(
        flag_threshold=app_config.FLAG_THRESHOLD
        if flag_threshold is None
        else flag_threshold,
        medium_threshold=app_config.MEDIUM_RISK_THRESHOLD
        if medium_threshold is None
        else medium_threshold,
    )
    high_cut = float(policy["flag_threshold"])
    med_cut = float(policy["medium_threshold"])

    raw_terms = [
        ("ptr", float(f.ptr), w["w_ptr"], w["w_ptr"] * float(f.ptr)),
        ("speed", float(f.speed), w["w_speed"], w["w_speed"] * float(f.speed)),
        ("fan_in", float(f.fan_in), w["w_fan_in"], w["w_fan_in"] * float(f.fan_in)),
        (
            "new_counterparty",
            float(f.new_counterparty),
            w["w_new_cp"],
            w["w_new_cp"] * float(f.new_counterparty),
        ),
    ]
    z = w["bias"] + sum(t[3] for t in raw_terms)
    score = _sigmoid_100(z)
    rounded = round_risk_score(score)
    total_abs = sum(abs(t[3]) for t in raw_terms) or 1e-6

    terms = [
        {
            "feature": name,
            "value": round(val, 4),
            "weight": wt,
            "log_odds_term": round(contrib, 4),
            "contribution_pct": round(abs(contrib) / total_abs * 100.0, 2),
        }
        for name, val, wt, contrib in sorted(
            raw_terms, key=lambda t: abs(t[3]), reverse=True
        )
    ]
    return {
        "model_version": DEPLOYED_MODEL_ID,
        "model_hash": compute_model_version_hash(
            w, flag_threshold=high_cut, medium_threshold=med_cut
        ),
        "output_space": "log_odds",
        "method": "logistic_weighted_term",
        "bias": w["bias"],
        "z": z,
        "risk_score": score,
        "rounded_score": rounded,
        "risk_level": classify_risk(
            rounded, flag_threshold=high_cut, medium_threshold=med_cut
        ),
        "flag_threshold": high_cut,
        "medium_threshold": med_cut,
        "is_calibrated_probability": False,
        "terms": terms,
    }


def _load_optional_json(path: Path) -> Optional[Dict[str, Any]]:
    if not path.exists():
        return None
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else None
    except (OSError, ValueError):
        return None


def get_deployed_model_card(
    *,
    eval_metrics_path: Optional[Path] = None,
    research_metadata_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return a structured model card describing the logistic fallback.

    Any stored ML blend artifacts from ``backend/models/metadata.json`` are
    returned separately under ``research_comparison`` with ``deployed_in_api=False``.
    """
    weights = get_deployed_weights()
    policy = get_risk_policy(
        flag_threshold=app_config.FLAG_THRESHOLD,
        medium_threshold=app_config.MEDIUM_RISK_THRESHOLD,
    )
    high_cut = float(policy["flag_threshold"])
    med_cut = float(policy["medium_threshold"])
    model_hash = compute_model_version_hash(
        weights, flag_threshold=high_cut, medium_threshold=med_cut
    )

    metrics_file = eval_metrics_path or (MODELS_DIR / "deployed_eval_metrics.json")
    deployed_eval = _load_optional_json(metrics_file)
    if deployed_eval is None:
        evaluation_block: Dict[str, Any] = {
            "status": "not_yet_measured",
            "evaluated_model": DEPLOYED_MODEL_ID,
            "evaluated_threshold": high_cut,
            "artifact_path": str(metrics_file.name),
            "note": (
                "No saved evaluation artifact found for the deployed API threshold. "
                "Run `python -m evaluation.evaluate` from `backend/` to generate "
                "synthetic-split precision, recall, F1, FPR, FDR, and alert-burden metrics."
            ),
        }
    else:
        evaluation_block = {"status": "measured", **deployed_eval}

    meta_file = research_metadata_path or (MODELS_DIR / "metadata.json")
    raw_meta = _load_optional_json(meta_file)
    research_block: Optional[Dict[str, Any]] = None
    if raw_meta is not None:
        research_block = {
            "deployed_in_api": False,
            "artifact_role": "synthetic_research_comparison",
            "validation_scope": raw_meta.get(
                "validation_scope", "synthetic research; not deployed API score"
            ),
            "feature_schema": raw_meta.get("feature_schema"),
            "feature_count": len(raw_meta.get("features") or []),
            "blend_weights": raw_meta.get("weights"),
            "blend_threshold": raw_meta.get("flag_threshold"),
            "fitted_logistic_weights": raw_meta.get("fitted_logistic_weights"),
            "recorded_metrics": {
                "precision": raw_meta.get("precision"),
                "recall": raw_meta.get("recall"),
                "f1": raw_meta.get("f1"),
            },
            "note": (
                "Previously recorded synthetic-split blend experiment only; "
                "not live-system accuracy and not used by the default API route."
            ),
        }

    return {
        "model_id": DEPLOYED_MODEL_ID,
        "model_type": "hand_set_logistic_scorer",
        "deployed_in_api": True,
        "use_ml_default": True,
        "role": "fallback",
        "serving_entrypoint": "kautilya.pipeline.run_case (explicit use_ml=False or degraded mode)",
        "model_hash": model_hash,
        "feature_schema": DEPLOYED_FEATURE_SCHEMA,
        "features": [
            {**entry, "weight": weights[entry["weight_key"]]}
            for entry in _FEATURE_DESCRIPTIONS
        ],
        "formula": DEPLOYED_FORMULA,
        "weights": weights,
        "flag_threshold": high_cut,
        "medium_threshold": med_cut,
        "risk_policy": policy,
        "is_calibrated_probability": False,
        "data_scope": (
            "Hand-set coefficients authored for synthetic cyber-fraud tracing scenarios. "
            "Not trained or calibrated on operational banking ground truth."
        ),
        "intended_use": (
            "Deterministic behavioral prioritization of accounts inside an investigator "
            "review queue, paired with exact log-odds term explanations and rule flags."
        ),
        "out_of_scope_uses": [
            "Automated account freezing or fund restraint without Maker-Checker human approval.",
            "Interpreting the 0-100 score as a calibrated probability of fraud or guilt.",
            "Adjudicatory, evidentiary, or standalone filing decisions without source verification.",
            "Unvalidated deployment on live production bank feeds without site-specific evaluation.",
        ],
        "failure_cases": [
            "High-throughput legitimate hubs (merchants, payroll, aggregators, cash-management accounts) can exhibit elevated ptr and fan_in and trigger false positives.",
            "Low-and-slow layering ('smurfing' with long dwell times) depresses speed and may fall below flag_threshold.",
            "Coarse, missing, or skewed timestamps distort dwell-time and speed calculations.",
            "Single-hop or sparse-history accounts have noisy counterparty ratios.",
            "Sign divergence vs. synthetic fitted baseline: deployed w_fan_in is positive (+1.1) while the offline synthetic logistic fit in metadata.json assigned a negative weight (-3.6476); verify feature directionality before calibrating on real labeled data.",
        ],
        "evaluation": evaluation_block,
        "research_comparison": research_block,
    }
