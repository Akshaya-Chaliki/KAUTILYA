"""FastAPI app entry point; CORS allows local dev/prod origins.

Case state is persisted in SQLite with an on-demand, revision-checked cache.
"""

from __future__ import annotations

import csv
import io
import uuid
from datetime import date, datetime, timezone
from functools import lru_cache, partial
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from kautilya.agents.base import CaseStatus
from kautilya.agents.supervisor import Supervisor
from kautilya.api.roles import (
    Role,
    get_current_user,
    mask_account,
    require_csrf,
    require_case_writer,
    require_supervisor,
)
from kautilya.api.schemas import (
    AccountDetailResponse,
    AgentPipelineItem,
    AgentStepLog,
    AgentsTraceResponse,
    AlertItem,
    AlertsResponse,
    ApproveAllFreezesRequest,
    ApproveAllFreezesResponse,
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
    DossierCitationItem,
    DossierCitationRequest,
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
    IndexedActInfo,
    LegalCitation,
    LegalRagResponse,
    MerkleLeafItem,
    ReplayResponse,
    ReplayStep,
    RiskPolicyResponse,
    ShapReason,
    SupervisorStatsResponse,
    VictimAttributionOut,
    WhatIfResponse,
)
from kautilya.audit.log import audit_log
from kautilya.auth.service import AuthenticatedUser
from kautilya.config import (
    FLAG_THRESHOLD,
    LOGISTIC_W_FAN_IN,
    LOGISTIC_W_NEW_CP,
    LOGISTIC_W_PTR,
    LOGISTIC_W_SPEED,
    MEDIUM_RISK_THRESHOLD,
    SAMPLE_DIR,
    classify_risk,
    get_risk_policy,
    round_risk_score,
)
from kautilya.copilot.query_engine import build_query_plan, contains_write_verb, execute_query
from kautilya.copilot import brief, colab, review
from kautilya.reports import narrative
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.db.sqlite_store import (
    SQLiteApprovalList,
    SQLiteCaseStore,
    SQLiteDispatchOutboxStore,
    SQLiteSignedReportStore,
    StaleCaseRevisionError,
    ensure_schema,
    get_database_sync_status,
    get_supervisor_command_stats,
)
from kautilya.evidence.merkle import (
    build_merkle_tree,
    generate_qr_data,
    verify_bundle,
)
from kautilya.graph.analysis import trace_paths
from kautilya.ingestion.validator import Account, Transaction
from kautilya.legal_rag.rag import get_legal_rag
from kautilya.pipeline import run_case
from kautilya.recovery.attribution import attribute_victim_funds
from kautilya.recovery.deadlines import evaluate_hold_deadline
from kautilya.recovery.freeze_list import what_if
from kautilya.scoring.ml_models import load_models

from kautilya.api.security import install_controls, public_limit
from kautilya.config import offline_mode

app = FastAPI(title="Kautilya", version="0.1.0", dependencies=[Depends(public_limit)])
install_controls(app)


@app.exception_handler(StaleCaseRevisionError)
def _handle_stale_case_revision(
    request: Request, exc: StaleCaseRevisionError
) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=[
        "Content-Disposition",
        "X-Report-Number",
        "X-Pdf-Sha256",
        "X-Evidence-Hash",
        "X-Report-Signed",
        "X-Cert-Fingerprint",
    ],
)

# ── SQLite-backed synchronized stores ───────────────────────────────

_cases = SQLiteCaseStore()
app.state.case_store = _cases
_approvals = SQLiteApprovalList(lambda **kw: FreezeApprovalResponse(**kw))
_signed_reports = SQLiteSignedReportStore()
_dispatch_outbox = SQLiteDispatchOutboxStore()
ensure_schema()


# ── Helpers ──────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _get_cached_xgb_model() -> Optional[Any]:
    """Load XGBoost model once for local SHAP attribution explanations."""
    try:
        xgb_model, _, _ = load_models()
        return xgb_model
    except Exception:
        return None


def _load_sample_data(originals=None) -> tuple[
    list[Account], list[Transaction], dict[str, str], set[str], set[str]
]:
    """Read accounts + transactions from the sample CSVs."""
    originals = originals or {name: (SAMPLE_DIR / name).read_bytes() for name in ("accounts.csv", "transactions.csv")}

    accounts: list[Account] = []
    account_types: dict[str, str] = {}
    with io.StringIO(originals["accounts.csv"].decode("utf-8-sig"), newline="") as fh:
        for row in csv.DictReader(fh):
            aid = row["account_id"]
            atype = row["account_type"]
            account_types[aid] = atype
            accounts.append(Account(account_id=aid, account_type=atype))

    transactions: list[Transaction] = []
    with io.StringIO(originals["transactions.csv"].decode("utf-8-sig"), newline="") as fh:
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


def _current_risk_policy() -> RiskPolicyResponse:
    return RiskPolicyResponse(
        **get_risk_policy(
            flag_threshold=FLAG_THRESHOLD,
            medium_threshold=MEDIUM_RISK_THRESHOLD,
        )
    )


def _risk_level(score: float) -> str:
    return classify_risk(
        score,
        flag_threshold=FLAG_THRESHOLD,
        medium_threshold=MEDIUM_RISK_THRESHOLD,
    )


def _compute_shap_for_case(
    txns: List[Transaction],
    acct_types: Dict[str, str],
    features: Dict[str, Any],
) -> Dict[str, List[ShapReason]]:
    """Explain the fallback logistic score in log-odds, not a different model.

    ``shap_value`` is retained as a wire-format compatibility alias for the
    weighted term. These are exact logistic contributions, not SHAP values.
    """
    out: Dict[str, List[ShapReason]] = {}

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
    return HealthResponse(status="ok", version="0.1.0", offline=offline_mode())


@app.get("/risk-policy", response_model=RiskPolicyResponse)
def risk_policy() -> RiskPolicyResponse:
    """Return the versioned, non-sensitive behavioral priority classification policy."""
    return _current_risk_policy()


@app.get("/cases/{case_id}/sources")
def case_source_manifest(case_id: str, user: AuthenticatedUser = Depends(get_current_user)):
    from kautilya.ingestion.evidence import list_sources
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    return {"case_id": case_id, "sources": list_sources(case_id)}


@app.get("/cases/{case_id}/sources/{filename}")
def download_case_source(case_id: str, filename: str, user: AuthenticatedUser = Depends(get_current_user)):
    from fastapi.responses import Response
    from kautilya.ingestion.evidence import read_source
    if Role(user.role) == Role.VIEWER:
        raise HTTPException(403, "Original evidence contains unmasked data")
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    try:
        content = read_source(case_id, filename)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    if content is None:
        raise HTTPException(404, "Source not found")
    return Response(
        content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/db/status")
def database_sync_status(user: AuthenticatedUser = Depends(require_supervisor)) -> Dict[str, Any]:
    """Return SQLite database engine status, integrity, and live synchronized row counts."""
    return get_database_sync_status()


@app.get("/supervisor/stats", response_model=SupervisorStatsResponse)
def supervisor_command_stats(
    user: AuthenticatedUser = Depends(get_current_user),
) -> SupervisorStatsResponse:
    """Return real SQLite-backed operational telemetry for the Supervisor Command Center."""
    if Role(user.role) == Role.INVESTIGATOR:
        raise HTTPException(403, "Supervisor dashboard unavailable to investigators")
    is_viewer = Role(user.role) == Role.VIEWER
    data = get_supervisor_command_stats(
        cases_store=_cases,
        signed_store=_signed_reports,
        outbox_store=_dispatch_outbox,
        audit_log=audit_log,
        is_viewer=is_viewer,
    )
    return SupervisorStatsResponse(**data)


def _build_case_entry_from_inputs(
    case_id: str,
    accounts: List[Account],
    txns: List[Transaction],
    acct_types: Dict[str, str],
    victims: Set[str],
    offramps: Set[str],
    approved_accounts: Optional[List[str]] = None,
    holds: Optional[Dict[str, Any]] = None,
    dossier_citations: Optional[List[Dict[str, Any]]] = None,
    state_revision: int = 0,
    agent_state: Optional[Dict[str, Any]] = None,
    restore_only: bool = False,
    resolution_status: Optional[str] = None,
    refund_reference: Optional[str] = None,
) -> Dict[str, Any]:
    """Build deterministic case state; when ``restore_only=True``, emit no new audit events."""
    result = run_case(txns, acct_types, victims, offramps, include_graph=True)
    if result["scoring_mode"] == "hybrid":
        shap_map = {
            aid: [ShapReason(**term) for term in detail["reasons"]]
            for aid, detail in result["score_details"].items()
        }
    else:
        shap_map = _compute_shap_for_case(txns, acct_types, result["features"])

    nx_graph = result.pop("nx_graph")
    paths: List[List[str]] = []
    for v in sorted(victims):
        for off in sorted(offramps):
            if v in nx_graph and off in nx_graph:
                paths.extend(trace_paths(nx_graph, v, off))

    restored_approved = list(approved_accounts or [])
    holds_dict = dict(holds or {})
    has_confirmed_hold = any(
        isinstance(h, dict)
        and h.get("status") == "confirmed"
        and bool(h.get("bank_confirmation_reference"))
        for h in holds_dict.values()
    )

    if restore_only:
        supervisor, pre_gate_map = Supervisor.restore_case(
            case_id,
            accounts,
            txns,
            pipeline_result=result,
            agent_state=agent_state,
            approved_accounts=restored_approved,
            has_confirmed_hold=has_confirmed_hold,
        )
    else:
        supervisor = Supervisor.create_case(case_id, accounts, txns)
        supervisor.state.precomputed = {**result, "paths": paths}
        try:
            pre_gate_results = supervisor.run_until_gate()
        finally:
            supervisor.state.precomputed = {}
        pre_gate_map = {r.agent_name: r for r in pre_gate_results}
        if restored_approved:
            supervisor.state.approval_granted = True
            supervisor.state.approved_accounts = restored_approved
            supervisor.state.status = (
                CaseStatus.CLOSED if has_confirmed_hold else CaseStatus.AWAITING_BANK
            )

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
        "approved_accounts": restored_approved,
        "holds": holds_dict,
        "dossier_citations": list(dossier_citations or []),
        "state_revision": int(state_revision),
        "supervisor": supervisor,
        "pre_gate_results": pre_gate_map,
    }
    if resolution_status is not None:
        entry["resolution_status"] = resolution_status
    if refund_reference is not None:
        entry["refund_reference"] = refund_reference
    return entry


def _reconstruct_case_entry(
    case_id: str, raw_payload: Dict[str, Any]
) -> Dict[str, Any]:
    """Side-effect-free reconstructor used when hydrating persisted or snapshotted cases."""
    entry = _build_case_entry_from_inputs(
        case_id=case_id,
        accounts=raw_payload["accounts"],
        txns=raw_payload["transactions"],
        acct_types=raw_payload["account_types"],
        victims=raw_payload["victims"],
        offramps=raw_payload["offramps"],
        approved_accounts=raw_payload.get("approved_accounts"),
        holds=raw_payload.get("holds"),
        dossier_citations=raw_payload.get("dossier_citations"),
        state_revision=raw_payload.get("state_revision", 0),
        agent_state=raw_payload.get("agent_state"),
        restore_only=True,
        resolution_status=raw_payload.get("resolution_status"),
        refund_reference=raw_payload.get("refund_reference"),
    )
    entry["demo_mail_case"] = raw_payload.get("demo_mail_case") is True
    entry["owner"] = raw_payload.get("owner")
    entry["assigned"] = raw_payload.get("assigned", [])
    entry["reviewed_narrative"] = raw_payload.get("reviewed_narrative")
    return entry


_cases.set_reconstructor(_reconstruct_case_entry)


def _register_loaded_case(
    accounts: List[Account],
    txns: List[Transaction],
    acct_types: Dict[str, str],
    victims: Set[str],
    offramps: Set[str],
    *, demo_mail_case: bool = False, owner=None,
) -> Tuple[str, Dict[str, Any]]:
    """Run scoring, graph, and initial pre-gate agent pipeline and persist in SQLite."""
    case_id = str(uuid.uuid4())
    entry = _build_case_entry_from_inputs(
        case_id=case_id,
        accounts=accounts,
        txns=txns,
        acct_types=acct_types,
        victims=victims,
        offramps=offramps,
        restore_only=False,
    )
    entry["demo_mail_case"] = demo_mail_case
    entry["owner"] = owner
    _cases[case_id] = entry
    return case_id, entry


def _viewer_node_map(account_ids: List[str]) -> Dict[str, str]:
    mapping: Dict[str, str] = {}
    used: Dict[str, int] = {}
    for aid in sorted(set(account_ids)):
        masked = mask_account(aid)
        count = used.get(masked, 0) + 1
        used[masked] = count
        mapping[aid] = masked if count == 1 else f"{masked}#{count}"
    return mapping


def _redact_text_id(text: str, raw_id: str, masked_id: str) -> str:
    return text.replace(raw_id, masked_id) if raw_id and raw_id in text else text


from kautilya.api.auth_routes import create_auth_router  # noqa: E402
from kautilya.api.dispatch_routes import create_dispatch_router  # noqa: E402
from kautilya.api.freeze_request_routes import create_freeze_request_router  # noqa: E402
from kautilya.api.ingestion_routes import create_ingestion_router  # noqa: E402
from kautilya.api.nexus_routes import create_nexus_router  # noqa: E402
from kautilya.api.report_routes import create_report_router  # noqa: E402

app.include_router(create_auth_router())
app.include_router(create_ingestion_router(
    _register_loaded_case, register_demo_fn=partial(_register_loaded_case, demo_mail_case=True)
))
app.include_router(create_report_router(_cases, _signed_reports))
app.include_router(create_dispatch_router(_cases, _signed_reports, _dispatch_outbox))
app.include_router(create_freeze_request_router(_cases, _signed_reports, _dispatch_outbox))
app.include_router(create_nexus_router(_cases, _register_loaded_case))


@app.post("/cases/demo/load", response_model=CaseLoadResponse)
def load_demo(user: AuthenticatedUser = Depends(require_case_writer)) -> CaseLoadResponse:
    from kautilya.ingestion.evidence import archive_sources
    originals = {name: (SAMPLE_DIR / name).read_bytes() for name in ("accounts.csv", "transactions.csv")}
    accounts, txns, acct_types, victims, offramps = _load_sample_data(originals)
    case_id, _ = _register_loaded_case(accounts, txns, acct_types, victims, offramps, demo_mail_case=True,
                                       owner=[user.id, user.username])
    archive_sources(case_id, originals)
    return CaseLoadResponse(
        case_id=case_id,
        num_transactions=len(txns),
        num_accounts=len(acct_types),
    )


@app.get("/cases/{case_id}/summary", response_model=CaseLoadResponse)
def get_case_summary(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> CaseLoadResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    return CaseLoadResponse(
        case_id=case_id,
        num_transactions=len(case["transactions"]),
        num_accounts=len(case["account_types"]),
    )


@app.get("/cases/{case_id}/alerts", response_model=AlertsResponse)
def get_alerts(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> AlertsResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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
        masked_id = mask_account(aid) if is_viewer else aid
        rules_dicts = [
            {
                "name": f.name,
                "reason": _redact_text_id(f.reason, aid, masked_id) if is_viewer else f.reason,
            }
            for f in flags
        ]
        role = acct_types.get(aid, "unknown")
        feat = features.get(aid)
        rounded_score = round_risk_score(score)
        raw_alert_text = _build_alert_text(aid, role, rounded_score, rules_dicts)
        alerts.append(
            AlertItem(
                account_id=masked_id,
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
                alert_text=_redact_text_id(raw_alert_text, aid, masked_id) if is_viewer else raw_alert_text,
                scoring_mode=res["scoring_mode"],
                score_breakdown=res["score_details"].get(aid),
                shap_reasons=shap_map.get(aid, []),
            )
        )
    return AlertsResponse(
        case_id=case_id,
        alerts=alerts,
        risk_policy=_current_risk_policy(),
    )


@app.get("/cases/{case_id}/graph", response_model=GraphResponse)
def get_graph(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> GraphResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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

    id_map = _viewer_node_map(list(seen)) if is_viewer else {aid: aid for aid in seen}

    nodes: List[CytoscapeNode] = []
    for aid in sorted(seen):
        feat = features.get(aid)
        cm = crypto_matches.get(aid)
        cm_dump = cm.model_dump() if cm and cm.matched else None
        if cm_dump and is_viewer:
            cm_dump["account_id"] = mask_account(aid)
            if cm_dump.get("wallet_address"):
                cm_dump["wallet_address"] = mask_account(str(cm_dump["wallet_address"]))
        rounded_score = round_risk_score(scores.get(aid, 0.0))
        nodes.append(
            CytoscapeNode(
                data={
                    "id": id_map[aid],
                    "type": acct_types.get(aid, "unknown"),
                    "risk_score": rounded_score,
                    "risk_level": _risk_level(rounded_score),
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
                    "crypto_offramp": cm_dump,
                }
            )
        )

    edges = [
        CytoscapeEdge(
            data={
                "id": f"transfer-{index}" if is_viewer else t.txn_id,
                "source": id_map.get(t.from_account, t.from_account),
                "target": id_map.get(t.to_account, t.to_account),
                "amount": t.amount,
                "timestamp": t.timestamp,
                "channel": t.channel,
            }
        )
        for index, t in enumerate(sorted(txns, key=lambda row: (row.timestamp, row.txn_id)) if is_viewer else txns, 1)
    ]
    paths_out = [
        [id_map.get(n, mask_account(n)) for n in p] if is_viewer else p
        for p in case.get("victim_offramp_paths", [])
    ]
    return GraphResponse(
        case_id=case_id,
        nodes=nodes,
        edges=edges,
        top_collector=id_map.get(top_col, mask_account(top_col)) if (is_viewer and top_col) else top_col,
        victim_offramp_paths=paths_out,
        risk_policy=_current_risk_policy(),
    )


@app.get("/cases/{case_id}/accounts/{account_id}", response_model=AccountDetailResponse)
def get_account_detail(
    case_id: str,
    account_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> AccountDetailResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
    case = _cases[case_id]
    res = case["result"]
    features = res["features"]
    if account_id not in features:
        raise HTTPException(404, "Account not found in case")

    feat = features[account_id]
    score = round_risk_score(res["scores"].get(account_id, 0.0))
    role = case["account_types"].get(account_id, "unknown")
    masked_id = mask_account(account_id) if is_viewer else account_id
    flags = res["rule_flags"].get(account_id, [])
    rules_dicts = [
        {
            "name": f.name,
            "reason": _redact_text_id(f.reason, account_id, masked_id) if is_viewer else f.reason,
        }
        for f in flags
    ]
    cm = res.get("crypto_matches", {}).get(account_id)
    cm_dict = cm.model_dump() if cm and cm.matched else None
    if cm_dict and is_viewer:
        cm_dict["account_id"] = masked_id
        if cm_dict.get("wallet_address"):
            cm_dict["wallet_address"] = mask_account(str(cm_dict["wallet_address"]))
    _, citations = _get_legal_citations_for_account(role, rules_dicts, bool(cm_dict))

    return AccountDetailResponse(
        case_id=case_id,
        account_id=masked_id,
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
        scoring_mode=res["scoring_mode"],
        score_breakdown=res["score_details"].get(account_id),
        shap_reasons=case["shap_map"].get(account_id, []),
        legal_citations=citations,
        crypto_match=cm_dict,
        risk_policy=_current_risk_policy(),
    )


@app.get("/cases/{case_id}/replay", response_model=ReplayResponse)
def get_replay(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ReplayResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
    txns: List[Transaction] = _cases[case_id]["transactions"]
    sorted_txns = sorted(txns, key=lambda t: (t.timestamp, t.txn_id))
    all_accts = [t.from_account for t in sorted_txns] + [t.to_account for t in sorted_txns]
    id_map = _viewer_node_map(all_accts) if is_viewer else {a: a for a in set(all_accts)}

    bal: Dict[str, int] = {}
    active: set[str] = set()
    steps: List[ReplayStep] = []

    for idx, t in enumerate(sorted_txns, start=1):
        src = id_map.get(t.from_account, t.from_account)
        dst = id_map.get(t.to_account, t.to_account)
        bal[src] = bal.get(src, 0) - t.amount
        bal[dst] = bal.get(dst, 0) + t.amount
        active.add(src)
        active.add(dst)
        steps.append(
            ReplayStep(
                step=idx,
                txn_id=f"transfer-{idx}" if is_viewer else t.txn_id,
                from_account=src,
                to_account=dst,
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
    user: AuthenticatedUser = Depends(get_current_user),
) -> FreezeListResponse:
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
    is_viewer = Role(user.role) == Role.VIEWER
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

    items = []
    for e in fl:
        rounded_risk = round_risk_score(e.risk)
        items.append(
            FreezeItem(
                account_id=mask_account(e.account_id) if is_viewer else e.account_id,
                balance=e.balance,
                risk=rounded_risk,
                priority=round(e.priority, 2),
                risk_level=_risk_level(rounded_risk),
            )
        )
    approved = [
        mask_account(a) if is_viewer else a
        for a in case.get("approved_accounts", [])
    ]
    return FreezeListResponse(
        case_id=case_id,
        total_recoverable=recovery.total_recoverable,
        recovery_share=round(recovery.recovery_share, 4),
        freeze_list=items,
        approved_accounts=approved,
        holds=holds_out,
        risk_policy=_current_risk_policy(),
    )


@app.get("/cases/{case_id}/what-if", response_model=WhatIfResponse)
def get_what_if(
    case_id: str,
    delay_hours: float = Query(default=0.0, ge=0.0, le=24.0),
    accounts: Optional[str] = Query(default=None),
    user: AuthenticatedUser = Depends(get_current_user),
) -> WhatIfResponse:
    return _delay_curve(case_id, accounts, user, [delay_hours])[0]


@app.get("/cases/{case_id}/what-if/curve", response_model=List[WhatIfResponse])
def get_delay_curve(case_id: str, user: AuthenticatedUser = Depends(get_current_user)):
    return _delay_curve(case_id, None, user, [0, 2, 4, 6, 8])


def _delay_curve(case_id, accounts, user, hours):
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
    case = _cases[case_id]
    res = case["result"]

    if accounts:
        freeze_accounts = [a.strip() for a in accounts.split(",") if a.strip()]
    else:
        freeze_accounts = [e.account_id for e in res["freeze_list"]]

    sim_input = {
        "transactions": case["transactions"],
        "victims": case["victims"],
        "offramps": case["offramps"],
    }
    immediate = what_if(sim_input, freeze_accounts, minutes_delay=0.0)
    return [_delay_point(case_id, h, sim_input, freeze_accounts, immediate, is_viewer) for h in hours]


def _delay_point(case_id, delay_hours, sim_input, freeze_accounts, immediate, is_viewer):
    delay_minutes = round(delay_hours * 60.0, 2)
    delayed = immediate if not delay_minutes else what_if(sim_input, freeze_accounts, minutes_delay=delay_minutes)
    leakage = max(0, immediate - delayed)
    leakage_pct = round((leakage / immediate) * 100.0, 1) if immediate > 0 else 0.0

    return WhatIfResponse(
        case_id=case_id,
        delay_hours=delay_hours,
        delay_minutes=delay_minutes,
        freeze_accounts=[mask_account(a) for a in freeze_accounts] if is_viewer else freeze_accounts,
        immediate_recoverable=immediate,
        delayed_recoverable=delayed,
        leakage=leakage,
        leakage_pct=leakage_pct,
    )


@app.post("/freeze/approve", response_model=FreezeApprovalResponse)
def approve_freeze(
    req: FreezeApprovalRequest,
    user: AuthenticatedUser = Depends(require_supervisor),
) -> FreezeApprovalResponse:
    raise HTTPException(
        410,
        "Direct approval is retired. Submit a freeze request and have a different supervisor review it via /freeze-requests/{id}/approve.",
    )


@app.post(
    "/cases/{case_id}/freeze/approve-all",
    response_model=ApproveAllFreezesResponse,
)
def approve_all_case_freezes(
    case_id: str,
    req: Optional[ApproveAllFreezesRequest] = None,
    user: AuthenticatedUser = Depends(require_supervisor),
) -> ApproveAllFreezesResponse:
    raise HTTPException(
        410,
        "Direct approval is retired. Submit a freeze request and have a different supervisor review it via /freeze-requests/{id}/approve.",
    )


@app.post("/cases/{case_id}/holds/{account_id}/extend", response_model=HoldDeadlineItem)
def extend_case_hold(
    case_id: str,
    account_id: str,
    req: HoldExtendRequest,
    user: AuthenticatedUser = Depends(require_supervisor),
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
    _cases.sync(case_id)
    actor_name = user.display_name or user.username
    audit_log.log_action(
        action="hold_extended",
        actor=actor_name,
        case_id=case_id,
        account_id=account_id,
        model_version="v1.0.0",
        details={"extension_days": new_ext, "username": user.username},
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


@app.post(
    "/cases/{case_id}/holds/{account_id}/legal-direction",
    response_model=HoldDeadlineItem,
)
def cover_hold_legal_direction(
    case_id: str,
    account_id: str,
    req: HoldLegalDirectionRequest,
    user: AuthenticatedUser = Depends(require_supervisor),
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
    _cases.sync(case_id)
    actor_name = user.display_name or user.username
    audit_log.log_action(
        action="hold_legal_direction",
        actor=actor_name,
        case_id=case_id,
        account_id=account_id,
        model_version="v1.0.0",
        details={"reference": meta["legal_direction_ref"], "username": user.username},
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
def verify_audit(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuditVerifyResponse:
    tampered = audit_log.verify_integrity()
    blocks = audit_log.chain.blocks
    latest_hash = blocks[-1].block_hash if blocks else None
    return AuditVerifyResponse(
        valid=tampered is None,
        tampered_index=tampered,
        total_records=len(audit_log.records),
        latest_hash=latest_hash,
    )


@app.get("/cases/{case_id}/agents", response_model=AgentsTraceResponse)
def get_agents_trace(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> AgentsTraceResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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
            out_data = dict(res.output_data) if res else {}
            # Free-form summaries and nested agent data can contain raw identifiers.
            if is_viewer:
                out_data = {}
            agents_out.append(
                AgentPipelineItem(
                    order=order,
                    name=ag.name,
                    role=ag.role,
                    status=st,
                    summary=res.summary if res and not is_viewer else f"{ag.name} executed",
                    output_data=out_data,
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
            if state.approval_granted and state.status == CaseStatus.CLOSED:
                report_data = dict(state.final_report) if state.final_report else {}
                if is_viewer and report_data:
                    if report_data.get("top_collector"):
                        report_data["top_collector"] = mask_account(
                            str(report_data["top_collector"])
                        )
                    report_data["approved_freezes"] = [
                        mask_account(str(a))
                        for a in report_data.get("approved_freezes", [])
                    ]
                    report_data["crypto_offramps"] = [
                        mask_account(str(a))
                        for a in report_data.get("crypto_offramps", [])
                    ]
                agents_out.append(
                    AgentPipelineItem(
                        order=7,
                        name=ag.name,
                        role=ag.role,
                        status="COMPLETED",
                        summary="Forensic case dossier compiled and closed after verified bank hold confirmation.",
                        output_data={} if is_viewer else report_data,
                    )
                )
            elif state.approval_granted:
                agents_out.append(
                    AgentPipelineItem(
                        order=7,
                        name=ag.name,
                        role=ag.role,
                        status="AWAITING_BANK",
                        summary="Dispatched to local outbox; awaiting verified bank confirmation before closing case.",
                        output_data={},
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
            details={} if is_viewer else e.get("details", {}),
        )
        for e in state.agent_trace
    ]

    approved_accts = [
        mask_account(a) if is_viewer else a for a in state.approved_accounts
    ]
    final_rep = dict(state.final_report) if state.final_report else None
    if is_viewer and final_rep:
        if final_rep.get("top_collector"):
            final_rep["top_collector"] = mask_account(str(final_rep["top_collector"]))
        final_rep["approved_freezes"] = [
            mask_account(str(a)) for a in final_rep.get("approved_freezes", [])
        ]

    return AgentsTraceResponse(
        case_id=case_id,
        case_status=state.status.value,
        approval_granted=state.approval_granted,
        approved_by=state.approved_by,
        approval_timestamp=state.approval_timestamp,
        approved_accounts=approved_accts,
        agents=agents_out,
        step_logs=logs,
        legal_notices=[]
        if is_viewer
        else list(state.legal_packet.get("statutory_notices", [])),
        final_report=None if is_viewer else final_rep,
    )


# ── Screen 7: Evidence & Audit ──────────────────────────────────────


@app.get("/cases/{case_id}/evidence", response_model=EvidenceAuditResponse)
def get_case_evidence(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> EvidenceAuditResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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
    blocks: List[AuditBlockItem] = []
    for b in raw_blocks:
        if (b.get("payload") or {}).get("case_id") != case_id:
            continue
        if is_viewer and isinstance(b.get("payload"), dict):
            payload = dict(b["payload"])
            payload["details"] = {}
            if payload.get("account_id"):
                payload["account_id"] = mask_account(str(payload["account_id"]))
            blocks.append(AuditBlockItem(**{**b, "payload": payload}))
        else:
            blocks.append(AuditBlockItem(**b))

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


@app.get("/cases/{case_id}/crypto", response_model=CryptoWatchlistResponse)
def get_case_crypto(
    case_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> CryptoWatchlistResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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
        wallet = (
            mask_account(match.wallet_address)
            if (is_viewer and match.wallet_address)
            else match.wallet_address
        )
        items.append(
            CryptoWatchlistItem(
                account_id=mask_account(aid) if is_viewer else aid,
                matched=True,
                in_case=True,
                inflow_amount=inflow_amt,
                exchange_name=match.exchange_name,
                wallet_address=wallet,
                asset=match.asset,
                category=match.category,
                risk_level=match.risk_level,
                notes=match.notes,
                str_snippet=None
                if is_viewer
                else crypto_watchlist.generate_str_snippet(aid, inflow_amt),
            )
        )

    matched_count = len(items)

    for aid, entry in sorted(crypto_watchlist.entries.items()):
        if aid in seen_ids:
            continue
        raw_wallet = entry.get("wallet_address")
        items.append(
            CryptoWatchlistItem(
                account_id=mask_account(aid) if is_viewer else aid,
                matched=False,
                in_case=False,
                inflow_amount=0,
                exchange_name=entry.get("exchange_name"),
                wallet_address=mask_account(str(raw_wallet))
                if (is_viewer and raw_wallet)
                else raw_wallet,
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


@app.get("/copilot/local")
def local_status(user: AuthenticatedUser = Depends(get_current_user)):
    if Role(user.role) == Role.VIEWER:
        raise HTTPException(403, "Investigation access required")
    return brief.status()


@app.post("/cases/{case_id}/copilot/manual")
def manual_colab(case_id: str, req: colab.ManualRequest, user: AuthenticatedUser = Depends(require_csrf)):
    if offline_mode():
        raise HTTPException(403, "Colab is disabled in offline mode.")
    import hashlib
    if Role(user.role) == Role.VIEWER or case_id not in _cases or not _cases[case_id].get("demo_mail_case"):
        raise HTTPException(403, "Load the built-in demo case as an officer.")
    question = req.question.strip()
    if not question or contains_write_verb(question):
        raise HTTPException(422, "Ask a read-only case question.")
    if review.asks_bank_status(question):
        raise HTTPException(422, "Use Bank responses for recorded outcomes. No notebook transfer is needed.")
    graph = run_copilot_query(case_id, CopilotQueryRequest(query=question), user)
    rows = brief.question_sources(_cases[case_id], question, graph)
    record = "\n".join(f"{r['label']} — {r['detail']}" for r in rows)
    if not record or len(record.encode()) > 6500:
        raise HTTPException(422, "Try a more specific question or account ID.")
    prompt = brief.make_prompt(record, "ask", question)
    job = hashlib.sha256(f"{user.session_jti}:{case_id}:{prompt}".encode()).hexdigest()
    if not req.reply:
        return {"cell": colab.manual_cell(job, prompt)}
    try:
        answer = colab.ManualReply.model_validate_json(req.reply)
    except ValueError:
        raise HTTPException(422, "Paste only the JSON output line from Colab.") from None
    if job != answer.job:
        raise HTTPException(409, "The question, case or session changed. Generate a new cell.")
    if not brief.valid_answer(answer.text, record, question):
        raise HTTPException(422, "Answer failed number, repetition or length checks. Review the records.")
    audit_log.log_action(action="copilot_brief", actor=user.username, case_id=case_id,
                         model_version="manual-import", details={"task":"ask","mode":"manual"})
    return {"text": answer.text, "sources": rows}


@app.post("/cases/{case_id}/copilot/colab/{action}")
def colab_pair(case_id: str, action: str, request: Request, user: AuthenticatedUser = Depends(require_csrf)):
    if offline_mode():
        raise HTTPException(403, "Colab is disabled in offline mode.")
    from pathlib import Path
    if Role(user.role) == Role.VIEWER or case_id not in _cases or not _cases[case_id].get("demo_mail_case"):
        raise HTTPException(403, "Colab is limited to the built-in demo case and officer accounts.")
    if action in ("pair", "relay"):
        folder = Path(colab.__file__).parent
        files = ("relay.py", "relay_cell.txt") if action == "relay" else ("colab_cell.txt",)
        cell = "\n".join((folder / name).read_text(encoding="utf8") for name in files)
        return JSONResponse({"key": colab.pair(user.session_jti, case_id, automatic=action == "relay"), "cell": cell},
                            headers={"Cache-Control": "no-store"})
    if action not in ("status", "disconnect"):
        raise HTTPException(404)
    return colab.state(user.session_jti, case_id, request.headers.get("X-Colab-Key", ""),
                       disconnect=action == "disconnect")


@app.post("/copilot/colab/exchange")
async def colab_exchange(request: Request):
    if offline_mode():
        raise HTTPException(403, "Colab is disabled in offline mode.")
    # Credentialless browser call. Only this route accepts the ephemeral notebook key.
    if request.headers.get("content-type", "").split(";")[0] != "text/plain":
        raise HTTPException(415)
    raw = bytearray()
    async for part in request.stream():
        raw.extend(part)
        if len(raw) > 16384:
            raise HTTPException(413)
    try:
        data = colab.Exchange.model_validate_json(raw)
    except ValueError:
        raise HTTPException(400, "Invalid notebook request") from None
    return JSONResponse(colab.exchange(data), headers={"Access-Control-Allow-Origin": "*",
                                                       "Cache-Control": "no-store"})


@app.post("/cases/{case_id}/assignment")
def assign_investigator(case_id: str, req: dict, user: AuthenticatedUser = Depends(require_supervisor)):
    from kautilya.auth.service import get_auth_service
    case = _cases.get(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    if not isinstance(req.get("username"), str) or type(req.get("grant")) is not bool:
        raise HTTPException(422, "Provide an investigator username and grant decision.")
    officer = get_auth_service().store.get_user_by_username(req["username"].strip())
    if not officer or officer.role != "investigator":
        raise HTTPException(422, "Select an investigator.")
    identity = [officer.id, officer.username]
    if identity == case.get("owner"):
        raise HTTPException(409, "The creator already owns this case.")
    version = _cases.get_revision(case_id)
    assigned = [a for a in case.get("assigned", []) if a != identity]
    if req["grant"]:
        assigned.append(identity)
    _cases.save_metadata(case_id, case, version, assigned=assigned)
    audit_log.log_action(action="case_access_granted" if req["grant"] else "case_access_revoked",
                         actor=user.username, case_id=case_id, details={"investigator":officer.username})
    return {"assigned":req["grant"]}


@app.get("/cases/{case_id}/narrative")
def pending_narrative(case_id: str, user: AuthenticatedUser = Depends(require_supervisor)):
    return JSONResponse({"draft": narrative.pending(case_id)}, headers={"Cache-Control":"no-store"})


@app.post("/cases/{case_id}/narrative")
def review_narrative(case_id: str, decision: narrative.Decision, user: AuthenticatedUser = Depends(require_supervisor)):
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    draft = narrative.decide(_cases, case_id, user, decision)
    audit_log.log_action(action="narrative_accepted" if decision.accept else "narrative_rejected",
                         actor=user.username, case_id=case_id,
                         details={"digest": decision.digest, "author":draft["author"]})
    return {"accepted":decision.accept}


@app.post("/cases/{case_id}/copilot/brief")
def local_brief(case_id: str, req: brief.BriefRequest, user: AuthenticatedUser = Depends(require_csrf)):
    if Role(user.role) == Role.VIEWER:
        raise HTTPException(403, "Investigation access required")
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    state = narrative.snapshot(case_id, _cases[case_id]) if req.task == "report" and req.submit_review else None
    bank_query = (req.task == "bank" or (req.task == "report" and req.report == "bank response")
                  or (req.task == "ask" and review.asks_bank_status(req.question)))
    remote = None
    if req.colab_key and offline_mode():
        raise HTTPException(403, "Colab is disabled in offline mode.")
    if req.colab_key and _cases[case_id].get("demo_mail_case"):
        remote = partial(colab.request, user.session_jti, case_id, req.colab_key)
    if req.task == "complaint":
        if not remote or not req.complaint.strip():
            raise HTTPException(422, "Pair Colab and enter a fictional complaint.")
        reply = remote(review.complaint_prompt(req.complaint))
        rows = review.complaint_fields(reply.text, req.complaint) if reply else []
        if not rows:
            raise HTTPException(422, "No valid extraction. Check pairing and retry with a shorter fictional complaint.")
        result = dict(mode="colab", text="Unverified complaint excerpts. Check each field before manual entry.",
                      sources=rows, elapsed_ms=round(reply.seconds*1000), reason="", metrics=brief.metrics(),
                      performance=dict(gpu=reply.gpu, tokens=reply.tokens, seconds=round(reply.seconds, 2)))
    elif req.task == "ask":
        if not req.question.strip() or contains_write_verb(req.question):
            raise HTTPException(422, "Ask a read-only question about the case.")
        graph = run_copilot_query(case_id, CopilotQueryRequest(query=req.question), user)
        rows = brief.question_sources(_cases[case_id], req.question, graph, req.account)
    elif req.task == "nexus":
        rows = review.nexus_rows(user.session_jti)
        if not rows:
            raise HTTPException(422, "Run a Nexus preset scan in this session first. Results expire after 15 minutes.")
    else:
        rows = brief.sources(_cases[case_id], req)
    if req.task != "complaint":
        task = f"{req.report} report draft for human review" if req.task == "report" else req.task
        if bank_query:
            from kautilya.recovery.freeze_requests import FreezeRequestStore
            records = FreezeRequestStore().list_requests(viewer_role=Role(user.role), username=user.username, case_id=case_id)
            bank = review.request_rows(records) or review.bank_rows(_cases[case_id])
            rows = (brief.sources(_cases[case_id], brief.BriefRequest(task="summary"))[:2] if req.task == "ask" else []) + bank
            text = "Recorded evidence only. A hold does not establish restitution.\n" + "\n".join(
                f"{row['label']} — {row['detail']}" for row in rows)
            result = dict(mode="ledger", text=text,
                          sources=rows, elapsed_ms=0, reason="", metrics=brief.metrics())
        else:
            result = brief.draft(rows, task, req.question, remote)
    if state and Role(user.role) == Role.INVESTIGATOR and result["mode"] in ("qwen", "colab"):
        result["review_digest"] = narrative.offer(case_id, state, user, req.report, result)
    audit_log.log_action(
        action="copilot_brief", actor=user.username, case_id=case_id,
        model_version={"qwen": "qwen3:4b", "colab": colab.MODEL}.get(result["mode"], result["mode"]),
        details={"task": req.task, "elapsed_ms": result["elapsed_ms"], "mode": result["mode"],
                 "remote_fallback": result.get("remote_fallback", False)},
    )
    return result


@app.post("/cases/{case_id}/copilot", response_model=CopilotQueryResponse)
def run_copilot_query(
    case_id: str,
    req: CopilotQueryRequest,
    user: AuthenticatedUser = Depends(require_csrf),
) -> CopilotQueryResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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

    res = execute_query(
        plan,
        case["nx_graph"],
        case.get("accounts"),
        transactions=case.get("transactions"),
    )
    resolved_plan = res.plan

    highlight: List[str] = []
    if "node" in resolved_plan.parameters:
        highlight.append(str(resolved_plan.parameters["node"]))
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

    highlight_unique = list(dict.fromkeys(highlight))
    if is_viewer:
        highlight_unique = [mask_account(x) for x in highlight_unique]

    return CopilotQueryResponse(
        case_id=case_id,
        query=req.query,
        accepted=True,
        intent=resolved_plan.intent,
        description=resolved_plan.description,
        parameters={} if is_viewer else resolved_plan.parameters,
        rejection_reason=None,
        data={"masked": True} if is_viewer else res.data,
        highlight_nodes=highlight_unique,
        error=res.error,
    )


@app.get("/cases/{case_id}/legal", response_model=LegalRagResponse)
def get_case_legal(
    case_id: str,
    account_id: Optional[str] = Query(default=None),
    query: Optional[str] = Query(default=None),
    top_k: int = Query(default=5, ge=1, le=10),
    user: AuthenticatedUser = Depends(get_current_user),
) -> LegalRagResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    is_viewer = Role(user.role) == Role.VIEWER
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

    act_counts: Dict[str, Dict[str, Any]] = {}
    for ch in rag.chunks:
        entry = act_counts.setdefault(
            ch.document,
            {
                "document": ch.document,
                "act": ch.act or ch.document,
                "chunk_count": 0,
                "reviewer_status": getattr(ch, "reviewer_status", "unverified"),
                "content_type": getattr(ch, "content_type", "unverified_text"),
                "is_verbatim": bool(getattr(ch, "is_verbatim", False)),
                "source_url": getattr(ch, "source_url", ""),
            },
        )
        entry["chunk_count"] += 1

    saved_raw = case.get("dossier_citations", [])
    saved_items = [
        DossierCitationItem(
            **{
                **item,
                "account_id": mask_account(item["account_id"])
                if (is_viewer and item.get("account_id"))
                else item.get("account_id"),
            }
        )
        for item in saved_raw
    ]

    return LegalRagResponse(
        case_id=case_id,
        account_id=mask_account(account_id) if (is_viewer and account_id) else account_id,
        query_used=q_used,
        total_chunks_indexed=len(rag.chunks),
        citations=citations,
        indexed_acts=[IndexedActInfo(**v) for v in act_counts.values()],
        saved_citations=saved_items,
    )


@app.post("/cases/{case_id}/legal/citations", response_model=DossierCitationItem)
def add_legal_citation_to_dossier(
    case_id: str,
    req: DossierCitationRequest,
    user: AuthenticatedUser = Depends(require_case_writer),
) -> DossierCitationItem:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    if Role(user.role) == Role.VIEWER:
        raise HTTPException(403, "Viewer role cannot add citations to case dossier")

    case = _cases[case_id]
    rag = get_legal_rag()
    chunk = next((c for c in rag.chunks if c.chunk_id == req.chunk_id), None)
    if chunk is None:
        raise HTTPException(404, "Statute chunk not found in index")

    dossier_list: List[Dict[str, Any]] = case.setdefault("dossier_citations", [])
    existing = next((d for d in dossier_list if d["chunk_id"] == chunk.chunk_id), None)
    if existing is not None:
        return DossierCitationItem(**existing)

    actor_name = user.display_name or user.username
    ts = datetime.now(timezone.utc).isoformat()
    block = audit_log.log_action(
        action="legal_citation_added",
        actor=actor_name,
        case_id=case_id,
        account_id=req.account_id,
        model_version="v1.0.0",
        details={
            "chunk_id": chunk.chunk_id,
            "act": chunk.act,
            "section_number": chunk.section_number,
            "heading": chunk.heading,
            "source_file": chunk.source_file,
            "chunk_sha256": chunk.sha256,
            "reviewer_status": getattr(chunk, "reviewer_status", "unverified"),
            "query_used": req.query_used,
            "username": user.username,
        },
        timestamp=ts,
    )
    record = {
        "chunk_id": chunk.chunk_id,
        "document": chunk.document,
        "act": chunk.act,
        "section_number": chunk.section_number,
        "heading": chunk.heading,
        "section": chunk.section,
        "source_file": chunk.source_file,
        "amended_up_to": chunk.amended_up_to,
        "sha256": chunk.sha256,
        "source_url": getattr(chunk, "source_url", ""),
        "publication_date": getattr(chunk, "publication_date", ""),
        "locator": getattr(chunk, "locator", ""),
        "content_type": getattr(chunk, "content_type", "unverified_text"),
        "is_verbatim": bool(getattr(chunk, "is_verbatim", False)),
        "reviewer_status": getattr(chunk, "reviewer_status", "unverified"),
        "account_id": req.account_id,
        "query_used": req.query_used,
        "added_by": actor_name,
        "added_at": ts,
        "audit_block_index": block.index,
        "audit_block_hash": block.hash,
    }
    dossier_list.append(record)
    _cases.sync(case_id)
    return DossierCitationItem(**record)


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

    limits = {aid: h["confirmed_amount"] for aid, h in case.get("holds", {}).items()
              if h.get("status") == "confirmed" and h.get("confirmed_amount", 0) > 0
              and evaluate_hold_deadline(account_id=aid, start_date=h["start_date"],
                  as_of=datetime.now(timezone.utc).date(), extension_days=h.get("extension_days", 0),
                  covered_by_legal_direction=h.get("covered_by_legal_direction", False),
                  legal_direction_ref=h.get("legal_direction_ref")).status != "expired"}
    confirmed = attribute_victim_funds(case["transactions"], case["victims"], case["offramps"],
                                       method=method, limits=limits) if limits else None
    by_id = {v.victim_id: v.proposed_share for v in confirmed.victims} if confirmed else {}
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
                confirmed_share=by_id.get(v.victim_id, 0),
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
        [
            "One or more transfers exceeded known intermediary balances; shortfall treated as unattributed."
        ]
        if (is_viewer and result.warnings)
        else result.warnings
    )

    return AttributionResponse(
        confirmed_pool=sum(limits.values()),
        confirmed_unallocated=sum(limits.values()) - sum(by_id.values()),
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
    user: AuthenticatedUser = Depends(get_current_user),
) -> AttributionResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    return _build_attribution_response(case_id, _cases[case_id], method, Role(user.role))


@app.post("/cases/{case_id}/attribution/report", response_model=AttributionReportResponse)
def generate_attribution_report(
    case_id: str,
    req: AttributionReportRequest,
    user: AuthenticatedUser = Depends(require_csrf),
) -> AttributionReportResponse:
    if case_id not in _cases:
        raise HTTPException(404, "Case not found")
    case = _cases[case_id]
    if req.victim_id and req.victim_id not in case["victims"]:
        raise HTTPException(404, "Victim account not found in case")
    role = Role(user.role)
    attr = _build_attribution_response(case_id, case, req.method, role)
    generated_at = datetime.now(timezone.utc).isoformat()
    is_viewer = role == Role.VIEWER
    logged_victim = (
        mask_account(req.victim_id)
        if (is_viewer and req.victim_id)
        else req.victim_id
    )
    actor_name = user.display_name or user.username
    audit_log.log_action(
        action="attribution_report",
        actor=actor_name,
        case_id=case_id,
        account_id=logged_victim,
        model_version="v1.0.0",
        details={
            "method": req.method,
            "total_held": attr.total_held,
            "generated_at": generated_at,
            "username": user.username,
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
        actor=actor_name,
        evidence_hash=latest_hash,
        attribution=attr,
    )
