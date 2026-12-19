"""Supervisor controller orchestrating the 7 logged investigation agents.

Separates initial execution (``run_until_gate``) and explicit versioned
recomputation (``recompute_until_gate``) from pure, side-effect-free state
restoration (``restore_case`` / ``export_state``) so reloading a persisted
case never appends duplicate analysis records to ``audit_log``.
"""

from __future__ import annotations

import enum
from dataclasses import asdict, dataclass, is_dataclass
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from kautilya.agents.agents import (
    AnalystAgent,
    EntityResolverAgent,
    LegalAgent,
    RecoveryAgent,
    ReportAgent,
    TracerAgent,
    TriageAgent,
)
from kautilya.agents.base import CaseStatus, InvestigationState
from kautilya.audit.log import audit_log
from kautilya.config import is_high_risk, round_risk_score
from kautilya.ingestion.validator import Account, Transaction

AGENT_STATE_SCHEMA_VERSION = 1


def _json_safe(value: Any) -> Any:
    """Recursively convert agent state objects into plain JSON-serializable values."""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, enum.Enum):
        return _json_safe(value.value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if hasattr(value, "item") and callable(value.item):
        try:
            return value.item()
        except Exception:
            pass
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_safe(v) for v in value]
    if hasattr(value, "model_dump") and callable(value.model_dump):
        return _json_safe(value.model_dump(mode="json"))
    if is_dataclass(value) and not isinstance(value, type):
        return _json_safe(asdict(value))
    return str(value)


@dataclass
class RestoredAgentResult:
    """Read-only representation of a persisted pre-gate agent step result."""

    agent_name: str
    summary: str
    output_data: Dict[str, Any]
    status: str = "COMPLETED"
    success: bool = True


class Supervisor:
    """Multi-agent controller routing by case state with a strict human approval gate."""

    def __init__(self, state: InvestigationState) -> None:
        self.state = state
        self.triage_agent = TriageAgent()
        self.tracer_agent = TracerAgent()
        self.analyst_agent = AnalystAgent()
        self.entity_resolver_agent = EntityResolverAgent()
        self.recovery_agent = RecoveryAgent()
        self.legal_agent = LegalAgent()
        self.report_agent = ReportAgent()

    @classmethod
    def create_case(
        cls,
        case_id: str,
        accounts: List[Account],
        transactions: List[Transaction],
    ) -> Supervisor:
        """Initialize supervisor with input accounts and transactions."""
        acct_types = {a.account_id: a.account_type for a in accounts}
        state = InvestigationState(
            case_id=case_id,
            accounts=accounts,
            transactions=transactions,
            account_types=acct_types,
        )
        return cls(state)

    def _build_fallback_pre_gate_results(
        self,
        pipeline_result: Optional[Dict[str, Any]],
    ) -> Dict[str, RestoredAgentResult]:
        """Build read-only pre-gate summaries for legacy rows lacking ``agent_state_json``."""
        res = pipeline_result or {}
        val = res.get("validation")
        graph = res.get("graph") or {}
        scores = res.get("scores") or {}
        recovery = res.get("recovery")
        freeze_list = res.get("freeze_list") or []
        high_risk_count = sum(
            1 for s in scores.values() if is_high_risk(round_risk_score(s))
        )
        conserved = bool(getattr(val, "conserved", True)) if val is not None else True
        num_nodes = int(graph.get("num_nodes", len(self.state.accounts)))
        num_edges = int(graph.get("num_edges", len(self.state.transactions)))
        total_rec = int(getattr(recovery, "total_recoverable", 0) or 0)

        entries = [
            RestoredAgentResult(
                agent_name=self.triage_agent.name,
                summary=(
                    f"Restored validated ledger ({len(self.state.accounts)} accounts, "
                    f"{len(self.state.transactions)} transactions; "
                    f"conservation={'conserved' if conserved else 'discrepancy'})."
                ),
                output_data={"conserved": conserved, "restored": True},
            ),
            RestoredAgentResult(
                agent_name=self.tracer_agent.name,
                summary=f"Restored graph trace ({num_nodes} nodes, {num_edges} edges).",
                output_data={
                    "num_nodes": num_nodes,
                    "num_edges": num_edges,
                    "top_collector": graph.get("top_collector"),
                    "restored": True,
                },
            ),
            RestoredAgentResult(
                agent_name=self.analyst_agent.name,
                summary=(
                    f"Restored risk scores for {len(scores)} accounts "
                    f"({high_risk_count} classified HIGH)."
                ),
                output_data={
                    "scored_accounts": len(scores),
                    "high_risk_count": high_risk_count,
                    "restored": True,
                },
            ),
            RestoredAgentResult(
                agent_name=self.entity_resolver_agent.name,
                summary="Restored entity resolution snapshot (no new investigation events logged).",
                output_data={"restored": True},
            ),
            RestoredAgentResult(
                agent_name=self.recovery_agent.name,
                summary=(
                    f"Restored recovery plan ({len(freeze_list)} candidate accounts, "
                    f"estimated remaining {total_rec:,})."
                ),
                output_data={
                    "total_recoverable": total_rec,
                    "freeze_recommendations": [str(e.account_id) for e in freeze_list],
                    "restored": True,
                },
            ),
        ]
        return {item.agent_name: item for item in entries}

    def export_state(
        self,
        pre_gate_results: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Serialize persisted workflow state & pre-gate outputs for SQLite storage."""
        st = self.state
        serialized_pre: Dict[str, Any] = {}
        for name, item in (pre_gate_results or {}).items():
            raw_status = getattr(item, "status", "COMPLETED")
            serialized_pre[str(name)] = {
                "agent_name": str(getattr(item, "agent_name", name)),
                "summary": str(getattr(item, "summary", "")),
                "output_data": _json_safe(dict(getattr(item, "output_data", {}) or {})),
                "status": str(
                    raw_status.value if isinstance(raw_status, enum.Enum) else raw_status
                ),
                "success": bool(getattr(item, "success", True)),
            }
        return {
            "schema_version": AGENT_STATE_SCHEMA_VERSION,
            "status": st.status.value if isinstance(st.status, enum.Enum) else str(st.status),
            "approval_granted": bool(st.approval_granted),
            "approved_by": st.approved_by,
            "approval_timestamp": st.approval_timestamp,
            "approved_accounts": list(st.approved_accounts or []),
            "legal_packet": _json_safe(dict(st.legal_packet or {})),
            "final_report": _json_safe(st.final_report)
            if st.final_report is not None
            else None,
            "agent_trace": _json_safe(list(st.agent_trace or [])),
            "pre_gate_results": serialized_pre,
        }

    @classmethod
    def restore_case(
        cls,
        case_id: str,
        accounts: List[Account],
        transactions: List[Transaction],
        *,
        pipeline_result: Optional[Dict[str, Any]] = None,
        agent_state: Optional[Dict[str, Any]] = None,
        approved_accounts: Optional[List[str]] = None,
        has_confirmed_hold: bool = False,
    ) -> Tuple[Supervisor, Dict[str, RestoredAgentResult]]:
        """Restore a persisted case without rerunning agents or writing audit records."""
        sup = cls.create_case(case_id, accounts, transactions)
        state = sup.state

        if pipeline_result:
            field_map = (
                ("validation_result", pipeline_result.get("validation")),
                ("graph_data", pipeline_result.get("graph")),
                ("features", pipeline_result.get("features")),
                ("scores", pipeline_result.get("scores")),
                ("rule_flags", pipeline_result.get("rule_flags")),
                ("recovery_result", pipeline_result.get("recovery")),
                ("crypto_matches", pipeline_result.get("crypto_matches")),
            )
            for attr, val in field_map:
                if val is not None and hasattr(state, attr):
                    setattr(state, attr, val)
            if pipeline_result.get("freeze_list") is not None and hasattr(
                state, "freeze_recommendations"
            ):
                state.freeze_recommendations = list(pipeline_result["freeze_list"])

        saved = agent_state if isinstance(agent_state, dict) else {}
        raw_status = saved.get("status")
        if raw_status is not None:
            try:
                state.status = CaseStatus(str(raw_status))
            except ValueError:
                state.status = CaseStatus.AWAITING_APPROVAL
        else:
            state.status = CaseStatus.AWAITING_APPROVAL

        restored_approved = list(
            approved_accounts
            if approved_accounts is not None
            else saved.get("approved_accounts") or []
        )
        state.approved_accounts = restored_approved
        state.approved_by = saved.get("approved_by")
        state.approval_timestamp = saved.get("approval_timestamp")
        if isinstance(saved.get("legal_packet"), dict):
            state.legal_packet = dict(saved["legal_packet"])
        if isinstance(saved.get("final_report"), dict):
            state.final_report = dict(saved["final_report"])
        if isinstance(saved.get("agent_trace"), list):
            state.agent_trace = [
                dict(ev) if isinstance(ev, dict) else ev for ev in saved["agent_trace"]
            ]

        if restored_approved:
            state.approval_granted = True
            state.status = (
                CaseStatus.CLOSED if has_confirmed_hold else CaseStatus.AWAITING_BANK
            )
        else:
            state.approval_granted = bool(saved.get("approval_granted", False))
            if state.status == CaseStatus.INTAKE:
                state.status = CaseStatus.AWAITING_APPROVAL

        raw_pre = saved.get("pre_gate_results")
        if isinstance(raw_pre, dict) and raw_pre:
            pre_gate_results = {
                str(name): RestoredAgentResult(
                    agent_name=str(item.get("agent_name", name)),
                    summary=str(item.get("summary", "")),
                    output_data=dict(item.get("output_data") or {}),
                    status=str(item.get("status", "COMPLETED")),
                    success=bool(item.get("success", True)),
                )
                for name, item in raw_pre.items()
                if isinstance(item, dict)
            }
        else:
            pre_gate_results = sup._build_fallback_pre_gate_results(pipeline_result)

        return sup, pre_gate_results

    def step(self) -> Any:
        """Run the next agent corresponding to the current case status."""
        status = self.state.status

        if status == CaseStatus.INTAKE:
            return self.triage_agent.execute(self.state)
        elif status == CaseStatus.TRIAGED:
            return self.tracer_agent.execute(self.state)
        elif status == CaseStatus.TRACED:
            return self.analyst_agent.execute(self.state)
        elif status == CaseStatus.SCORED:
            return self.entity_resolver_agent.execute(self.state)
        elif status == CaseStatus.ENTITIES_RESOLVED:
            return self.recovery_agent.execute(self.state)
        elif status == CaseStatus.AWAITING_APPROVAL:
            return None
        elif status == CaseStatus.APPROVED:
            return self.legal_agent.execute(self.state)
        elif status == CaseStatus.LEGAL_DRAFTED:
            return self.report_agent.execute(self.state)
        elif status == CaseStatus.CLOSED:
            return None

    def run_until_gate(self) -> List[Any]:
        """Execute agents 1 to 5 up to the human approval gate."""
        results = []
        while (
            self.state.status != CaseStatus.AWAITING_APPROVAL
            and self.state.status != CaseStatus.CLOSED
        ):
            res = self.step()
            if res is not None:
                results.append(res)
            else:
                break
        return results

    def recompute_until_gate(
        self,
        *,
        actor: str = "system",
        reason: str = "explicit_recompute",
        revision: int = 1,
    ) -> List[Any]:
        """Explicitly re-run pre-gate analysis and log a versioned audit record."""
        ts = datetime.now(timezone.utc).isoformat()
        prior_trace = list(self.state.agent_trace or [])
        fresh_state = InvestigationState(
            case_id=self.state.case_id,
            accounts=list(self.state.accounts),
            transactions=list(self.state.transactions),
            account_types=dict(self.state.account_types),
        )
        fresh_state.agent_trace = prior_trace
        self.state = fresh_state

        audit_log.log_action(
            action="case_analysis_recomputed",
            actor=actor,
            case_id=self.state.case_id,
            model_version="v1.0.0",
            details={"reason": reason, "revision": int(revision)},
            timestamp=ts,
        )
        self.state.agent_trace.append(
            {
                "agent": "Supervisor",
                "role": "Multi-Agent Orchestrator",
                "action": "case_analysis_recomputed",
                "status": "RECOMPUTED",
                "timestamp": ts,
                "details": {
                    "reason": reason,
                    "revision": int(revision),
                    "actor": actor,
                },
            }
        )
        return self.run_until_gate()

    def approve(
        self,
        approver: str,
        approved_account_ids: Optional[List[str]] = None,
    ) -> None:
        """Record human approval, releasing the gate for legal and reporting agents."""
        if self.state.status != CaseStatus.AWAITING_APPROVAL:
            raise ValueError(f"Cannot approve case in status {self.state.status}")

        if approved_account_ids is None:
            approved_account_ids = [
                e.account_id for e in self.state.freeze_recommendations
            ]

        ts = datetime.now(timezone.utc).isoformat()
        self.state.approval_granted = True
        self.state.approved_by = approver
        self.state.approval_timestamp = ts
        self.state.approved_accounts = approved_account_ids
        self.state.status = CaseStatus.APPROVED

        audit_log.log_action(
            action="human_freeze_approval",
            actor=approver,
            case_id=self.state.case_id,
            model_version="v1.0.0",
            details={
                "approved_accounts": approved_account_ids,
                "approved_at": ts,
            },
            timestamp=ts,
        )

        self.state.agent_trace.append(
            {
                "agent": "HumanInvestigator",
                "role": "Authorized Enforcement Officer",
                "action": "approve_freeze",
                "status": CaseStatus.APPROVED.value,
                "timestamp": ts,
                "details": {
                    "approved_accounts": approved_account_ids,
                    "approver": approver,
                },
            }
        )

    def resume(self) -> List[Any]:
        """Resume execution past the approval gate through LegalAgent and ReportAgent."""
        if not self.state.approval_granted:
            raise PermissionError("Cannot resume: Human approval has not been granted")

        results = []
        while self.state.status != CaseStatus.CLOSED:
            res = self.step()
            if res is not None:
                results.append(res)
            else:
                break
        return results

    def run_full(
        self,
        auto_approve: bool = False,
        approver: str = "Inspector_Sharma",
    ) -> List[Any]:
        """Run workflow end-to-end. Halts at approval gate unless auto_approve=True."""
        results = self.run_until_gate()
        if auto_approve and self.state.status == CaseStatus.AWAITING_APPROVAL:
            self.approve(approver)
            resumed = self.resume()
            results.extend(resumed)
        return results

    def verify_audit_chain(self) -> Optional[int]:
        """Verify cryptographic integrity of all logged steps in this investigation."""
        return audit_log.verify_integrity()
