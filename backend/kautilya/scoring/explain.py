"""SHAP-based explanations — per-account reasons for flagging.

TODO: Implement once XGBoost and Isolation Forest models are trained.
"""

from __future__ import annotations

from typing import Any, Dict, List


def explain_account(
    model: Any,
    features: Dict[str, float],
    account_id: str,
) -> List[Dict[str, Any]]:
    """Generate SHAP feature-importance explanations for *account_id*.

    TODO: Return a list of ``{feature, value, shap_value}`` dicts.
    """
    raise NotImplementedError("SHAP explanations not yet implemented")
