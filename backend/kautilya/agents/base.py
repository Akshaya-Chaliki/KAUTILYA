"""Base agent definitions and shared state for the multi-agent investigation pipeline."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional, Set

from kautilya.audit.log import AuditRecord, audit_log
from kautilya.ingestion.validator import Account, Transaction


class CaseStatus(str, Enum):
    INTAKE = "INTAKE"
    TRIAGED = "TRIAGED"
    TRACED = "TRACED"
    SCORED = "SCORED"
    ENTITIES_RESOLVED = "ENTITIES_RESOLVED"
    AWAITING_APPROVAL = "AWAITING_APPROVAL"
    APPROVED = "APPROVED"
    LEGAL_DRAFTED = "LEGAL_DRAFTED"
    AWAITING_BANK = "AWAITING_BANK"
    CLOSED = "CLOSED"


@dataclass
class AgentResult:
    """Outcome of a single agent's execution step."""

    agent_name: str
    status: str  # SUCCESS | AWAITING_HUMAN | ERROR
    summary: str
    output_data: Dict[str, Any] = field(default_factory=dict)
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class InvestigationState:
    """State blackboard shared across all investigation agents."""

    case_id: str
    status: CaseStatus = CaseStatus.INTAKE
    accounts: List[Account] = field(default_factory=list)
    transactions: List[Transaction] = field(default_factory=list)
    account_types: Dict[str, str] = field(default_factory=dict)
    victims: Set[str] = field(default_factory=set)
    offramps: Set[str] = field(default_factory=set)

    precomputed: Dict[str, Any] = field(default_factory=dict, repr=False)

    # Agent outputs
    validation_result: Optional[Any] = None
    graph_data: Dict[str, Any] = field(default_factory=dict)
    features: Dict[str, Any] = field(default_factory=dict)
    scores: Dict[str, float] = field(default_factory=dict)
    rule_flags: Dict[str, Any] = field(default_factory=dict)
    crypto_matches: Dict[str, Any] = field(default_factory=dict)
    entity_clusters: List[Set[str]] = field(default_factory=list)
    cross_case_links: List[Dict[str, Any]] = field(default_factory=list)
    shell_company_flags: Dict[str, List[str]] = field(default_factory=dict)
    freeze_recommendations: List[Any] = field(default_factory=list)

    # Human Approval Gate
    approval_granted: bool = False
    approved_by: Optional[str] = None
    approval_timestamp: Optional[str] = None
    approved_accounts: List[str] = field(default_factory=list)

    # Legal & Reporting
    legal_packet: Dict[str, Any] = field(default_factory=dict)
    final_report: Dict[str, Any] = field(default_factory=dict)

    # Audit Trace
    agent_trace: List[Dict[str, Any]] = field(default_factory=list)


class BaseAgent:
    """Abstract base class for all logged agents."""

    name: str = "BaseAgent"
    role: str = "Abstract agent"

    def execute(self, state: InvestigationState) -> AgentResult:
        """Perform agent task and return result."""
        raise NotImplementedError

    def log_step(
        self,
        state: InvestigationState,
        action: str,
        details: Dict[str, Any],
    ) -> AuditRecord:
        """Write an action to the cryptographic audit log and state trace."""
        record = audit_log.log_action(
            action=action,
            actor=self.name,
            case_id=state.case_id,
            model_version="v1.0.0",
            details=details,
        )
        trace_entry = {
            "agent": self.name,
            "role": self.role,
            "action": action,
            "status": state.status.value,
            "timestamp": record.timestamp,
            "details": details,
        }
        state.agent_trace.append(trace_entry)
        return record
