"""Core logistic regression model for baseline risk scoring.

z = b + w₁·ptr + w₂·speed + w₃·fan_in + w₄·new_cp
R = 100 / (1 + exp(−z))

Default weights are loaded from :mod:`kautilya.config` (hand-set values).
Fitted weights can be learned on training data via :func:`fit_logistic_weights`.
"""

from __future__ import annotations

import math
from typing import Any, Dict, Optional
import numpy as np

from kautilya.config import (
    HAND_SET_LOGISTIC_BIAS,
    HAND_SET_LOGISTIC_W_FAN_IN,
    HAND_SET_LOGISTIC_W_NEW_CP,
    HAND_SET_LOGISTIC_W_PTR,
    HAND_SET_LOGISTIC_W_SPEED,
    LOGISTIC_BIAS,
    LOGISTIC_W_FAN_IN,
    LOGISTIC_W_NEW_CP,
    LOGISTIC_W_PTR,
    LOGISTIC_W_SPEED,
)
from kautilya.features.behaviour import AccountFeatures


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
    if weights is not None:
        b = weights.get("bias", LOGISTIC_BIAS)
        w1 = weights.get("w_ptr", LOGISTIC_W_PTR)
        w2 = weights.get("w_speed", LOGISTIC_W_SPEED)
        w3 = weights.get("w_fan_in", LOGISTIC_W_FAN_IN)
        w4 = weights.get("w_new_cp", LOGISTIC_W_NEW_CP)
    else:
        b = LOGISTIC_BIAS
        w1 = LOGISTIC_W_PTR
        w2 = LOGISTIC_W_SPEED
        w3 = LOGISTIC_W_FAN_IN
        w4 = LOGISTIC_W_NEW_CP

    return (
        b
        + w1 * f.ptr
        + w2 * f.speed
        + w3 * f.fan_in
        + w4 * f.new_counterparty
    )


def logistic_risk(
    f: AccountFeatures,
    weights: Optional[Dict[str, float]] = None,
) -> float:
    """Return risk score *R* ∈ [0, 100] from behavioural features."""
    z = logistic_z(f, weights=weights)
    return 100.0 / (1.0 + math.exp(-z))
