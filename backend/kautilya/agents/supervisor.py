"""Supervisor controller orchestrating the 7 logged investigation agents."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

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
from kautilya.ingestion.validator import Account, Transaction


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
            # Stopped at human approval gate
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
        while self.state.status != CaseStatus.AWAITING_APPROVAL and self.state.status != CaseStatus.CLOSED:
            res = self.step()
            if res is not None:
                results.append(res)
            else:
                break
        return results

    def approve(
        self,
        approver: str,
        approved_account_ids: Optional[List[str]] = None,
    ) -> None:
        """Record human approval, releasing the gate for legal and reporting agents."""
        if self.state.status != CaseStatus.AWAITING_APPROVAL:
            raise ValueError(f"Cannot approve case in status {self.state.status}")

        if approved_account_ids is None:
            # Default approve all recommended positive held balance accounts
            approved_account_ids = [e.account_id for e in self.state.freeze_recommendations]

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

        self.state.agent_trace.append({
            "agent": "HumanInvestigator",
            "role": "Authorized Enforcement Officer",
            "action": "approve_freeze",
            "status": CaseStatus.APPROVED.value,
            "timestamp": ts,
            "details": {"approved_accounts": approved_account_ids, "approver": approver},
        })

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
