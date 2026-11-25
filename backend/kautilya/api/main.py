"""FastAPI app entry point; CORS allows local dev/prod origins.

All case data is kept **in memory** — no database in this step.
"""

from __future__ import annotations

import csv
import uuid
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from kautilya.api.roles import Role, require_supervisor
from kautilya.api.schemas import (
    AccountDetailResponse,
    AlertItem,
    AlertsResponse,
    AuditVerifyResponse,
    CaseLoadResponse,
    CytoscapeEdge,
    CytoscapeNode,
    FreezeApprovalRequest,
    FreezeApprovalResponse,
    FreezeItem,
    FreezeListResponse,
    GraphResponse,
    HealthResponse,
    LegalCitation,
    ReplayResponse,
    ReplayStep,
    ShapReason,
    WhatIfResponse,
)
from kautilya.audit.log import audit_log
from kautilya.config import (
    FLAG_THRESHOLD,
    LOGISTIC_W_FAN_IN,
    LOGISTIC_W_NEW_CP,
    LOGISTIC_W_PTR,
    LOGISTIC_W_SPEED,
    SAMPLE_DIR,
)
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.graph.analysis import trace_paths
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import Transaction
from kautilya.legal_rag.rag import get_legal_rag
from kautilya.pipeline import run_case
from kautilya.recovery.freeze_list import what_if
from kautilya.scoring.explain import explain_account
from kautilya.scoring.ml_models import extract_features, load_models

app = FastAPI(title="Kautilya", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── In-memory stores ────────────────────────────────────────────────

_cases: Dict[str, Dict[str, Any]] = {}
_approvals: List[FreezeApprovalResponse] = []


# ── Helpers ──────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _get_cached_xgb_model() -> Optional[Any]:
    """Load XGBoost model once for local SHAP attribution explanations."""
    try:
        xgb_model, _, _ = load_models()
        return xgb_model
    except Exception:
        return None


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


def _risk_level(score: float) -> str:
    if score >= FLAG_THRESHOLD:
        return "HIGH"
    if score >= 30.0:
        return "MEDIUM"
    return "LOW"


def _compute_shap_for_case(
    txns: List[Transaction],
    acct_types: Dict[str, str],
    features: Dict[str, Any],
) -> Dict[str, List[ShapReason]]:
    """Compute SHAP reasons using XGBoost model or deterministic logistic terms."""
    xgb_model = _get_cached_xgb_model()
    out: Dict[str, List[ShapReason]] = {}

    if xgb_model is not None:
        try:
            _, aids, feat_by_acct = extract_features(txns, acct_types)
            for aid in aids:
                raw = explain_account(xgb_model, feat_by_acct[aid], account_id=aid, top_k=5)
                out[aid] = [ShapReason(**item) for item in raw]
            return out
        except Exception:
            pass

    # Deterministic fallback: normalized logistic linear terms
    for aid, feat in features.items():
        terms = [
            ("ptr", float(feat.ptr), LOGISTIC_W_PTR * float(feat.ptr)),
            ("speed", float(feat.speed), LOGISTIC_W_SPEED * float(feat.speed)),
            ("fan_in", float(feat.fan_in), LOGISTIC_W_FAN_IN * float(feat.fan_in)),
            (
                "new_counterparty",
                float(feat.new_counterparty),
                LOGISTIC_W_NEW_CP * float(feat.new_counterparty),
            ),
        ]
        total = sum(abs(t[2]) for t in terms) or 1e-6
        terms.sort(key=lambda t: abs(t[2]), reverse=True)
        out[aid] = [
            ShapReason(
                feature=name,
                value=round(val, 4),
                shap_value=round(contrib, 4),
                contribution_pct=round(abs(contrib) / total * 100.0, 2),
            )
            for name, val, contrib in terms
        ]
    return out


def _build_alert_text(
    aid: str,
    role: str,
    score: float,
    rules: List[Dict[str, str]],
) -> str:
    """Deterministic alert summary formatted exclusively from backend numbers."""
    level = _risk_level(score)
    if level == "HIGH":
        reasons = "; ".join(r["reason"] for r in rules) if rules else "elevated behavioural risk"
        return f"HIGH RISK — Account {aid} ({role}) scored {score:.2f}/100: {reasons}."
    if level == "MEDIUM":
        return f"MEDIUM RISK — Account {aid} ({role}) scored {score:.2f}/100 under observation."
    return f"LOW RISK — Account {aid} ({role}) scored {score:.2f}/100."


def _get_legal_citations_for_account(
    role: str,
    rules: List[Dict[str, str]],
    crypto_matched: bool,
) -> List[LegalCitation]:
    """Retrieve supporting statute citations via LegalRAG (read-only)."""
    rag = get_legal_rag()
    if not rag.chunks:
        return []

    query_parts: List[str] = []
    if crypto_matched:
        query_parts.append("virtual digital asset VASP suspicious transaction FIU")
    if role in ("mule", "company", "control"):
        query_parts.append("money laundering layering proceeds of crime attachment freeze")
    for r in rules:
        query_parts.append(r.get("name", "").replace("_", " "))

    query_text = " ".join(query_parts).strip() or "money laundering reporting obligation"
    hits = rag.query_with_citations(query_text, top_k=3, threshold=0.05)
    return [LegalCitation(**hit) for hit in hits]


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
    shap_map = _compute_shap_for_case(txns, acct_types, result["features"])

    nx_graph = build_graph(txns, acct_types, result["features"])
    paths: List[List[str]] = []
    for v in sorted(victims):
        for off in sorted(offramps):
            if v in nx_graph and off in nx_graph:
                paths.extend(trace_paths(nx_graph, v, off))

    _cases[case_id] = {
        "result": result,
        "account_types": acct_types,
        "transactions": txns,
        "victims": victims,
        "offramps": offramps,
        "shap_map": shap_map,
        "victim_offramp_paths": paths,
        "approved_accounts": [],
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
    case = _cases[case_id]
    res = case["result"]
    acct_types = case["account_types"]
    features = res["features"]
    shap_map = case["shap_map"]

    alerts: list[AlertItem] = []
    for aid, score in sorted(
        res["scores"].items(), key=lambda x: x[1], reverse=True
    ):
        flags = res["rule_flags"].get(aid, [])
        rules_dicts = [{"name": f.name, "reason": f.reason} for f in flags]
        role = acct_types.get(aid, "unknown")
        feat = features.get(aid)
        rounded_score = round(score, 2)
        alerts.append(
            AlertItem(
                account_id=aid,
                risk_score=rounded_score,
                rules=rules_dicts,
                role=role,
                inflow=feat.inflow if feat else 0,
                outflow=feat.outflow if feat else 0,
                ptr=round(feat.ptr, 3) if feat else 0.0,
                dwell_minutes=round(feat.dwell_minutes, 1)
                if feat and feat.dwell_minutes is not None
                else None,
                risk_level=_risk_level(rounded_score),
                alert_text=_build_alert_text(aid, role, rounded_score, rules_dicts),
                shap_reasons=shap_map.get(aid, []),
            )
        )
    return AlertsResponse(case_id=case_id, alerts=alerts)


@app.get("/cases/{case_id}/graph", response_model=GraphResponse)
def get_graph(case_id: str) -> GraphResponse:
    """Return nodes + edges in Cytoscape.js-compatible JSON."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
    txns = case["transactions"]
    acct_types = case["account_types"]
    features = res["features"]
    scores = res["scores"]
    balances = res["recovery"].balances
    graph_meta = res["graph"]
    top_col = graph_meta.get("top_collector", "")
    pagerank = graph_meta.get("pagerank", {})
    betweenness_map = graph_meta.get("betweenness", {})
    crypto_matches = res.get("crypto_matches", {})

    seen: set[str] = set()
    for t in txns:
        seen.add(t.from_account)
        seen.add(t.to_account)

    nodes: List[CytoscapeNode] = []
    for aid in sorted(seen):
        feat = features.get(aid)
        cm = crypto_matches.get(aid)
        nodes.append(
            CytoscapeNode(
                data={
                    "id": aid,
                    "type": acct_types.get(aid, "unknown"),
                    "risk_score": round(scores.get(aid, 0.0), 2),
                    "inflow": feat.inflow if feat else 0,
                    "outflow": feat.outflow if feat else 0,
                    "balance": balances.get(aid, 0),
                    "ptr": round(feat.ptr, 3) if feat else 0.0,
                    "dwell_minutes": round(feat.dwell_minutes, 1)
                    if feat and feat.dwell_minutes is not None
                    else None,
                    "is_top_collector": aid == top_col,
                    "pagerank": round(pagerank.get(aid, 0.0), 4),
                    "betweenness": round(betweenness_map.get(aid, 0.0), 4),
                    "crypto_offramp": cm.model_dump() if cm and cm.matched else None,
                }
            )
        )

    edges = [
        CytoscapeEdge(
            data={
                "id": t.txn_id,
                "source": t.from_account,
                "target": t.to_account,
                "amount": t.amount,
                "timestamp": t.timestamp,
                "channel": t.channel,
            }
        )
        for t in txns
    ]
    return GraphResponse(
        case_id=case_id,
        nodes=nodes,
        edges=edges,
        top_collector=top_col,
        victim_offramp_paths=case.get("victim_offramp_paths", []),
    )


@app.get("/cases/{case_id}/accounts/{account_id}", response_model=AccountDetailResponse)
def get_account_detail(case_id: str, account_id: str) -> AccountDetailResponse:
    """Return full forensic details, SHAP reasons, and LegalRAG citations for one account."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
    features = res["features"]
    if account_id not in features:
        raise HTTPException(404, "Account not found in case")

    feat = features[account_id]
    score = round(res["scores"].get(account_id, 0.0), 2)
    role = case["account_types"].get(account_id, "unknown")
    flags = res["rule_flags"].get(account_id, [])
    rules_dicts = [{"name": f.name, "reason": f.reason} for f in flags]
    cm = res.get("crypto_matches", {}).get(account_id)
    cm_dict = cm.model_dump() if cm and cm.matched else None
    citations = _get_legal_citations_for_account(role, rules_dicts, bool(cm_dict))

    return AccountDetailResponse(
        case_id=case_id,
        account_id=account_id,
        role=role,
        balance=res["recovery"].balances.get(account_id, 0),
        inflow=feat.inflow,
        outflow=feat.outflow,
        ptr=round(feat.ptr, 3),
        retention=round(feat.retention, 3),
        dwell_minutes=round(feat.dwell_minutes, 1)
        if feat.dwell_minutes is not None
        else None,
        speed=round(feat.speed, 4),
        unrelated_senders=feat.unrelated_senders,
        fan_in=round(feat.fan_in, 2),
        risk_score=score,
        risk_level=_risk_level(score),
        rules=rules_dicts,
        shap_reasons=case["shap_map"].get(account_id, []),
        legal_citations=citations,
        crypto_match=cm_dict,
    )


@app.get("/cases/{case_id}/replay", response_model=ReplayResponse)
def get_replay(case_id: str) -> ReplayResponse:
    """Return chronologically sorted transaction steps with integer-rupee balances."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    txns: List[Transaction] = _cases[case_id]["transactions"]
    sorted_txns = sorted(txns, key=lambda t: (t.timestamp, t.txn_id))

    bal: Dict[str, int] = {}
    active: set[str] = set()
    steps: List[ReplayStep] = []

    for idx, t in enumerate(sorted_txns, start=1):
        bal[t.from_account] = bal.get(t.from_account, 0) - t.amount
        bal[t.to_account] = bal.get(t.to_account, 0) + t.amount
        active.add(t.from_account)
        active.add(t.to_account)
        steps.append(
            ReplayStep(
                step=idx,
                txn_id=t.txn_id,
                from_account=t.from_account,
                to_account=t.to_account,
                amount=t.amount,
                timestamp=t.timestamp,
                channel=t.channel,
                cumulative_balances=dict(bal),
                active_accounts=sorted(active),
            )
        )

    return ReplayResponse(
        case_id=case_id,
        total_steps=len(steps),
        steps=steps,
    )


@app.get("/cases/{case_id}/freeze-list", response_model=FreezeListResponse)
def get_freeze_list(case_id: str) -> FreezeListResponse:
    """Return the prioritised freeze list for the case."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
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
        approved_accounts=list(case.get("approved_accounts", [])),
    )


@app.get("/cases/{case_id}/what-if", response_model=WhatIfResponse)
def get_what_if(
    case_id: str,
    delay_hours: float = Query(default=0.0, ge=0.0, le=24.0),
    accounts: Optional[str] = Query(default=None),
) -> WhatIfResponse:
    """Simulate freeze delay in hours using existing integer-rupee what_if logic."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]

    if accounts:
        freeze_accounts = [a.strip() for a in accounts.split(",") if a.strip()]
    else:
        freeze_accounts = [e.account_id for e in res["freeze_list"]] or ["Z", "CO_Y"]

    sim_input = {
        "transactions": case["transactions"],
        "victims": case["victims"],
        "offramps": case["offramps"],
    }
    delay_minutes = round(delay_hours * 60.0, 2)
    immediate = what_if(sim_input, freeze_accounts, minutes_delay=0.0)
    delayed = what_if(sim_input, freeze_accounts, minutes_delay=delay_minutes)
    leakage = max(0, immediate - delayed)
    leakage_pct = round((leakage / immediate) * 100.0, 1) if immediate > 0 else 0.0

    return WhatIfResponse(
        case_id=case_id,
        delay_hours=delay_hours,
        delay_minutes=delay_minutes,
        freeze_accounts=freeze_accounts,
        immediate_recoverable=immediate,
        delayed_recoverable=delayed,
        leakage=leakage,
        leakage_pct=leakage_pct,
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
    approved_list = _cases[req.case_id].setdefault("approved_accounts", [])
    if req.account_id not in approved_list:
        approved_list.append(req.account_id)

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


@app.get("/audit/verify", response_model=AuditVerifyResponse)
def verify_audit() -> AuditVerifyResponse:
    """Verify SHA-256 hash chain integrity across the global audit log."""
    tampered = audit_log.verify_integrity()
    blocks = audit_log.chain.blocks
    latest_hash = blocks[-1].block_hash if blocks else None
    return AuditVerifyResponse(
        valid=tampered is None,
        tampered_index=tampered,
        total_records=len(audit_log.records),
        latest_hash=latest_hash,
    )
