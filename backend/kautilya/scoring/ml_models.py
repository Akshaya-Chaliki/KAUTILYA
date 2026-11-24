"""XGBoost + Isolation Forest ensemble; blended risk score.

TODO: Implement in the next step — requires labelled training data from
the synthetic-data generator.
"""

from __future__ import annotations

from typing import Any


def train_xgboost(X: Any, y: Any) -> Any:
    """Train an XGBoost classifier on labelled features."""
    raise NotImplementedError("XGBoost training not yet implemented")


def train_isolation_forest(X: Any) -> Any:
    """Train an Isolation Forest for anomaly detection."""
    raise NotImplementedError("Isolation Forest training not yet implemented")


def blended_score(
    xgb_score: float, iso_score: float, alpha: float = 0.7
) -> float:
    """Blend XGBoost and Isolation Forest scores.

    TODO: ``alpha * xgb_score + (1 - alpha) * iso_score``
    """
    raise NotImplementedError("Blended scoring not yet implemented")
