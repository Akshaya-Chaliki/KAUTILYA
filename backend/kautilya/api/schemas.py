"""Pydantic request / response models for the Kautilya API."""

from __future__ import annotations

from typing import Any, Dict, List

from pydantic import BaseModel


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


# ── Alerts ───────────────────────────────────────────────────────────


class AlertItem(BaseModel):
    """One flagged account with its risk score and fired rules."""

    account_id: str
    risk_score: float
    rules: List[Dict[str, str]]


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
