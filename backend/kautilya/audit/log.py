"""Append-only audit log secured by a cryptographic SHA-256 hash chain.

Records every user decision (approve, reject, query), actor ID, model version,
and timestamp in a tamper-evident chain.
"""

from __future__ import annotations

import json
import threading
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from kautilya.db.sqlite_store import SQLiteAuditPersistence, get_state_db_path
from kautilya.evidence.hash_chain import EvidenceBlock, EvidenceHashChain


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
    """Append-only audit logger backed by an EvidenceHashChain and optional SQLite sync."""

    def __init__(self, persist: bool = False) -> None:
        self._lock = threading.RLock()
        self._persist = persist
        self._storage = SQLiteAuditPersistence() if persist else None
        self._loaded_db: Optional[Path] = None
        self._chain = EvidenceHashChain()
        self._records: List[AuditRecord] = []

    def _ensure_synced(self) -> None:
        with self._lock:
            if not self._persist or self._storage is None:
                return
            active_db = get_state_db_path()
            if self._loaded_db == active_db:
                if self._storage.row_count() <= len(self._records):
                    return
            db_path, rows = self._storage.load_all()
            self._records = []
            self._chain = EvidenceHashChain()
            for row in rows:
                rec = AuditRecord(
                    log_id=int(row["log_id"]),
                    action=str(row["action"]),
                    actor=str(row["actor"]),
                    case_id=row["case_id"],
                    account_id=row["account_id"],
                    model_version=str(row["model_version"]),
                    timestamp=str(row["timestamp"]),
                    details=json.loads(row["details_json"] or "{}"),
                )
                self._records.append(rec)
                self._chain.blocks.append(
                    EvidenceBlock(
                        index=int(row["block_index"]),
                        prev_hash=str(row["prev_hash"]),
                        data_digest=str(row["data_digest"]),
                        timestamp=str(row["timestamp"]),
                        block_hash=str(row["block_hash"]),
                        payload=asdict(rec),
                    )
                )
            self._loaded_db = db_path

    @property
    def records(self) -> List[AuditRecord]:
        self._ensure_synced()
        return self._records

    @records.setter
    def records(self, value: List[AuditRecord]) -> None:
        self._records = value

    @property
    def chain(self) -> EvidenceHashChain:
        self._ensure_synced()
        return self._chain

    @chain.setter
    def chain(self, value: EvidenceHashChain) -> None:
        self._chain = value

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
        """Append a new action to the audit log, cryptographic chain, and SQLite."""
        with self._lock:
            self._ensure_synced()
            log_id = len(self._records) + 1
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
            self._records.append(record)
            block = self._chain.append(asdict(record), timestamp=ts)
            if self._persist and self._storage is not None:
                self._storage.append_record_and_block(record, block)
            return record

    def get_records(
        self,
        case_id: Optional[str] = None,
        action: Optional[str] = None,
        actor: Optional[str] = None,
    ) -> List[AuditRecord]:
        """Query audit records with optional filters."""
        with self._lock:
            self._ensure_synced()
            res = list(self._records)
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
        with self._lock:
            self._ensure_synced()
            return self._chain.verify()

    def clear(self) -> None:
        """Reset log (primarily for testing isolation)."""
        with self._lock:
            self._records.clear()
            self._chain = EvidenceHashChain()
            if self._persist and self._storage is not None:
                self._loaded_db = self._storage.clear_all()


# Global SQLite-backed audit log singleton
audit_log = AuditLog(persist=True)
