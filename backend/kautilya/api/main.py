"""FastAPI app entry point; CORS allows local dev/prod origins.

All case data is kept **in memory** — no database in this step.
"""

from __future__ import annotations

import csv
import uuid
from datetime import date, datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from kautilya.agents.base import CaseStatus
from kautilya.agents.supervisor import Supervisor
from kautilya.api.roles import Role, get_role, mask_account, require_supervisor
from kautilya.api.schemas import (
    AccountDetailResponse,
    AgentPipelineItem,
    AgentStepLog,
    AgentsTraceResponse,
    AlertItem,
    AlertsResponse,
    AttributionReportRequest,
    AttributionReportResponse,
    AttributionResponse,
    AuditBlockItem,
    AuditVerifyResponse,
    CaseLoadResponse,
    CopilotQueryRequest,
    CopilotQueryResponse,
    CryptoWatchlistItem,
    CryptoWatchlistResponse,
    CytoscapeEdge,
    CytoscapeNode,
    EvidenceAuditResponse,
    FreezeApprovalRequest,
    FreezeApprovalResponse,
    FreezeItem,
    FreezeListResponse,
    GraphResponse,
    HealthResponse,
    HoldDeadlineItem,
    HoldExtendRequest,
    HoldLegalDirectionRequest,
    HoldingAccountShareOut,
    LegalCitation,
    LegalRagResponse,
    MerkleLeafItem,
    ReplayResponse,
    ReplayStep,
    ShapReason,
    VictimAttributionOut,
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
from kautilya.copilot.query_engine import build_query_plan, execute_query
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.evidence.merkle import (
    build_merkle_tree,
    generate_qr_data,
    verify_bundle,
)
from kautilya.graph.analysis import trace_paths
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import Account, Transaction
from kautilya.legal_rag.rag import get_legal_rag
from kautilya.pipeline import run_case
from kautilya.recovery.attribution import attribute_victim_funds
from kautilya.recovery.deadlines import evaluate_hold_deadline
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
_signed_reports: Dict[str, Any] = {}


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
    list[Account], list[Transaction], dict[str, str], set[str], set[str]
]:
    """Read accounts + transactions from the sample CSVs."""
    acct_path = SAMPLE_DIR / "accounts.csv"
    txn_path = SAMPLE_DIR / "transactions.csv"

    accounts: list[Account] = []
    account_types: dict[str, str] = {}
    with open(acct_path, newline="") as fh:
        for row in csv.DictReader(fh):
            aid = row["account_id"]
            atype = row["account_type"]
            account_types[aid] = atype
            accounts.append(Account(account_id=aid, account_type=atype))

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
    return accounts, transactions, account_types, victims, offramps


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
                raw = explain_account(
                    xgb_model, feat_by_acct[aid], account_id=aid, top_k=5
                )
                out[aid] = [ShapReason(**item) for item in raw]
            return out
        except Exception:
            pass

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
        reasons = (
            "; ".join(r["reason"] for r in rules)
            if rules
            else "elevated behavioural risk"
        )
        return f"HIGH RISK — Account {aid} ({role}) scored {score:.2f}/100: {reasons}."
    if level == "MEDIUM":
        return f"MEDIUM RISK — Account {aid} ({role}) scored {score:.2f}/100 under observation."
    return f"LOW RISK — Account {aid} ({role}) scored {score:.2f}/100."


def _get_legal_citations_for_account(
    role: str,
    rules: List[Dict[str, str]],
    crypto_matched: bool,
    top_k: int = 3,
) -> tuple[str, List[LegalCitation]]:
    """Retrieve supporting statute citations via LegalRAG (read-only)."""
    rag = get_legal_rag()
    if not rag.chunks:
        return "", []

    query_parts: List[str] = []
    if crypto_matched:
        query_parts.append("virtual digital asset VASP suspicious transaction FIU")
    if role in ("mule", "company", "control"):
        query_parts.append(
            "money laundering layering proceeds of crime attachment freeze"
        )
    for r in rules:
        query_parts.append(r.get("name", "").replace("_", " "))

    query_text = (
        " ".join(query_parts).strip()
        or "money laundering reporting obligation PMLA freeze"
    )
    hits = rag.query_with_citations(query_text, top_k=top_k, threshold=0.05)
    return query_text, [LegalCitation(**hit) for hit in hits]


# ── Endpoints ────────────────────────────────────────────────────────


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness probe."""
    return HealthResponse(status="ok", version="0.1.0")


def _register_loaded_case(
    accounts: List[Account],
    txns: List[Transaction],
    acct_types: Dict[str, str],
    victims: Set[str],
    offramps: Set[str],
) -> Tuple[str, Dict[str, Any]]:
    """Run scoring, graph, and agent pipeline and store the case in memory."""
    result = run_case(txns, acct_types, victims, offramps)
    case_id = str(uuid.uuid4())
    shap_map = _compute_shap_for_case(txns, acct_types, result["features"])

    nx_graph = build_graph(txns, acct_types, result["features"])
    paths: List[List[str]] = []
    for v in sorted(victims):
        for off in sorted(offramps):
            if v in nx_graph and off in nx_graph:
                paths.extend(trace_paths(nx_graph, v, off))

    supervisor = Supervisor.create_case(case_id, accounts, txns)
    pre_gate_results = supervisor.run_until_gate()

    entry: Dict[str, Any] = {
        "result": result,
        "accounts": accounts,
        "account_types": acct_types,
        "transactions": txns,
        "victims": victims,
        "offramps": offramps,
        "nx_graph": nx_graph,
        "shap_map": shap_map,
        "victim_offramp_paths": paths,
        "approved_accounts": [],
        "holds": {},
        "supervisor": supervisor,
        "pre_gate_results": {r.agent_name: r for r in pre_gate_results},
    }
    _cases[case_id] = entry
    return case_id, entry


from kautilya.api.ingestion_routes import create_ingestion_router  # noqa: E402
from kautilya.api.report_routes import create_report_router  # noqa: E402

app.include_router(create_ingestion_router(_register_loaded_case))
app.include_router(create_report_router(_cases, _signed_reports))


@app.post("/cases/demo/load", response_model=CaseLoadResponse)
def load_demo() -> CaseLoadResponse:
    """Load the sample case, run the pipeline, return a case_id."""
    accounts, txns, acct_types, victims, offramps = _load_sample_data()
    case_id, _ = _register_loaded_case(accounts, txns, acct_types, victims, offramps)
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
    _, citations = _get_legal_citations_for_account(role, rules_dicts, bool(cm_dict))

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
def get_freeze_list(
    case_id: str,
    as_of: Optional[str] = Query(default=None),
    role: Role = Depends(get_role),
) -> FreezeListResponse:
    """Return the prioritised freeze list for the case."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
    recovery = res["recovery"]
    fl = res["freeze_list"]

    ref_date: Optional[date] = None
    if as_of:
        try:
            ref_date = date.fromisoformat(as_of)
        except ValueError as exc:
            raise HTTPException(400, "as_of must be YYYY-MM-DD") from exc

    holds_map = case.get("holds", {})
    is_viewer = role == Role.VIEWER
    holds_out: List[HoldDeadlineItem] = []
    for aid, meta in holds_map.items():
        status = evaluate_hold_deadline(
            account_id=mask_account(aid) if is_viewer else aid,
            start_date=meta["start_date"],
            as_of=ref_date,
            extension_days=meta.get("extension_days", 0),
            covered_by_legal_direction=meta.get("covered_by_legal_direction", False),
            legal_direction_ref=meta.get("legal_direction_ref"),
        )
        holds_out.append(HoldDeadlineItem(**status.__dict__))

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
        holds=holds_out,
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
    case = _cases[req.case_id]
    approved_list = case.setdefault("approved_accounts", [])
    if req.account_id not in approved_list:
        approved_list.append(req.account_id)
    holds_map = case.setdefault("holds", {})
    if req.account_id not in holds_map:
        holds_map[req.account_id] = {
            "start_date": datetime.fromisoformat(approval.approved_at).date(),
            "extension_days": 0,
            "covered_by_legal_direction": False,
            "legal_direction_ref": None,
        }

    audit_log.log_action(
        action="approve",
        actor=req.investigator,
        case_id=req.case_id,
        account_id=req.account_id,
        model_version="v1.0.0",
        details={"approved_at": approval.approved_at},
        timestamp=approval.approved_at,
    )

    # Sync Supervisor state in memory without duplicating audit_log rows
    sup: Optional[Supervisor] = case.get("supervisor")
    if sup is not None:
        sup.state.approval_granted = True
        sup.state.approved_by = req.investigator
        sup.state.approval_timestamp = approval.approved_at
        sup.state.approved_accounts = list(approved_list)
        sup.state.status = CaseStatus.CLOSED

        notices: List[str] = []
        for aid in sup.state.approved_accounts:
            match = sup.state.crypto_matches.get(aid)
            if match and match.matched:
                amt = case["result"]["features"].get(aid)
                inflow_amt = amt.inflow if amt else 0
                snippet = crypto_watchlist.generate_str_snippet(aid, inflow_amt)
                if snippet:
                    notices.append(snippet)
            else:
                notices.append(
                    f"Draft requisition under Section 106 & Section 94 BNSS, 2023: Account '{aid}' identified as layering mule with high risk score. Debit freeze and KYC production requested to prevent fund dissipation."
                )

        sup.state.legal_packet = {
            "case_id": req.case_id,
            "approved_by": req.investigator,
            "approval_timestamp": approval.approved_at,
            "statutory_notices": notices,
        }
        sup.state.final_report = {
            "case_id": req.case_id,
            "generated_at": approval.approved_at,
            "investigator": req.investigator,
            "total_victim_loss": sup.state.validation_result.victim_outflow
            if sup.state.validation_result
            else 0,
            "total_recovered": sum(
                e.balance
                for e in sup.state.freeze_recommendations
                if e.account_id in sup.state.approved_accounts
            ),
            "top_collector": sup.state.graph_data.get("top_collector"),
            "approved_freezes": sup.state.approved_accounts,
            "crypto_offramps": [
                aid
                for aid, m in sup.state.crypto_matches.items()
                if getattr(m, "matched", False)
            ],
            "audit_trail_events": len(sup.state.agent_trace) + 1,
        }
        sup.state.agent_trace.append(
            {
                "agent": "HumanInvestigator",
                "role": "Authorized Enforcement Officer",
                "action": "approve_freeze",
                "status": CaseStatus.APPROVED.value,
                "timestamp": approval.approved_at,
                "details": {
                    "approved_accounts": list(approved_list),
                    "approver": req.investigator,
                },
            }
        )
        sup.state.agent_trace.append(
            {
                "agent": "LegalAgent",
                "role": "BNSS 2023 (§106 & §94) freeze requisitions and FIU STR legal drafting",
                "action": "legal_drafting_complete",
                "status": CaseStatus.LEGAL_DRAFTED.value,
                "timestamp": approval.approved_at,
                "details": {"clauses_generated": len(notices)},
            }
        )
        sup.state.agent_trace.append(
            {
                "agent": "ReportAgent",
                "role": "Forensic case dossier compilation and cryptographic sealing",
                "action": "case_closed",
                "status": CaseStatus.CLOSED.value,
                "timestamp": approval.approved_at,
                "details": {"approved_freezes": list(approved_list)},
            }
        )

    return approval


@app.post("/cases/{case_id}/holds/{account_id}/extend", response_model=HoldDeadlineItem)
def extend_case_hold(
    case_id: str,
    account_id: str,
    req: HoldExtendRequest,
    role: Role = Depends(require_supervisor),
) -> HoldDeadlineItem:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    holds_map = case.get("holds", {})
    if account_id not in holds_map:
        raise HTTPException(404, "Approved hold not found for account")
    meta = holds_map[account_id]
    new_ext = meta.get("extension_days", 0) + req.extension_days
    if new_ext > 90:
        raise HTTPException(400, "Total extension cannot exceed 90 days")
    ref_date: Optional[date] = None
    if req.as_of:
        try:
            ref_date = date.fromisoformat(req.as_of)
        except ValueError as exc:
            raise HTTPException(400, "as_of must be YYYY-MM-DD") from exc
    meta["extension_days"] = new_ext
    audit_log.log_action(
        action="hold_extended",
        actor=req.actor.strip() or role.value,
        case_id=case_id,
        account_id=account_id,
        model_version="v1.0.0",
        details={"extension_days": new_ext},
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
    st = evaluate_hold_deadline(
        account_id=account_id,
        start_date=meta["start_date"],
        as_of=ref_date,
        extension_days=meta["extension_days"],
        covered_by_legal_direction=meta.get("covered_by_legal_direction", False),
        legal_direction_ref=meta.get("legal_direction_ref"),
    )
    return HoldDeadlineItem(**st.__dict__)


@app.post("/cases/{case_id}/holds/{account_id}/legal-direction", response_model=HoldDeadlineItem)
def cover_hold_legal_direction(
    case_id: str,
    account_id: str,
    req: HoldLegalDirectionRequest,
    role: Role = Depends(require_supervisor),
) -> HoldDeadlineItem:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    holds_map = case.get("holds", {})
    if account_id not in holds_map:
        raise HTTPException(404, "Approved hold not found for account")
    meta = holds_map[account_id]
    ref_date: Optional[date] = None
    if req.as_of:
        try:
            ref_date = date.fromisoformat(req.as_of)
        except ValueError as exc:
            raise HTTPException(400, "as_of must be YYYY-MM-DD") from exc
    meta["covered_by_legal_direction"] = True
    meta["legal_direction_ref"] = req.reference.strip()
    audit_log.log_action(
        action="hold_legal_direction",
        actor=req.actor.strip() or role.value,
        case_id=case_id,
        account_id=account_id,
        model_version="v1.0.0",
        details={"reference": meta["legal_direction_ref"]},
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
    st = evaluate_hold_deadline(
        account_id=account_id,
        start_date=meta["start_date"],
        as_of=ref_date,
        extension_days=meta.get("extension_days", 0),
        covered_by_legal_direction=True,
        legal_direction_ref=meta["legal_direction_ref"],
    )
    return HoldDeadlineItem(**st.__dict__)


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


# ── Screen 6: Multi-Agent Trace ─────────────────────────────────────


@app.get("/cases/{case_id}/agents", response_model=AgentsTraceResponse)
def get_agents_trace(case_id: str) -> AgentsTraceResponse:
    """Return all 7 forensic agents in order, step logs, and human gate state."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    sup: Supervisor = case["supervisor"]
    state = sup.state
    pre_res = case.get("pre_gate_results", {})

    ordered_specs = [
        (1, sup.triage_agent),
        (2, sup.tracer_agent),
        (3, sup.analyst_agent),
        (4, sup.entity_resolver_agent),
        (5, sup.recovery_agent),
        (6, sup.legal_agent),
        (7, sup.report_agent),
    ]

    agents_out: List[AgentPipelineItem] = []
    for order, ag in ordered_specs:
        if order <= 5:
            res = pre_res.get(ag.name)
            st = (
                "AWAITING_APPROVAL"
                if order == 5 and not state.approval_granted
                else "COMPLETED"
            )
            agents_out.append(
                AgentPipelineItem(
                    order=order,
                    name=ag.name,
                    role=ag.role,
                    status=st,
                    summary=res.summary if res else f"{ag.name} executed",
                    output_data=res.output_data if res else {},
                )
            )
        elif order == 6:
            if state.approval_granted:
                clauses = state.legal_packet.get("statutory_notices", [])
                agents_out.append(
                    AgentPipelineItem(
                        order=6,
                        name=ag.name,
                        role=ag.role,
                        status="COMPLETED",
                        summary=f"Generated {len(clauses)} draft freeze requisitions under BNSS 2023 (§106 & §94)",
                        output_data={"notices_count": len(clauses)},
                    )
                )
            else:
                agents_out.append(
                    AgentPipelineItem(
                        order=6,
                        name=ag.name,
                        role=ag.role,
                        status="BLOCKED_AT_GATE",
                        summary="Locked behind mandatory Human Approval Gate — awaiting supervisor approval.",
                        output_data={},
                    )
                )
        else:
            if state.approval_granted:
                agents_out.append(
                    AgentPipelineItem(
                        order=7,
                        name=ag.name,
                        role=ag.role,
                        status="COMPLETED",
                        summary="Forensic case dossier compiled and sealed with SHA-256 hash chain.",
                        output_data=state.final_report,
                    )
                )
            else:
                agents_out.append(
                    AgentPipelineItem(
                        order=7,
                        name=ag.name,
                        role=ag.role,
                        status="BLOCKED_AT_GATE",
                        summary="Waiting for LegalAgent completion after supervisor sign-off.",
                        output_data={},
                    )
                )

    logs = [
        AgentStepLog(
            agent=e.get("agent", "Unknown"),
            role=e.get("role", ""),
            action=e.get("action", ""),
            status=e.get("status", ""),
            timestamp=e.get("timestamp", ""),
            details=e.get("details", {}),
        )
        for e in state.agent_trace
    ]

    return AgentsTraceResponse(
        case_id=case_id,
        case_status=state.status.value,
        approval_granted=state.approval_granted,
        approved_by=state.approved_by,
        approval_timestamp=state.approval_timestamp,
        approved_accounts=list(state.approved_accounts),
        agents=agents_out,
        step_logs=logs,
        legal_notices=list(state.legal_packet.get("statutory_notices", [])),
        final_report=state.final_report if state.final_report else None,
    )


# ── Screen 7: Evidence & Audit ──────────────────────────────────────


@app.get("/cases/{case_id}/evidence", response_model=EvidenceAuditResponse)
def get_case_evidence(case_id: str) -> EvidenceAuditResponse:
    """Return SHA-256 audit hash chain, Merkle tree evidence bundle, QR data, and tamper verification."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]

    evidence_items: List[Dict[str, Any]] = [
        {
            "item_id": "conservation_summary",
            "conserved": res["validation"].conserved,
            "victim_outflow": res["validation"].victim_outflow,
            "offramp_inflow": res["validation"].offramp_inflow,
            "held_balances": res["validation"].intermediary_balances,
        },
        {
            "item_id": "graph_topology",
            "num_nodes": res["graph"]["num_nodes"],
            "num_edges": res["graph"]["num_edges"],
            "top_collector": res["graph"]["top_collector"],
        },
        {
            "item_id": "recovery_plan",
            "total_recoverable": res["recovery"].total_recoverable,
            "recovery_share": round(res["recovery"].recovery_share, 4),
            "freeze_accounts": [e.account_id for e in res["freeze_list"]],
        },
        {
            "item_id": "crypto_offramp_matches",
            "matched": [
                aid
                for aid, m in res["crypto_matches"].items()
                if getattr(m, "matched", False)
            ],
        },
        {
            "item_id": "human_approvals",
            "approved_accounts": list(case.get("approved_accounts", [])),
        },
    ]

    tree = build_merkle_tree(case_id, evidence_items)
    bundle_valid = verify_bundle(tree, evidence_items) is None
    qr_data = generate_qr_data(tree)

    # Non-destructive self-check verifying Merkle tamper detection on an in-memory copy
    tampered_copy = [dict(it) for it in evidence_items]
    tampered_copy[0]["victim_outflow"] = -1
    tamper_detected_idx = verify_bundle(tree, tampered_copy)
    tamper_summary = (
        f"Live bundle intact ({len(evidence_items)} leaves); tamper self-check caught mutation at leaf #{tamper_detected_idx}."
        if bundle_valid and tamper_detected_idx == 0
        else "Bundle verification failed or tamper self-check anomalous."
    )

    tampered = audit_log.verify_integrity()
    raw_blocks = audit_log.chain.to_list()
    blocks = [AuditBlockItem(**b) for b in raw_blocks]

    tree_dict = tree.to_dict()
    leaves = [MerkleLeafItem(**lf) for lf in tree_dict["leaves"]]

    return EvidenceAuditResponse(
        case_id=case_id,
        chain_valid=tampered is None,
        tampered_index=tampered,
        total_blocks=len(blocks),
        blocks=blocks,
        merkle_root=tree.root_hash,
        merkle_leaf_count=tree_dict["leaf_count"],
        merkle_leaves=leaves,
        qr_data=qr_data,
        bundle_valid=bundle_valid,
        tamper_check_summary=tamper_summary,
    )


# ── Screen 8: Crypto Watchlist ──────────────────────────────────────


@app.get("/cases/{case_id}/crypto", response_model=CryptoWatchlistResponse)
def get_case_crypto(case_id: str) -> CryptoWatchlistResponse:
    """Return synthetic crypto off-ramp watchlist matches and STR narrative snippets."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
    features = res["features"]
    crypto_matches = res.get("crypto_matches", {})

    items: List[CryptoWatchlistItem] = []
    seen_ids: set[str] = set()

    for aid, match in sorted(crypto_matches.items()):
        if not getattr(match, "matched", False):
            continue
        seen_ids.add(aid)
        feat = features.get(aid)
        inflow_amt = feat.inflow if feat else 0
        items.append(
            CryptoWatchlistItem(
                account_id=aid,
                matched=True,
                in_case=True,
                inflow_amount=inflow_amt,
                exchange_name=match.exchange_name,
                wallet_address=match.wallet_address,
                asset=match.asset,
                category=match.category,
                risk_level=match.risk_level,
                notes=match.notes,
                str_snippet=crypto_watchlist.generate_str_snippet(aid, inflow_amt),
            )
        )

    matched_count = len(items)

    # Also list remaining monitored synthetic watchlist entries for visibility
    for aid, entry in sorted(crypto_watchlist.entries.items()):
        if aid in seen_ids:
            continue
        items.append(
            CryptoWatchlistItem(
                account_id=aid,
                matched=False,
                in_case=False,
                inflow_amount=0,
                exchange_name=entry.get("exchange_name"),
                wallet_address=entry.get("wallet_address"),
                asset=entry.get("asset"),
                category=entry.get("category"),
                risk_level=entry.get("risk_level"),
                notes=entry.get("notes"),
                str_snippet=None,
            )
        )

    return CryptoWatchlistResponse(
        case_id=case_id,
        is_synthetic=crypto_watchlist.is_synthetic,
        matched_count=matched_count,
        matches=items,
    )


# ── Screen 9: Natural-Language Copilot (Read-Only) ──────────────────


@app.post("/cases/{case_id}/copilot", response_model=CopilotQueryResponse)
def run_copilot_query(
    case_id: str,
    req: CopilotQueryRequest,
) -> CopilotQueryResponse:
    """Execute an allow-listed read-only NL query over the case graph."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    plan = build_query_plan(req.query)

    if not plan.accepted:
        return CopilotQueryResponse(
            case_id=case_id,
            query=req.query,
            accepted=False,
            intent=plan.intent,
            description=plan.description,
            parameters=plan.parameters,
            rejection_reason=f"Unrecognised or write request rejected: {plan.rejection_reason}",
            data=None,
            highlight_nodes=[],
            error=plan.rejection_reason,
        )

    res = execute_query(plan, case["nx_graph"], case.get("accounts"))

    highlight: List[str] = []
    if "node" in plan.parameters:
        highlight.append(str(plan.parameters["node"]))
    if isinstance(res.data, list):
        for item in res.data:
            if isinstance(item, dict):
                for key in ("sender", "account"):
                    if key in item and isinstance(item[key], str):
                        highlight.append(item[key])
            elif isinstance(item, str):
                highlight.append(item)
    elif isinstance(res.data, dict):
        for accts in res.data.values():
            if isinstance(accts, list):
                highlight.extend(str(x) for x in accts)

    # Deduplicate preserving order
    highlight_unique = list(dict.fromkeys(highlight))

    return CopilotQueryResponse(
        case_id=case_id,
        query=req.query,
        accepted=True,
        intent=plan.intent,
        description=plan.description,
        parameters=plan.parameters,
        rejection_reason=None,
        data=res.data,
        highlight_nodes=highlight_unique,
        error=res.error,
    )


# ── Screen 10: Legal RAG Panel (Read-Only) ──────────────────────────


@app.get("/cases/{case_id}/legal", response_model=LegalRagResponse)
def get_case_legal(
    case_id: str,
    account_id: Optional[str] = Query(default=None),
    query: Optional[str] = Query(default=None),
    top_k: int = Query(default=5, ge=1, le=10),
) -> LegalRagResponse:
    """Retrieve statute sections from data/legal/ via TF-IDF LegalRAG."""
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    res = case["result"]
    rag = get_legal_rag()

    if query and query.strip():
        q_used = query.strip()
        hits = rag.query_with_citations(q_used, top_k=top_k, threshold=0.05)
        citations = [LegalCitation(**h) for h in hits]
    elif account_id:
        if account_id not in res["features"]:
            raise HTTPException(404, "Account not found in case")
        role = case["account_types"].get(account_id, "unknown")
        flags = res["rule_flags"].get(account_id, [])
        rules_dicts = [{"name": f.name, "reason": f.reason} for f in flags]
        cm = res.get("crypto_matches", {}).get(account_id)
        q_used, citations = _get_legal_citations_for_account(
            role,
            rules_dicts,
            bool(cm and cm.matched),
            top_k=top_k,
        )
    else:
        q_used = "money laundering layering attachment suspicious transaction STR freeze"
        hits = rag.query_with_citations(q_used, top_k=top_k, threshold=0.05)
        citations = [LegalCitation(**h) for h in hits]

    return LegalRagResponse(
        case_id=case_id,
        account_id=account_id,
        query_used=q_used,
        total_chunks_indexed=len(rag.chunks),
        citations=citations,
    )


def _build_attribution_response(
    case_id: str,
    case: Dict[str, Any],
    method: str,
    role: Role,
) -> AttributionResponse:
    if method not in ("traced", "loss_pro_rata"):
        raise HTTPException(400, "method must be 'traced' or 'loss_pro_rata'")
    result = attribute_victim_funds(
        case["transactions"],
        case["victims"],
        case["offramps"],
        method=method,
    )
    is_viewer = role == Role.VIEWER
    blocks = audit_log.chain.blocks
    latest_hash = blocks[-1].block_hash if blocks else None

    victims_out: List[VictimAttributionOut] = []
    for v in result.victims:
        vid = mask_account(v.victim_id) if is_viewer else v.victim_id
        holding_out = [
            HoldingAccountShareOut(
                account_id=mask_account(h.account_id) if is_viewer else h.account_id,
                amount=h.amount,
            )
            for h in v.holding_accounts
        ]
        paths_out = [
            [mask_account(node) if is_viewer else node for node in path]
            for path in v.paths
        ]
        victims_out.append(
            VictimAttributionOut(
                victim_id=vid,
                loss=v.loss,
                proposed_share=v.proposed_share,
                share_pct=v.share_pct,
                loss_recovery_pct=v.loss_recovery_pct,
                holding_accounts=holding_out,
                paths=paths_out,
            )
        )

    warnings_out = (
        ["One or more transfers exceeded known intermediary balances; shortfall treated as unattributed."]
        if (is_viewer and result.warnings)
        else result.warnings
    )

    return AttributionResponse(
        case_id=case_id,
        method=result.method,
        total_victim_loss=result.total_victim_loss,
        total_held=result.total_held,
        unattributed_amount=result.unattributed_amount,
        masked=is_viewer,
        evidence_hash=latest_hash,
        warnings=warnings_out,
        victims=victims_out,
    )


@app.get("/cases/{case_id}/attribution", response_model=AttributionResponse)
def get_case_attribution(
    case_id: str,
    method: str = Query(default="traced"),
    role: Role = Depends(get_role),
) -> AttributionResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    return _build_attribution_response(case_id, _cases[case_id], method, role)


@app.post("/cases/{case_id}/attribution/report", response_model=AttributionReportResponse)
def generate_attribution_report(
    case_id: str,
    req: AttributionReportRequest,
    role: Role = Depends(get_role),
) -> AttributionReportResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    if req.victim_id and req.victim_id not in case["victims"]:
        raise HTTPException(404, "Victim account not found in case")
    attr = _build_attribution_response(case_id, case, req.method, role)
    generated_at = datetime.now(timezone.utc).isoformat()
    is_viewer = role == Role.VIEWER
    logged_victim = (
        mask_account(req.victim_id)
        if (is_viewer and req.victim_id)
        else req.victim_id
    )
    audit_log.log_action(
        action="attribution_report",
        actor=req.actor.strip() or role.value,
        case_id=case_id,
        account_id=logged_victim,
        model_version="v1.0.0",
        details={
            "method": req.method,
            "total_held": attr.total_held,
            "generated_at": generated_at,
        },
        timestamp=generated_at,
    )
    blocks = audit_log.chain.blocks
    latest_hash = blocks[-1].block_hash if blocks else ""
    attr.evidence_hash = latest_hash
    return AttributionReportResponse(
        case_id=case_id,
        method=req.method,
        victim_id=logged_victim,
        generated_at=generated_at,
        actor=req.actor.strip() or role.value,
        evidence_hash=latest_hash,
        attribution=attr,
    )
