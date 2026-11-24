"""Append-only audit log secured by a cryptographic SHA-256 hash chain.

Records every user decision (approve, reject, query), actor ID, model version,
and timestamp in a tamper-evident chain.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from kautilya.evidence.hash_chain import EvidenceHashChain


@dataclass
class AuditRecord:
    """Audit log entry capturing user or system actions."""

    log_id: int
    action: str  # approve | reject | query | retrain | export
    actor: str
    case_id: Optional[str]
    account_id: Optional[str]
    model_version: str
    timestamp: str  # ISO-8601
    details: Dict[str, Any]


class AuditLog:
    """Append-only audit logger backed by an EvidenceHashChain."""

    def __init__(self) -> None:
        self.chain = EvidenceHashChain()
        self.records: List[AuditRecord] = []

    def log_action(
        self,
        action: str,
        actor: str,
        case_id: Optional[str] = None,
        account_id: Optional[str] = None,
        model_version: str = "v1.0.0",
        details: Optional[Dict[str, Any]] = None,
        timestamp: Optional[str] = None,
    ) -> AuditRecord:
        """Append a new action to the audit log and cryptographic chain."""
        log_id = len(self.records) + 1
        ts = timestamp or datetime.now(timezone.utc).isoformat()
        record = AuditRecord(
            log_id=log_id,
            action=action,
            actor=actor,
            case_id=case_id,
            account_id=account_id,
            model_version=model_version,
            timestamp=ts,
            details=details or {},
        )
        self.records.append(record)
        self.chain.append(asdict(record), timestamp=ts)
        return record

    def get_records(
        self,
        case_id: Optional[str] = None,
        action: Optional[str] = None,
        actor: Optional[str] = None,
    ) -> List[AuditRecord]:
        """Query audit records with optional filters."""
        res = self.records
        if case_id is not None:
            res = [r for r in res if r.case_id == case_id]
        if action is not None:
            res = [r for r in res if r.action == action]
        if actor is not None:
            res = [r for r in res if r.actor == actor]
        return res

    def verify_integrity(self) -> Optional[int]:
        """Verify the cryptographic hash chain of the audit log.

        Returns:
            None if valid; block index of any tampered entry.
        """
        return self.chain.verify()

    def clear(self) -> None:
        """Reset log (primarily for testing isolation)."""
        self.records.clear()
        self.chain = EvidenceHashChain()


# Global audit log singleton
audit_log = AuditLog()
