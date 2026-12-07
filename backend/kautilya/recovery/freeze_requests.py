"""Maker-Checker Freeze Request state machine, immutable case snapshot builder,
and SQLite persistence store.

Statutory hold / notice windows (e.g., 90-day hold, 15-day prior notice) are
marked VERIFY WITH A LEGAL SOURCE and are distinct from the configurable
operational review-time SLA alert (`KAUTILYA_REVIEW_ALERT_MINUTES`).
"""

from __future__ import annotations

import enum
import hashlib
import json
import os
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from kautilya.api.roles import Role, mask_account
from kautilya.audit.log import audit_log
from kautilya.auth.config import get_auth_dir
from kautilya.evidence.merkle import build_merkle_tree, verify_bundle
from kautilya.recovery.deadlines import HOLD_DAYS, SHO_NOTICE_LEAD_DAYS, evaluate_hold_deadline
from kautilya.recovery.freeze_list import what_if
from kautilya.reports.formatting import resolve_entity


class FreezeRequestStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    SUBMITTED = "SUBMITTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    RETURNED_FOR_CHANGES = "RETURNED_FOR_CHANGES"
    LETTERS_SIGNED = "LETTERS_SIGNED"
    DISPATCHED = "DISPATCHED"
    HOLD_ACTIVE = "HOLD_ACTIVE"
    EXTENDED = "EXTENDED"
    EXPIRED = "EXPIRED"


ALLOWED_TRANSITIONS: Dict[FreezeRequestStatus, Set[FreezeRequestStatus]] = {
    FreezeRequestStatus.DRAFT: {FreezeRequestStatus.SUBMITTED},
    FreezeRequestStatus.SUBMITTED: {FreezeRequestStatus.UNDER_REVIEW},
    FreezeRequestStatus.UNDER_REVIEW: {
        FreezeRequestStatus.APPROVED,
        FreezeRequestStatus.REJECTED,
        FreezeRequestStatus.RETURNED_FOR_CHANGES,
    },
    FreezeRequestStatus.RETURNED_FOR_CHANGES: {FreezeRequestStatus.DRAFT},
    FreezeRequestStatus.APPROVED: {FreezeRequestStatus.LETTERS_SIGNED},
    FreezeRequestStatus.LETTERS_SIGNED: {FreezeRequestStatus.DISPATCHED},
    FreezeRequestStatus.DISPATCHED: {FreezeRequestStatus.HOLD_ACTIVE},
    FreezeRequestStatus.HOLD_ACTIVE: {
        FreezeRequestStatus.EXTENDED,
        FreezeRequestStatus.EXPIRED,
    },
    FreezeRequestStatus.EXTENDED: {FreezeRequestStatus.EXPIRED},
    FreezeRequestStatus.REJECTED: set(),
    FreezeRequestStatus.EXPIRED: set(),
}

REVIEW_QUEUE_STATUSES = {
    FreezeRequestStatus.SUBMITTED.value,
    FreezeRequestStatus.UNDER_REVIEW.value,
}

STATUTORY_HOLD_VERIFY_NOTE = (
    f"Hold clock ({HOLD_DAYS}-day window, {SHO_NOTICE_LEAD_DAYS}-day prior SHO notice "
    "under BNSS 2023 §106 / cyber-fraud SOPs) — VERIFY WITH A LEGAL SOURCE."
)


class IllegalTransitionError(ValueError):
    """Raised when a requested status transition violates the state machine."""


class StaleSnapshotError(ValueError):
    """Raised when the underlying case changed after the freeze request snapshot was sealed."""


def get_freeze_requests_db_path() -> Path:
    env_db = os.environ.get("KAUTILYA_FREEZE_DB", "").strip()
    if env_db:
        return Path(env_db)
    return get_auth_dir() / "kautilya_freeze_requests.sqlite3"


def get_review_alert_minutes() -> int:
    raw = os.environ.get("KAUTILYA_REVIEW_ALERT_MINUTES", "30").strip()
    try:
        val = int(raw)
        return max(1, val)
    except ValueError:
        return 30


def validate_transition(
    old_status: FreezeRequestStatus,
    new_status: FreezeRequestStatus,
) -> None:
    allowed = ALLOWED_TRANSITIONS.get(old_status, set())
    if new_status not in allowed:
        allowed_str = ", ".join(sorted(s.value for s in allowed)) or "none (terminal state)"
        raise IllegalTransitionError(
            f"Illegal state transition from {old_status.value} to {new_status.value}. "
            f"Allowed next states: {allowed_str}."
        )


def compute_canonical_sha256(payload: Any) -> str:
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode(
        "utf-8"
    )
    return hashlib.sha256(encoded).hexdigest()


def compute_case_state_fingerprint(case_id: str, case: Dict[str, Any]) -> str:
    """Deterministic hash of mutable/analytical case state so post-submission edits are caught."""
    res = case["result"]
    txns = sorted(
        [
            {
                "txn_id": t.txn_id,
                "from": t.from_account,
                "to": t.to_account,
                "amount": int(t.amount),
                "timestamp": t.timestamp,
                "channel": t.channel,
            }
            for t in case["transactions"]
        ],
        key=lambda x: (x["timestamp"], x["txn_id"]),
    )
    accts = sorted(
        [{"account_id": k, "type": v} for k, v in case["account_types"].items()],
        key=lambda x: x["account_id"],
    )
    balances = {
        k: int(v) for k, v in sorted(res["recovery"].balances.items(), key=lambda x: x[0])
    }
    scores = {
        k: round(float(v), 4) for k, v in sorted(res["scores"].items(), key=lambda x: x[0])
    }
    citations = [
        {
            "chunk_id": c.get("chunk_id"),
            "account_id": c.get("account_id"),
            "sha256": c.get("sha256"),
        }
        for c in case.get("dossier_citations", [])
    ]
    custom_revision = case.get("state_revision", 0)
    return compute_canonical_sha256(
        {
            "case_id": case_id,
            "accounts": accts,
            "transactions": txns,
            "balances": balances,
            "scores": scores,
            "dossier_citations": citations,
            "state_revision": custom_revision,
        }
    )


def build_target_accounts_for_case(
    case: Dict[str, Any],
    requested_account_ids: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    res = case["result"]
    fl = res["freeze_list"]
    by_id = {item.account_id: item for item in fl}

    if requested_account_ids:
        selected_ids = []
        for aid in requested_account_ids:
            clean = aid.strip()
            if clean and clean not in selected_ids:
                if clean not in by_id:
                    raise ValueError(
                        f"Account '{clean}' is not an eligible positive-balance freeze candidate in this case."
                    )
                selected_ids.append(clean)
    else:
        selected_ids = [item.account_id for item in fl]

    if not selected_ids:
        raise ValueError("At least one positive-balance target account is required.")

    targets: List[Dict[str, Any]] = []
    for aid in selected_ids:
        item = by_id[aid]
        ent = resolve_entity(aid, is_viewer=False)
        targets.append(
            {
                "account_id": aid,
                "display_name": ent["display_name"],
                "bank_name": ent["bank_name"],
                "ifsc": ent.get("ifsc", ""),
                "held_amount": int(item.balance),
                "risk_score": round(float(item.risk), 2),
                "priority": round(float(item.priority), 2),
            }
        )
    return targets


def build_immutable_case_snapshot(
    case_id: str,
    case: Dict[str, Any],
    target_accounts: List[Dict[str, Any]],
    investigator_note: str,
) -> Tuple[Dict[str, Any], str]:
    """Build an immutable, deterministic forensic snapshot for supervisor review."""
    res = case["result"]
    validation = res["validation"]
    recovery = res["recovery"]
    shap_map = case.get("shap_map", {})
    target_ids = [t["account_id"] for t in target_accounts]

    # Evidence Merkle root & audit chain verification
    evidence_items: List[Dict[str, Any]] = [
        {
            "item_id": "conservation_summary",
            "conserved": bool(validation.conserved),
            "victim_outflow": int(validation.victim_outflow),
            "offramp_inflow": int(validation.offramp_inflow),
            "held_balances": int(validation.intermediary_balances),
        },
        {
            "item_id": "graph_topology",
            "num_nodes": int(res["graph"]["num_nodes"]),
            "num_edges": int(res["graph"]["num_edges"]),
            "top_collector": res["graph"]["top_collector"],
        },
        {
            "item_id": "recovery_plan",
            "total_recoverable": int(recovery.total_recoverable),
            "recovery_share": round(float(recovery.recovery_share), 4),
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
    merkle_tree = build_merkle_tree(case_id, evidence_items)
    merkle_valid = verify_bundle(merkle_tree, evidence_items) is None
    audit_tampered = audit_log.verify_integrity()
    blocks = audit_log.chain.blocks
    latest_audit_hash = blocks[-1].block_hash if blocks else ("0" * 64)

    # Account scores, rules, and SHAP reasons for targeted accounts
    account_reasons: List[Dict[str, Any]] = []
    for t in target_accounts:
        aid = t["account_id"]
        flags = res["rule_flags"].get(aid, [])
        shaps = shap_map.get(aid, [])
        account_reasons.append(
            {
                "account_id": aid,
                "display_name": t["display_name"],
                "bank_name": t["bank_name"],
                "role": case["account_types"].get(aid, "unknown"),
                "held_amount": int(t["held_amount"]),
                "risk_score": round(float(res["scores"].get(aid, 0.0)), 2),
                "rules": [{"name": f.name, "reason": f.reason} for f in flags],
                "shap_reasons": [
                    s.model_dump() if hasattr(s, "model_dump") else dict(s)
                    for s in shaps
                ],
            }
        )

    # What-if decay curve (0h, 1h, 2h, 4h, 6h, 12h, 24h) in integer rupees
    sim_input = {
        "transactions": case["transactions"],
        "victims": case["victims"],
        "offramps": case["offramps"],
    }
    immediate = int(what_if(sim_input, target_ids, minutes_delay=0.0))
    what_if_curve: List[Dict[str, Any]] = []
    for dh in (0, 1, 2, 4, 6, 12, 24):
        delayed = int(what_if(sim_input, target_ids, minutes_delay=float(dh * 60)))
        leak = max(0, immediate - delayed)
        what_if_curve.append(
            {
                "delay_hours": dh,
                "recoverable": delayed,
                "leakage": leak,
                "leakage_pct": round((leak / immediate) * 100.0, 1) if immediate > 0 else 0.0,
            }
        )

    # Legal references: saved dossier citations + baseline statutory notice (VERIFY marked)
    saved_citations = [
        {
            "chunk_id": c.get("chunk_id"),
            "act": c.get("act") or c.get("document"),
            "section_number": c.get("section_number"),
            "heading": c.get("heading") or c.get("section"),
            "source_file": c.get("source_file"),
            "sha256": c.get("sha256"),
        }
        for c in case.get("dossier_citations", [])
    ]
    legal_references = saved_citations or [
        {
            "chunk_id": "bnss_2023::s106_verify",
            "act": "Bharatiya Nagarik Suraksha Sanhita (BNSS), 2023",
            "section_number": "106 & 94",
            "heading": "Provisional debit-freeze & document production requisition (VERIFY WITH A LEGAL SOURCE)",
            "source_file": "bnss_2023.txt",
            "sha256": None,
        }
    ]

    # Bank grouping summary
    banks_map: Dict[str, Dict[str, Any]] = {}
    for t in target_accounts:
        b = banks_map.setdefault(
            t["bank_name"],
            {"bank_name": t["bank_name"], "account_ids": [], "total_held": 0},
        )
        b["account_ids"].append(t["account_id"])
        b["total_held"] = int(b["total_held"]) + int(t["held_amount"])

    # Compact graph summary + edges for review panel
    graph_edges = [
        {
            "txn_id": tx.txn_id,
            "from_account": tx.from_account,
            "to_account": tx.to_account,
            "amount": int(tx.amount),
            "timestamp": tx.timestamp,
            "channel": tx.channel,
        }
        for tx in sorted(case["transactions"], key=lambda z: (z.timestamp, z.txn_id))
    ]

    case_fingerprint = compute_case_state_fingerprint(case_id, case)

    snapshot: Dict[str, Any] = {
        "case_id": case_id,
        "case_fingerprint": case_fingerprint,
        "investigator_note": investigator_note,
        "conservation": {
            "conserved": bool(validation.conserved),
            "victim_outflow": int(validation.victim_outflow),
            "offramp_inflow": int(validation.offramp_inflow),
            "intermediary_balances": int(validation.intermediary_balances),
        },
        "graph_summary": {
            "num_nodes": int(res["graph"]["num_nodes"]),
            "num_edges": int(res["graph"]["num_edges"]),
            "top_collector": res["graph"]["top_collector"],
            "victim_offramp_paths": case.get("victim_offramp_paths", []),
            "edges": graph_edges,
        },
        "balances": {
            "total_recoverable": int(recovery.total_recoverable),
            "recovery_share": round(float(recovery.recovery_share), 4),
            "targeted_total": int(sum(int(t["held_amount"]) for t in target_accounts)),
            "by_account": {
                k: int(v) for k, v in sorted(recovery.balances.items(), key=lambda x: x[0])
            },
        },
        "bank_groups": sorted(
            banks_map.values(), key=lambda g: int(g["total_held"]), reverse=True
        ),
        "account_reasons": account_reasons,
        "what_if_curve": what_if_curve,
        "evidence": {
            "merkle_root": merkle_tree.root_hash,
            "merkle_valid": merkle_valid,
            "audit_chain_valid": audit_tampered is None,
            "latest_audit_hash": latest_audit_hash,
        },
        "legal_references": legal_references,
        "statutory_hold_note": STATUTORY_HOLD_VERIFY_NOTE,
    }
    snapshot_hash = compute_canonical_sha256(snapshot)
    return snapshot, snapshot_hash


@dataclass
class FreezeRequestRecord:
    id: str
    case_id: str
    created_by: str
    created_by_name: str
    created_by_role: str
    status: str
    target_accounts: List[Dict[str, Any]]
    total_held_amount: int
    investigator_note: str
    checklist: Dict[str, bool]
    snapshot: Optional[Dict[str, Any]]
    snapshot_hash: Optional[str]
    submitted_at: Optional[str]
    review_started_at: Optional[str]
    reviewed_by: Optional[str]
    reviewed_by_name: Optional[str]
    reviewed_at: Optional[str]
    review_reason: Optional[str]
    signed_letters: List[Dict[str, Any]]
    dispatched_by: Optional[str]
    dispatched_at: Optional[str]
    dispatch_channel: Optional[str]
    dispatch_reference: Optional[str]
    created_at: str
    updated_at: str
    events: List[Dict[str, Any]]


class FreezeRequestStore:
    """SQLite-backed store for FreezeRequest records, timeline events, and signed PDFs."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        self.db_path = Path(db_path) if db_path else get_freeze_requests_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS freeze_requests (
                    id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    created_by TEXT NOT NULL,
                    created_by_name TEXT NOT NULL,
                    created_by_role TEXT NOT NULL,
                    status TEXT NOT NULL,
                    target_accounts_json TEXT NOT NULL,
                    total_held_amount INTEGER NOT NULL,
                    investigator_note TEXT NOT NULL,
                    checklist_json TEXT NOT NULL,
                    snapshot_json TEXT,
                    snapshot_hash TEXT,
                    submitted_at TEXT,
                    review_started_at TEXT,
                    reviewed_by TEXT,
                    reviewed_by_name TEXT,
                    reviewed_at TEXT,
                    review_reason TEXT,
                    signed_letters_json TEXT NOT NULL DEFAULT '[]',
                    dispatched_by TEXT,
                    dispatched_at TEXT,
                    dispatch_channel TEXT,
                    dispatch_reference TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_frq_case_id ON freeze_requests(case_id);
                CREATE INDEX IF NOT EXISTS idx_frq_created_by ON freeze_requests(created_by);

                CREATE TABLE IF NOT EXISTS freeze_request_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    request_id TEXT NOT NULL REFERENCES freeze_requests(id) ON DELETE CASCADE,
                    old_status TEXT,
                    new_status TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    actor_name TEXT NOT NULL,
                    role TEXT NOT NULL,
                    reason TEXT,
                    audit_block_hash TEXT NOT NULL,
                    timestamp TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_frq_events_req ON freeze_request_events(request_id);

                CREATE TABLE IF NOT EXISTS freeze_request_letters (
                    request_id TEXT NOT NULL REFERENCES freeze_requests(id) ON DELETE CASCADE,
                    report_number TEXT NOT NULL,
                    bank_name TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    pdf_sha256 TEXT NOT NULL,
                    cert_fingerprint TEXT,
                    signed_by TEXT NOT NULL,
                    signed_at_ist TEXT NOT NULL,
                    pdf_bytes BLOB NOT NULL,
                    PRIMARY KEY (request_id, report_number)
                );
                """
            )

    def _log_audit_and_event(
        self,
        conn: sqlite3.Connection,
        *,
        request_id: str,
        case_id: str,
        old_status: Optional[str],
        new_status: str,
        actor: str,
        actor_name: str,
        role: str,
        reason: Optional[str],
        snapshot_hash: Optional[str],
        ts: str,
    ) -> str:
        audit_log.log_action(
            action="freeze_request_state_change",
            actor=actor,
            case_id=case_id,
            account_id=None,
            model_version="v1.0.0",
            details={
                "actor_display_name": actor_name,
                "role": role,
                "request_id": request_id,
                "old_status": old_status,
                "new_status": new_status,
                "reason": reason or "",
                "snapshot_hash": snapshot_hash,
            },
            timestamp=ts,
        )
        blocks = audit_log.chain.blocks
        block_hash = blocks[-1].block_hash if blocks else ("0" * 64)
        conn.execute(
            """
            INSERT INTO freeze_request_events (
                request_id, old_status, new_status, actor, actor_name, role,
                reason, audit_block_hash, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                request_id,
                old_status,
                new_status,
                actor,
                actor_name,
                role,
                reason,
                block_hash,
                ts,
            ),
        )
        return block_hash

    def _row_to_record(
        self, conn: sqlite3.Connection, row: sqlite3.Row
    ) -> FreezeRequestRecord:
        ev_rows = conn.execute(
            "SELECT * FROM freeze_request_events WHERE request_id = ? ORDER BY id ASC",
            (row["id"],),
        ).fetchall()
        events = [
            {
                "id": int(er["id"]),
                "old_status": er["old_status"],
                "new_status": er["new_status"],
                "actor": er["actor"],
                "actor_name": er["actor_name"],
                "role": er["role"],
                "reason": er["reason"],
                "audit_block_hash": er["audit_block_hash"],
                "timestamp": er["timestamp"],
            }
            for er in ev_rows
        ]
        return FreezeRequestRecord(
            id=row["id"],
            case_id=row["case_id"],
            created_by=row["created_by"],
            created_by_name=row["created_by_name"],
            created_by_role=row["created_by_role"],
            status=row["status"],
            target_accounts=json.loads(row["target_accounts_json"]),
            total_held_amount=int(row["total_held_amount"]),
            investigator_note=row["investigator_note"],
            checklist=json.loads(row["checklist_json"]),
            snapshot=json.loads(row["snapshot_json"]) if row["snapshot_json"] else None,
            snapshot_hash=row["snapshot_hash"],
            submitted_at=row["submitted_at"],
            review_started_at=row["review_started_at"],
            reviewed_by=row["reviewed_by"],
            reviewed_by_name=row["reviewed_by_name"],
            reviewed_at=row["reviewed_at"],
            review_reason=row["review_reason"],
            signed_letters=json.loads(row["signed_letters_json"] or "[]"),
            dispatched_by=row["dispatched_by"],
            dispatched_at=row["dispatched_at"],
            dispatch_channel=row["dispatch_channel"],
            dispatch_reference=row["dispatch_reference"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            events=events,
        )

    def create_draft(
        self,
        *,
        case_id: str,
        actor: str,
        actor_name: str,
        role: str,
        target_accounts: List[Dict[str, Any]],
        investigator_note: str,
        checklist: Dict[str, bool],
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        req_id = f"FRQ-{uuid.uuid4().hex[:8].upper()}"
        total_held = int(sum(int(t["held_amount"]) for t in target_accounts))
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO freeze_requests (
                    id, case_id, created_by, created_by_name, created_by_role,
                    status, target_accounts_json, total_held_amount,
                    investigator_note, checklist_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    req_id,
                    case_id,
                    actor,
                    actor_name,
                    role,
                    FreezeRequestStatus.DRAFT.value,
                    json.dumps(target_accounts),
                    total_held,
                    investigator_note.strip(),
                    json.dumps(checklist),
                    ts,
                    ts,
                ),
            )
            self._log_audit_and_event(
                conn,
                request_id=req_id,
                case_id=case_id,
                old_status=None,
                new_status=FreezeRequestStatus.DRAFT.value,
                actor=actor,
                actor_name=actor_name,
                role=role,
                reason="Draft freeze request created",
                snapshot_hash=None,
                ts=ts,
            )
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (req_id,)
            ).fetchone()
            assert row is not None
            return self._row_to_record(conn, row)

    def get(self, request_id: str) -> Optional[FreezeRequestRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            return self._row_to_record(conn, row) if row else None

    def list_requests(
        self,
        *,
        viewer_role: Role,
        username: str,
        case_id: Optional[str] = None,
    ) -> List[FreezeRequestRecord]:
        with self._connect() as conn:
            clauses: List[str] = []
            params: List[Any] = []
            if case_id:
                clauses.append("case_id = ?")
                params.append(case_id)
            if viewer_role == Role.INVESTIGATOR:
                clauses.append("created_by = ?")
                params.append(username)
            elif viewer_role == Role.SUPERVISOR:
                # Supervisors see the full review/actioned queue plus their own drafts
                clauses.append("(status != 'DRAFT' OR created_by = ?)")
                params.append(username)
            else:
                # Viewers see non-draft requests (masked at serialization)
                clauses.append("status != 'DRAFT'")

            where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
            rows = conn.execute(
                f"SELECT * FROM freeze_requests {where_sql} ORDER BY updated_at DESC, id DESC",
                tuple(params),
            ).fetchall()
            return [self._row_to_record(conn, r) for r in rows]

    def update_draft(
        self,
        request_id: str,
        *,
        actor: str,
        actor_name: str,
        role: str,
        target_accounts: List[Dict[str, Any]],
        investigator_note: str,
        checklist: Dict[str, bool],
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        total_held = int(sum(int(t["held_amount"]) for t in target_accounts))
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = FreezeRequestStatus(row["status"])
            if current == FreezeRequestStatus.RETURNED_FOR_CHANGES:
                validate_transition(current, FreezeRequestStatus.DRAFT)
                self._log_audit_and_event(
                    conn,
                    request_id=request_id,
                    case_id=row["case_id"],
                    old_status=current.value,
                    new_status=FreezeRequestStatus.DRAFT.value,
                    actor=actor,
                    actor_name=actor_name,
                    role=role,
                    reason="Investigator reopened returned request as draft",
                    snapshot_hash=None,
                    ts=ts,
                )
            elif current != FreezeRequestStatus.DRAFT:
                raise IllegalTransitionError(
                    f"Freeze request in status {current.value} cannot be edited; only DRAFT or RETURNED_FOR_CHANGES requests can be modified."
                )

            conn.execute(
                """
                UPDATE freeze_requests
                SET status = ?, target_accounts_json = ?, total_held_amount = ?,
                    investigator_note = ?, checklist_json = ?,
                    snapshot_json = NULL, snapshot_hash = NULL, updated_at = ?
                WHERE id = ?
                """,
                (
                    FreezeRequestStatus.DRAFT.value,
                    json.dumps(target_accounts),
                    total_held,
                    investigator_note.strip(),
                    json.dumps(checklist),
                    ts,
                    request_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def submit(
        self,
        request_id: str,
        *,
        actor: str,
        actor_name: str,
        role: str,
        snapshot: Dict[str, Any],
        snapshot_hash: str,
        checklist: Dict[str, bool],
        investigator_note: Optional[str] = None,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = FreezeRequestStatus(row["status"])
            validate_transition(current, FreezeRequestStatus.SUBMITTED)
            note_val = (
                investigator_note.strip()
                if investigator_note is not None
                else row["investigator_note"]
            )
            conn.execute(
                """
                UPDATE freeze_requests
                SET status = ?, investigator_note = ?, checklist_json = ?,
                    snapshot_json = ?, snapshot_hash = ?, submitted_at = ?,
                    review_started_at = NULL, reviewed_by = NULL,
                    reviewed_by_name = NULL, reviewed_at = NULL,
                    review_reason = NULL, updated_at = ?
                WHERE id = ?
                """,
                (
                    FreezeRequestStatus.SUBMITTED.value,
                    note_val,
                    json.dumps(checklist),
                    json.dumps(snapshot, default=str),
                    snapshot_hash,
                    ts,
                    ts,
                    request_id,
                ),
            )
            self._log_audit_and_event(
                conn,
                request_id=request_id,
                case_id=row["case_id"],
                old_status=current.value,
                new_status=FreezeRequestStatus.SUBMITTED.value,
                actor=actor,
                actor_name=actor_name,
                role=role,
                reason=note_val or "Submitted for supervisor review",
                snapshot_hash=snapshot_hash,
                ts=ts,
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def transition(
        self,
        request_id: str,
        *,
        new_status: FreezeRequestStatus,
        actor: str,
        actor_name: str,
        role: str,
        reason: Optional[str] = None,
        signed_letters: Optional[List[Dict[str, Any]]] = None,
        letter_blobs: Optional[List[Dict[str, Any]]] = None,
        dispatch_channel: Optional[str] = None,
        dispatch_reference: Optional[str] = None,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = FreezeRequestStatus(row["status"])
            validate_transition(current, new_status)

            fields: Dict[str, Any] = {
                "status": new_status.value,
                "updated_at": ts,
            }
            if new_status == FreezeRequestStatus.UNDER_REVIEW:
                fields["review_started_at"] = ts
                fields["reviewed_by"] = actor
                fields["reviewed_by_name"] = actor_name
            elif new_status in (
                FreezeRequestStatus.APPROVED,
                FreezeRequestStatus.REJECTED,
                FreezeRequestStatus.RETURNED_FOR_CHANGES,
            ):
                fields["reviewed_by"] = actor
                fields["reviewed_by_name"] = actor_name
                fields["reviewed_at"] = ts
                fields["review_reason"] = (reason or "").strip()
            elif new_status == FreezeRequestStatus.LETTERS_SIGNED and signed_letters is not None:
                fields["signed_letters_json"] = json.dumps(signed_letters)
            elif new_status == FreezeRequestStatus.DISPATCHED:
                fields["dispatched_by"] = actor
                fields["dispatched_at"] = ts
                if dispatch_channel is not None:
                    fields["dispatch_channel"] = dispatch_channel
                if dispatch_reference is not None:
                    fields["dispatch_reference"] = dispatch_reference

            set_clause = ", ".join(f"{k} = ?" for k in fields.keys())
            conn.execute(
                f"UPDATE freeze_requests SET {set_clause} WHERE id = ?",
                (*fields.values(), request_id),
            )

            if letter_blobs:
                for lb in letter_blobs:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO freeze_request_letters (
                            request_id, report_number, bank_name, filename,
                            pdf_sha256, cert_fingerprint, signed_by, signed_at_ist, pdf_bytes
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            request_id,
                            lb["report_number"],
                            lb["bank_name"],
                            lb["filename"],
                            lb["pdf_sha256"],
                            lb.get("cert_fingerprint"),
                            lb["signed_by"],
                            lb["signed_at_ist"],
                            lb["pdf_bytes"],
                        ),
                    )

            self._log_audit_and_event(
                conn,
                request_id=request_id,
                case_id=row["case_id"],
                old_status=current.value,
                new_status=new_status.value,
                actor=actor,
                actor_name=actor_name,
                role=role,
                reason=reason,
                snapshot_hash=row["snapshot_hash"],
                ts=ts,
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def get_signed_letter_blob(
        self, request_id: str, report_number: str
    ) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT * FROM freeze_request_letters
                WHERE request_id = ? AND report_number = ?
                """,
                (request_id, report_number),
            ).fetchone()
            if row is None:
                return None
            return dict(row)


def serialize_freeze_request(
    rec: FreezeRequestRecord,
    *,
    is_viewer: bool = False,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Serialize FreezeRequestRecord with pending review age & Viewer PII masking."""
    now_dt = now_utc or datetime.now(timezone.utc)
    alert_threshold = get_review_alert_minutes()

    pending_age_minutes: Optional[float] = None
    if rec.submitted_at and rec.status in REVIEW_QUEUE_STATUSES:
        try:
            sub_dt = datetime.fromisoformat(rec.submitted_at)
            if sub_dt.tzinfo is None:
                sub_dt = sub_dt.replace(tzinfo=timezone.utc)
            pending_age_minutes = round(
                max(0.0, (now_dt - sub_dt).total_seconds() / 60.0), 1
            )
        except ValueError:
            pending_age_minutes = 0.0

    review_alert_exceeded = (
        pending_age_minutes is not None and pending_age_minutes >= alert_threshold
    )

    targets_out: List[Dict[str, Any]] = []
    for t in rec.target_accounts:
        aid = str(t["account_id"])
        if is_viewer:
            ent = resolve_entity(aid, is_viewer=True)
            targets_out.append(
                {
                    **t,
                    "account_id": mask_account(aid),
                    "display_name": ent["display_name"],
                    "ifsc": ent.get("ifsc", ""),
                }
            )
        else:
            targets_out.append(dict(t))

    letters_out: List[Dict[str, Any]] = []
    for lt in rec.signed_letters:
        if is_viewer:
            letters_out.append(
                {
                    **lt,
                    "account_ids": [mask_account(str(a)) for a in lt.get("account_ids", [])],
                }
            )
        else:
            letters_out.append(dict(lt))

    snap_out = None
    if rec.snapshot is not None:
        if is_viewer:
            snap = json.loads(json.dumps(rec.snapshot))
            if snap.get("graph_summary"):
                gs = snap["graph_summary"]
                if gs.get("top_collector"):
                    gs["top_collector"] = mask_account(str(gs["top_collector"]))
                gs["victim_offramp_paths"] = [
                    [mask_account(str(n)) for n in p]
                    for p in gs.get("victim_offramp_paths", [])
                ]
                gs["edges"] = [
                    {
                        **ed,
                        "from_account": mask_account(str(ed["from_account"])),
                        "to_account": mask_account(str(ed["to_account"])),
                    }
                    for ed in gs.get("edges", [])
                ]
            if snap.get("balances", {}).get("by_account"):
                snap["balances"]["by_account"] = {
                    mask_account(str(k)): v
                    for k, v in snap["balances"]["by_account"].items()
                }
            snap["bank_groups"] = [
                {
                    **bg,
                    "account_ids": [mask_account(str(a)) for a in bg.get("account_ids", [])],
                }
                for bg in snap.get("bank_groups", [])
            ]
            snap["account_reasons"] = [
                {
                    **ar,
                    "account_id": mask_account(str(ar["account_id"])),
                    "display_name": resolve_entity(str(ar["account_id"]), is_viewer=True)[
                        "display_name"
                    ],
                }
                for ar in snap.get("account_reasons", [])
            ]
            snap_out = snap
        else:
            snap_out = rec.snapshot

    return {
        "id": rec.id,
        "case_id": rec.case_id,
        "created_by": rec.created_by,
        "created_by_name": rec.created_by_name,
        "created_by_role": rec.created_by_role,
        "status": rec.status,
        "target_accounts": targets_out,
        "total_held_amount": int(rec.total_held_amount),
        "investigator_note": rec.investigator_note,
        "checklist": rec.checklist,
        "snapshot": snap_out,
        "snapshot_hash": rec.snapshot_hash,
        "submitted_at": rec.submitted_at,
        "review_started_at": rec.review_started_at,
        "reviewed_by": rec.reviewed_by,
        "reviewed_by_name": rec.reviewed_by_name,
        "reviewed_at": rec.reviewed_at,
        "review_reason": rec.review_reason,
        "signed_letters": letters_out,
        "dispatched_by": rec.dispatched_by,
        "dispatched_at": rec.dispatched_at,
        "dispatch_channel": rec.dispatch_channel,
        "dispatch_reference": rec.dispatch_reference,
        "created_at": rec.created_at,
        "updated_at": rec.updated_at,
        "pending_age_minutes": pending_age_minutes,
        "review_alert_threshold_minutes": alert_threshold,
        "review_alert_exceeded": review_alert_exceeded,
        "statutory_hold_note": STATUTORY_HOLD_VERIFY_NOTE,
        "masked": is_viewer,
        "events": rec.events,
    }
