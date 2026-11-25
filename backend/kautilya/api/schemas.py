"""Pydantic request / response models for the Kautilya API."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


# ── Health ───────────────────────────────────────────────────────────


class HealthResponse(BaseModel):
    """GET /health."""

    status: str
    version: str


# ── Cases ────────────────────────────────────────────────────────────


class CaseLoadResponse(BaseModel):
    """POST /cases/demo/load."""

    case_id: str
    num_transactions: int
    num_accounts: int


# ── Explainability / Legal ──────────────────────────────────────────


class ShapReason(BaseModel):
    """One SHAP feature attribution entry for an account."""

    feature: str
    value: float
    shap_value: float
    contribution_pct: float


class LegalCitation(BaseModel):
    """Retrieved legal statute citation from LegalRAG."""

    rank: int
    document: str
    section: str
    chunk_id: str
    score: float
    text: str


# ── Alerts ───────────────────────────────────────────────────────────


class AlertItem(BaseModel):
    """One flagged account with its risk score, role, SHAP reasons, and fired rules."""

    account_id: str
    risk_score: float
    rules: List[Dict[str, str]]
    role: str = "unknown"
    inflow: int = 0
    outflow: int = 0
    ptr: float = 0.0
    dwell_minutes: Optional[float] = None
    risk_level: str = "LOW"
    alert_text: str = ""
    shap_reasons: List[ShapReason] = Field(default_factory=list)


class AlertsResponse(BaseModel):
    """GET /cases/{id}/alerts."""

    case_id: str
    alerts: List[AlertItem]


# ── Graph (Cytoscape-compatible) ─────────────────────────────────────


class CytoscapeNode(BaseModel):
    """Cytoscape.js node wrapper."""

    data: Dict[str, Any]


class CytoscapeEdge(BaseModel):
    """Cytoscape.js edge wrapper."""

    data: Dict[str, Any]


class GraphResponse(BaseModel):
    """GET /cases/{id}/graph."""

    case_id: str
    nodes: List[CytoscapeNode]
    edges: List[CytoscapeEdge]
    top_collector: str = ""
    victim_offramp_paths: List[List[str]] = Field(default_factory=list)


# ── Account Detail ──────────────────────────────────────────────────


class AccountDetailResponse(BaseModel):
    """GET /cases/{id}/accounts/{account_id}."""

    case_id: str
    account_id: str
    role: str
    balance: int
    inflow: int
    outflow: int
    ptr: float
    retention: float
    dwell_minutes: Optional[float] = None
    speed: float
    unrelated_senders: int
    fan_in: float
    risk_score: float
    risk_level: str
    rules: List[Dict[str, str]]
    shap_reasons: List[ShapReason]
    legal_citations: List[LegalCitation]
    crypto_match: Optional[Dict[str, Any]] = None


# ── Replay ──────────────────────────────────────────────────────────


class ReplayStep(BaseModel):
    """One chronological transaction step with server-computed balances."""

    step: int
    txn_id: str
    from_account: str
    to_account: str
    amount: int
    timestamp: str
    channel: str
    cumulative_balances: Dict[str, int]
    active_accounts: List[str]


class ReplayResponse(BaseModel):
    """GET /cases/{id}/replay."""

    case_id: str
    total_steps: int
    steps: List[ReplayStep]


# ── Freeze list ──────────────────────────────────────────────────────


class FreezeItem(BaseModel):
    """One entry in the freeze-list response."""

    account_id: str
    balance: int
    risk: float
    priority: float


class FreezeListResponse(BaseModel):
    """GET /cases/{id}/freeze-list."""

    case_id: str
    total_recoverable: int
    recovery_share: float
    freeze_list: List[FreezeItem]
    approved_accounts: List[str] = Field(default_factory=list)


# ── What-if delay simulation ────────────────────────────────────────


class WhatIfResponse(BaseModel):
    """GET /cases/{id}/what-if."""

    case_id: str
    delay_hours: float
    delay_minutes: float
    freeze_accounts: List[str]
    immediate_recoverable: int
    delayed_recoverable: int
    leakage: int
    leakage_pct: float


# ── Freeze approval ─────────────────────────────────────────────────


class FreezeApprovalRequest(BaseModel):
    """POST /freeze/approve — body."""

    case_id: str
    account_id: str
    investigator: str


class FreezeApprovalResponse(BaseModel):
    """POST /freeze/approve — response (does NOT trigger a real action)."""

    case_id: str
    account_id: str
    investigator: str
    approved_at: str


# ── Audit verification ──────────────────────────────────────────────


class AuditVerifyResponse(BaseModel):
    """GET /audit/verify."""

    valid: bool
    tampered_index: Optional[int] = None
    total_records: int
    latest_hash: Optional[str] = None
