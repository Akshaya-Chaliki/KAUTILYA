"""Intelligence output contract.

.. important::

    This module defines **only** the response schema for intelligence
    results.  Actual risk scores, indicators, and analysis will be
    supplied by a **future detection engine** (graph analysis, ML models,
    rule-based engine, etc.).

    Kautilya does **NOT** fabricate or hard-code risk assessments.
    Any endpoint that returns an ``IntelligenceResponse`` **MUST** be
    backed by a real, integrated detection engine.
"""

from datetime import datetime
from decimal import Decimal
from enum import Enum

from pydantic import BaseModel, Field


class RiskLevel(str, Enum):
    """Discrete risk classification returned by the detection engine."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class IntelligenceResponse(BaseModel):
    """Intelligence result returned to the requesting bank.

    Every field in this schema will be populated by a future detection
    engine — **not** by the transaction ingestion API.

    Attributes:
        alert_id:
            Unique identifier for this alert.
        related_transaction_ids:
            Transaction IDs that contributed to this alert.
        risk_score:
            Numeric risk score from 0 (no risk) to 100 (highest risk).
            Computed by the detection engine.
        risk_level:
            Categorical risk classification derived from risk_score.
        suspicious_indicators:
            Machine-readable indicator codes
            (e.g. ``RAPID_MOVEMENT``, ``STRUCTURING``).
        explanations:
            Human-readable explanations for each indicator.
        related_accounts:
            Account identifiers involved in the suspicious pattern.
        investigation_required:
            Whether a human investigator should review this alert.
        recommended_actions:
            Suggested next steps for the compliance team.
        analyzed_at:
            Timestamp when the detection engine performed the analysis.
        engine_version:
            Semantic version of the detection engine that produced
            this result (e.g. ``"1.0.0"``).
    """

    alert_id: str = Field(
        ..., description="Unique alert identifier",
    )
    related_transaction_ids: list[str] = Field(
        ..., description="Transaction IDs linked to this alert",
    )
    risk_score: Decimal = Field(
        ..., ge=0, le=100,
        description="Numeric risk score (0–100), computed by the detection engine",
    )
    risk_level: RiskLevel = Field(
        ..., description="Categorical risk classification",
    )
    suspicious_indicators: list[str] = Field(
        ..., description="Machine-readable indicator codes",
    )
    explanations: list[str] = Field(
        ..., description="Human-readable explanations of each indicator",
    )
    related_accounts: list[str] = Field(
        ..., description="Account IDs involved in the suspicious pattern",
    )
    investigation_required: bool = Field(
        ..., description="Whether human review is recommended",
    )
    recommended_actions: list[str] = Field(
        ..., description="Suggested next steps for the compliance team",
    )
    analyzed_at: datetime = Field(
        ..., description="When the detection engine performed the analysis",
    )
    engine_version: str = Field(
        ..., description="Semantic version of the detection engine",
    )
