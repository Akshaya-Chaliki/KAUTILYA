
"""FastAPI app entry point; CORS allows ``http://localhost:5173``.

All case data is kept **in memory** — no database in this step.
"""

from __future__ import annotations

import csv
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from kautilya.api.roles import Role, require_supervisor

from kautilya.api.schemas import (
    AlertItem,
    AlertsResponse,
    CaseLoadResponse,
    CytoscapeEdge,
    CytoscapeNode,
    FreezeApprovalRequest,
    FreezeApprovalResponse,
    FreezeItem,
    FreezeListResponse,
    GraphResponse,
    HealthResponse,
)
from kautilya.config import SAMPLE_DIR
from kautilya.audit.log import audit_log
from kautilya.ingestion.validator import Transaction
from kautilya.pipeline import run_case

app = FastAPI(title="Kautilya", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── In-memory stores ────────────────────────────────────────────────

_cases: Dict[str, Dict[str, Any]] = {}
_approvals: List[FreezeApprovalResponse] = []


# ── Helpers ──────────────────────────────────────────────────────────


def _load_sample_data() -> tuple[
    list[Transaction], dict[str, str], set[str], set[str]
]:
    """Read accounts + transactions from the sample CSVs."""
    acct_path = SAMPLE_DIR / "accounts.csv"
    txn_path = SAMPLE_DIR / "transactions.csv"

    account_types: dict[str, str] = {}
    with open(acct_path, newline="") as fh:
        for row in csv.DictReader(fh):
            account_types[row["account_id"]] = row["account_type"]

    transactions: list[Transaction] = []
    with open(txn_path, newline="") as fh:
        for row in csv.DictReader(fh):
            transactions.append(
                Transaction(
                    txn_id=row["txn_id"],
                    from_account=row["from_account"],
                    to_account=row["to_account"],
                    amount=int(row["amount"]),
                    timestamp=row["timestamp"],
                    channel=row["channel"],
                )
            )

    victims = {a for a, t in account_types.items() if t == "victim"}
    offramps = {a for a, t in account_types.items() if t == "offramp"}
    return transactions, account_types, victims, offramps


# ── Endpoints ────────────────────────────────────────────────────────


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness probe."""
    return HealthResponse(status="ok", version="0.1.0")


@app.post("/cases/demo/load", response_model=CaseLoadResponse)
def load_demo() -> CaseLoadResponse:
    """Load the sample case, run the pipeline, return a case_id."""
    txns, acct_types, victims, offramps = _load_sample_data()
    result = run_case(txns, acct_types, victims, offramps)
    case_id = str(uuid.uuid4())
    _cases[case_id] = {
        "result": result,
        "account_types": acct_types,
        "transactions": txns,
    }
    return CaseLoadResponse(
        case_id=case_id,
        num_transactions=len(txns),
        num_accounts=len(acct_types),
    )


@app.get("/cases/{case_id}/alerts", response_model=AlertsResponse)
def get_alerts(case_id: str) -> AlertsResponse:
    """Return risk-sorted alerts for the case."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    res = _cases[case_id]["result"]
    alerts: list[AlertItem] = []
    for aid, score in sorted(
        res["scores"].items(), key=lambda x: x[1], reverse=True
    ):
        flags = res["rule_flags"].get(aid, [])
        alerts.append(
            AlertItem(
                account_id=aid,
                risk_score=round(score, 2),
                rules=[{"name": f.name, "reason": f.reason} for f in flags],
            )
        )
    return AlertsResponse(case_id=case_id, alerts=alerts)


@app.get("/cases/{case_id}/graph", response_model=GraphResponse)
def get_graph(case_id: str) -> GraphResponse:
    """Return nodes + edges in Cytoscape.js-compatible JSON."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    res = _cases[case_id]["result"]
    txns = _cases[case_id]["transactions"]
    acct_types = _cases[case_id]["account_types"]
    features = res["features"]
    scores = res["scores"]

    seen: set[str] = set()
    for t in txns:
        seen.add(t.from_account)
        seen.add(t.to_account)

    nodes = [
        CytoscapeNode(
            data={
                "id": aid,
                "type": acct_types.get(aid, "unknown"),
                "risk_score": round(scores.get(aid, 0.0), 2),
                "inflow": features[aid].inflow if aid in features else 0,
                "outflow": features[aid].outflow if aid in features else 0,
            }
        )
        for aid in sorted(seen)
    ]
    edges = [
        CytoscapeEdge(
            data={
                "id": t.txn_id,
                "source": t.from_account,
                "target": t.to_account,
                "amount": t.amount,
                "timestamp": t.timestamp,
            }
        )
        for t in txns
    ]
    return GraphResponse(case_id=case_id, nodes=nodes, edges=edges)


@app.get("/cases/{case_id}/freeze-list", response_model=FreezeListResponse)
def get_freeze_list(case_id: str) -> FreezeListResponse:
    """Return the prioritised freeze list for the case."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    res = _cases[case_id]["result"]
    recovery = res["recovery"]
    fl = res["freeze_list"]

    items = [
        FreezeItem(
            account_id=e.account_id,
            balance=e.balance,
            risk=round(e.risk, 2),
            priority=round(e.priority, 2),
        )
        for e in fl
    ]
    return FreezeListResponse(
        case_id=case_id,
        total_recoverable=recovery.total_recoverable,
        recovery_share=round(recovery.recovery_share, 4),
        freeze_list=items,
    )


@app.post("/freeze/approve", response_model=FreezeApprovalResponse)
def approve_freeze(
    req: FreezeApprovalRequest,
    role: Role = Depends(require_supervisor),
) -> FreezeApprovalResponse:
    """Record an investigator's approval (does NOT trigger a real action)."""
    if req.case_id not in _cases:
        raise HTTPException(404, "Case not found")
    approval = FreezeApprovalResponse(
        case_id=req.case_id,
        account_id=req.account_id,
        investigator=req.investigator,
        approved_at=datetime.now(timezone.utc).isoformat(),
    )
    _approvals.append(approval)
    audit_log.log_action(
        action="approve",
        actor=req.investigator,
        case_id=req.case_id,
        account_id=req.account_id,
        model_version="v1.0.0",
        details={"approved_at": approval.approved_at},
        timestamp=approval.approved_at,
    )
    return approval
