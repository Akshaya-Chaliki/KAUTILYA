"""Core logistic regression model for baseline risk scoring.

z = b + w₁·ptr + w₂·speed + w₃·fan_in + w₄·new_cp
R = 100 / (1 + exp(−z))

Weights are loaded from :mod:`kautilya.config`.
"""

from __future__ import annotations

import math

from kautilya.config import (
    LOGISTIC_BIAS,
    LOGISTIC_W_FAN_IN,
    LOGISTIC_W_NEW_CP,
    LOGISTIC_W_PTR,
    LOGISTIC_W_SPEED,
)
from kautilya.features.behaviour import AccountFeatures


def logistic_z(f: AccountFeatures) -> float:
    """Compute the raw logistic *z*-score for an account."""
    return (
        LOGISTIC_BIAS
        + LOGISTIC_W_PTR * f.ptr
        + LOGISTIC_W_SPEED * f.speed
        + LOGISTIC_W_FAN_IN * f.fan_in
        + LOGISTIC_W_NEW_CP * f.new_counterparty
    )


def logistic_risk(f: AccountFeatures) -> float:
    """Return risk score *R* ∈ [0, 100] from behavioural features."""
    z = logistic_z(f)
    return 100.0 / (1.0 + math.exp(-z))
