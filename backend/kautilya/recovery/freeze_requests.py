"""Maker-Checker Freeze Request state machine, immutable case snapshot builder,
and SQLite persistence store with resumable, idempotent per-bank signing and
durable dispatch progress tracking.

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
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from kautilya.api.roles import Role, mask_account
from kautilya.audit.log import audit_log
from kautilya.auth.config import get_auth_dir
from kautilya.evidence.merkle import build_merkle_tree, verify_bundle
from kautilya.recovery.deadlines import HOLD_DAYS, SHO_NOTICE_LEAD_DAYS
from kautilya.recovery.freeze_list import what_if
from kautilya.reports.formatting import resolve_entity

SIGNING_LEASE_SECONDS = 120


class FreezeRequestStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    SUBMITTED = "SUBMITTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    APPROVED = "APPROVED"
    SIGNING_FAILED = "SIGNING_FAILED"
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
    FreezeRequestStatus.APPROVED: {
        FreezeRequestStatus.LETTERS_SIGNED,
        FreezeRequestStatus.SIGNING_FAILED,
    },
    FreezeRequestStatus.SIGNING_FAILED: {FreezeRequestStatus.LETTERS_SIGNED},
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

RESUMABLE_SIGNING_STATUSES = {
    FreezeRequestStatus.APPROVED.value,
    FreezeRequestStatus.SIGNING_FAILED.value,
}

STATUTORY_HOLD_VERIFY_NOTE = (
    f"Hold clock ({HOLD_DAYS}-day window, {SHO_NOTICE_LEAD_DAYS}-day prior SHO notice "
    "under BNSS 2023 §106 / cyber-fraud SOPs) — VERIFY WITH A LEGAL SOURCE."
)


class IllegalTransitionError(ValueError):
    """Raised when a requested status transition violates the state machine."""


class StaleSnapshotError(ValueError):
    """Raised when the underlying case changed after the freeze request snapshot was sealed."""


class SigningInProgressError(RuntimeError):
    """Raised when another active worker holds a valid signing lease on the request."""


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


def build_evidence_items(case: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Build the canonical 5 evidence leaves for Merkle tree sealing and verification."""
    res = case["result"]
    validation = res["validation"]
    recovery = res["recovery"]
    return [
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
    evidence_items = build_evidence_items(case)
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
        delayed = immediate if dh == 0 else int(what_if(sim_input, target_ids, minutes_delay=float(dh * 60)))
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


def _letter_row_to_meta(row: sqlite3.Row) -> Dict[str, Any]:
    raw_accts = row["account_ids_json"] if "account_ids_json" in row.keys() else "[]"
    try:
        account_ids = json.loads(raw_accts or "[]")
    except ValueError:
        account_ids = []
    return {
        "bank_name": row["bank_name"],
        "report_number": row["report_number"],
        "filename": row["filename"],
        "pdf_sha256": row["pdf_sha256"],
        "cert_fingerprint": row["cert_fingerprint"],
        "signed_by": row["signed_by"],
        "signed_at_ist": row["signed_at_ist"],
        "account_ids": account_ids,
        "total_held": int(row["total_held"] or 0),
        "snapshot_hash": row["snapshot_hash"] or "",
    }


def _reconcile_signing_progress(
    existing: Optional[Dict[str, Any]],
    *,
    snapshot_hash: str,
    bank_names: Sequence[str],
    signed_meta_by_bank: Dict[str, Dict[str, Any]],
    ts: str,
) -> Dict[str, Any]:
    prior = existing if (existing and existing.get("snapshot_hash") == snapshot_hash) else {}
    prior_banks = prior.get("banks") if isinstance(prior.get("banks"), dict) else {}
    ordered = sorted(set(bank_names) | set(prior_banks.keys()) | set(signed_meta_by_bank.keys()))

    banks_map: Dict[str, Dict[str, Any]] = {}
    for bank in ordered:
        if bank in signed_meta_by_bank:
            sm = signed_meta_by_bank[bank]
            prev_entry = prior_banks.get(bank) or {}
            banks_map[bank] = {
                "status": "signed",
                "report_number": sm["report_number"],
                "pdf_sha256": sm["pdf_sha256"],
                "filename": sm["filename"],
                "updated_at": prev_entry.get("updated_at")
                if prev_entry.get("status") == "signed"
                and prev_entry.get("report_number") == sm["report_number"]
                else ts,
                "error": None,
            }
        else:
            prev_entry = prior_banks.get(bank) or {}
            banks_map[bank] = {
                "status": prev_entry.get("status")
                if prev_entry.get("status") in ("pending", "failed")
                else "pending",
                "report_number": None,
                "pdf_sha256": None,
                "filename": None,
                "updated_at": prev_entry.get("updated_at"),
                "error": prev_entry.get("error"),
            }

    signed_banks = [b for b in ordered if banks_map[b]["status"] == "signed"]
    pending_banks = [b for b in ordered if banks_map[b]["status"] != "signed"]
    return {
        "snapshot_hash": snapshot_hash,
        "state": prior.get("state", "not_started"),
        "attempts": int(prior.get("attempts", 0)),
        "last_error": prior.get("last_error"),
        "last_attempt_at": prior.get("last_attempt_at"),
        "last_actor": prior.get("last_actor"),
        "completed_at": prior.get("completed_at"),
        "total_banks": len(ordered),
        "signed_banks": signed_banks,
        "pending_banks": pending_banks,
        "failed_bank": prior.get("failed_bank"),
        "banks": banks_map,
        "lock_pid": prior.get("lock_pid"),
        "lock_expires_at": prior.get("lock_expires_at"),
    }


def _reconcile_dispatch_status(
    existing: Optional[Dict[str, Any]],
    *,
    snapshot_hash: str,
    signed_letters: Sequence[Dict[str, Any]],
    default_channel: str,
) -> Dict[str, Any]:
    prior = existing if (existing and existing.get("snapshot_hash") == snapshot_hash) else {}
    prior_banks = prior.get("banks") if isinstance(prior.get("banks"), dict) else {}
    by_bank = {str(sl["bank_name"]): sl for sl in signed_letters}
    ordered = sorted(set(by_bank.keys()) | set(prior_banks.keys()))

    banks_map: Dict[str, Dict[str, Any]] = {}
    for bank in ordered:
        sl = by_bank.get(bank)
        report_number = str(sl["report_number"]) if sl else None
        prev_entry = prior_banks.get(bank) or {}
        same_report = (
            report_number is None
            or prev_entry.get("report_number") == report_number
        )
        if same_report and prev_entry.get("status") == "dispatched":
            banks_map[bank] = dict(prev_entry)
        else:
            banks_map[bank] = {
                "status": prev_entry.get("status")
                if same_report and prev_entry.get("status") in ("pending", "failed")
                else "pending",
                "channel": prev_entry.get("channel") or default_channel,
                "report_number": report_number or prev_entry.get("report_number"),
                "dispatch_id": prev_entry.get("dispatch_id") if same_report else None,
                "updated_at": prev_entry.get("updated_at") if same_report else None,
                "error": prev_entry.get("error") if same_report else None,
            }

    dispatched_banks = [b for b in ordered if banks_map[b]["status"] == "dispatched"]
    pending_banks = [b for b in ordered if banks_map[b]["status"] != "dispatched"]
    return {
        "snapshot_hash": snapshot_hash,
        "state": prior.get("state", "not_started"),
        "attempts": int(prior.get("attempts", 0)),
        "last_error": prior.get("last_error"),
        "last_attempt_at": prior.get("last_attempt_at"),
        "completed_at": prior.get("completed_at"),
        "total_banks": len(ordered),
        "dispatched_banks": dispatched_banks,
        "pending_banks": pending_banks,
        "banks": banks_map,
    }


def _strip_internal_progress_fields(
    progress: Optional[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    if progress is None:
        return None
    cleaned = json.loads(json.dumps(progress))
    cleaned.pop("lock_pid", None)
    cleaned.pop("lock_expires_at", None)
    return cleaned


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
    verification: Optional[List[Dict[str, Any]]] = None
    bank_confirmation_reference: Optional[str] = None
    bank_confirmation_date: Optional[str] = None
    bank_confirmation_sha256: Optional[str] = None
    bank_confirmed_amounts: Optional[Dict[str, int]] = None
    signing_progress: Optional[Dict[str, Any]] = None
    dispatch_status: Optional[Dict[str, Any]] = None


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
                    verification_json TEXT,
                    bank_confirmation_reference TEXT,
                    bank_confirmation_date TEXT,
                    bank_confirmation_sha256 TEXT,
                    bank_confirmed_amounts_json TEXT,
                    signing_progress_json TEXT,
                    dispatch_status_json TEXT,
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
                    snapshot_hash TEXT NOT NULL DEFAULT '',
                    account_ids_json TEXT NOT NULL DEFAULT '[]',
                    total_held INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT '',
                    PRIMARY KEY (request_id, report_number)
                );
                """
            )
            cols = {
                r["name"]
                for r in conn.execute("PRAGMA table_info(freeze_requests)").fetchall()
            }
            for col_name, col_type in (
                ("verification_json", "TEXT"),
                ("bank_confirmation_reference", "TEXT"),
                ("bank_confirmation_date", "TEXT"),
                ("bank_confirmation_sha256", "TEXT"),
                ("bank_confirmed_amounts_json", "TEXT"),
                ("signing_progress_json", "TEXT"),
                ("dispatch_status_json", "TEXT"),
            ):
                if col_name not in cols:
                    conn.execute(
                        f"ALTER TABLE freeze_requests ADD COLUMN {col_name} {col_type}"
                    )

            letter_cols = {
                r["name"]
                for r in conn.execute("PRAGMA table_info(freeze_request_letters)").fetchall()
            }
            for col_name, col_def in (
                ("snapshot_hash", "TEXT NOT NULL DEFAULT ''"),
                ("account_ids_json", "TEXT NOT NULL DEFAULT '[]'"),
                ("total_held", "INTEGER NOT NULL DEFAULT 0"),
                ("created_at", "TEXT NOT NULL DEFAULT ''"),
            ):
                if col_name not in letter_cols:
                    conn.execute(
                        f"ALTER TABLE freeze_request_letters ADD COLUMN {col_name} {col_def}"
                    )

            conn.execute(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS idx_frq_letters_idempotent
                ON freeze_request_letters(request_id, snapshot_hash, bank_name)
                """
            )

    def _load_snapshot_letter_meta(
        self, conn: sqlite3.Connection, request_id: str, snapshot_hash: str
    ) -> Dict[str, Dict[str, Any]]:
        rows = conn.execute(
            """
            SELECT report_number, bank_name, filename, pdf_sha256, cert_fingerprint,
                   signed_by, signed_at_ist, snapshot_hash, account_ids_json, total_held
            FROM freeze_request_letters
            WHERE request_id = ? AND snapshot_hash = ?
            ORDER BY bank_name ASC
            """,
            (request_id, snapshot_hash),
        ).fetchall()
        return {str(r["bank_name"]): _letter_row_to_meta(r) for r in rows}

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
            verification=json.loads(row["verification_json"])
            if row["verification_json"]
            else None,
            bank_confirmation_reference=row["bank_confirmation_reference"],
            bank_confirmation_date=row["bank_confirmation_date"],
            bank_confirmation_sha256=row["bank_confirmation_sha256"],
            bank_confirmed_amounts=json.loads(row["bank_confirmed_amounts_json"])
            if row["bank_confirmed_amounts_json"]
            else None,
            signing_progress=json.loads(row["signing_progress_json"])
            if row["signing_progress_json"]
            else None,
            dispatch_status=json.loads(row["dispatch_status_json"])
            if row["dispatch_status_json"]
            else None,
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
                clauses.append("(status != 'DRAFT' OR created_by = ?)")
                params.append(username)
            else:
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
                    snapshot_json = NULL, snapshot_hash = NULL,
                    signed_letters_json = '[]',
                    signing_progress_json = NULL, dispatch_status_json = NULL,
                    updated_at = ?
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
                    review_reason = NULL, verification_json = NULL,
                    signed_letters_json = '[]',
                    signing_progress_json = NULL, dispatch_status_json = NULL,
                    bank_confirmation_reference = NULL, bank_confirmation_date = NULL,
                    bank_confirmation_sha256 = NULL, bank_confirmed_amounts_json = NULL,
                    updated_at = ?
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

    def begin_signing(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        bank_names: Sequence[str],
        actor: str,
        lease_seconds: int = SIGNING_LEASE_SECONDS,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        """Atomically claim signing/resume progress without creating a new approval."""
        now_dt = datetime.fromisoformat(now_iso) if now_iso else datetime.now(timezone.utc)
        if now_dt.tzinfo is None:
            now_dt = now_dt.replace(tzinfo=timezone.utc)
        ts = now_dt.isoformat()
        expires_at = (now_dt + timedelta(seconds=max(10, lease_seconds))).isoformat()
        my_pid = os.getpid()

        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = row["status"]
            if current not in RESUMABLE_SIGNING_STATUSES:
                raise IllegalTransitionError(
                    f"Cannot begin signing while request is in status {current}."
                )
            existing = (
                json.loads(row["signing_progress_json"])
                if row["signing_progress_json"]
                else None
            )
            if existing and existing.get("state") == "in_progress":
                lock_pid = existing.get("lock_pid")
                lock_exp_raw = existing.get("lock_expires_at")
                if lock_pid is not None and lock_pid != my_pid and lock_exp_raw:
                    try:
                        exp_dt = datetime.fromisoformat(str(lock_exp_raw))
                        if exp_dt.tzinfo is None:
                            exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                        if exp_dt > now_dt:
                            raise SigningInProgressError(
                                f"Signing is currently in progress in worker PID {lock_pid} "
                                f"(lease expires at {lock_exp_raw})."
                            )
                    except ValueError:
                        pass

            signed_by_bank = self._load_snapshot_letter_meta(conn, request_id, snapshot_hash)
            progress = _reconcile_signing_progress(
                existing,
                snapshot_hash=snapshot_hash,
                bank_names=bank_names,
                signed_meta_by_bank=signed_by_bank,
                ts=ts,
            )
            progress["state"] = "in_progress"
            progress["attempts"] = int(progress["attempts"]) + 1
            progress["last_error"] = None
            progress["failed_bank"] = None
            progress["last_attempt_at"] = ts
            progress["last_actor"] = actor
            progress["lock_pid"] = my_pid
            progress["lock_expires_at"] = expires_at
            for bank in progress["pending_banks"]:
                progress["banks"][bank]["status"] = "pending"
                progress["banks"][bank]["error"] = None

            conn.execute(
                """
                UPDATE freeze_requests
                SET signing_progress_json = ?, signed_letters_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    json.dumps(progress),
                    json.dumps(list(signed_by_bank.values())),
                    ts,
                    request_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def save_signed_letter(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        letter_meta: Dict[str, Any],
        letter_blob: Dict[str, Any],
        bank_names: Optional[Sequence[str]] = None,
        now_iso: Optional[str] = None,
    ) -> Tuple[Dict[str, Any], bool]:
        """Idempotently persist one signed bank letter keyed by (request_id, snapshot_hash, bank_name).

        Returns ``(stored_meta, inserted)``. When a letter already exists for the
        same request, snapshot revision, and bank, it is preserved untouched.
        """
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        bank_name = str(letter_meta["bank_name"])
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")

            existing_row = conn.execute(
                """
                SELECT report_number, bank_name, filename, pdf_sha256, cert_fingerprint,
                       signed_by, signed_at_ist, snapshot_hash, account_ids_json, total_held
                FROM freeze_request_letters
                WHERE request_id = ? AND snapshot_hash = ? AND bank_name = ?
                """,
                (request_id, snapshot_hash, bank_name),
            ).fetchone()

            if existing_row is not None:
                stored_meta = _letter_row_to_meta(existing_row)
                inserted = False
            else:
                account_ids = list(letter_meta.get("account_ids", []))
                total_held = int(letter_meta.get("total_held", 0))
                conn.execute(
                    """
                    INSERT INTO freeze_request_letters (
                        request_id, report_number, bank_name, filename,
                        pdf_sha256, cert_fingerprint, signed_by, signed_at_ist,
                        pdf_bytes, snapshot_hash, account_ids_json, total_held, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        request_id,
                        str(letter_blob["report_number"]),
                        bank_name,
                        str(letter_blob["filename"]),
                        str(letter_blob["pdf_sha256"]),
                        letter_blob.get("cert_fingerprint"),
                        str(letter_blob["signed_by"]),
                        str(letter_blob["signed_at_ist"]),
                        bytes(letter_blob["pdf_bytes"]),
                        snapshot_hash,
                        json.dumps(account_ids),
                        total_held,
                        ts,
                    ),
                )
                stored_meta = {
                    "bank_name": bank_name,
                    "report_number": str(letter_blob["report_number"]),
                    "filename": str(letter_blob["filename"]),
                    "pdf_sha256": str(letter_blob["pdf_sha256"]),
                    "cert_fingerprint": letter_blob.get("cert_fingerprint"),
                    "signed_by": str(letter_blob["signed_by"]),
                    "signed_at_ist": str(letter_blob["signed_at_ist"]),
                    "account_ids": account_ids,
                    "total_held": total_held,
                    "snapshot_hash": snapshot_hash,
                }
                inserted = True

            targets = json.loads(row["target_accounts_json"] or "[]")
            expected_banks = (
                list(bank_names)
                if bank_names is not None
                else sorted({str(t["bank_name"]) for t in targets})
            )
            signed_by_bank = self._load_snapshot_letter_meta(conn, request_id, snapshot_hash)
            existing_progress = (
                json.loads(row["signing_progress_json"])
                if row["signing_progress_json"]
                else None
            )
            progress = _reconcile_signing_progress(
                existing_progress,
                snapshot_hash=snapshot_hash,
                bank_names=expected_banks,
                signed_meta_by_bank=signed_by_bank,
                ts=ts,
            )
            if progress["state"] == "not_started":
                progress["state"] = "in_progress"
            conn.execute(
                """
                UPDATE freeze_requests
                SET signed_letters_json = ?, signing_progress_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    json.dumps(list(signed_by_bank.values())),
                    json.dumps(progress),
                    ts,
                    request_id,
                ),
            )
            return stored_meta, inserted

    def get_signed_letters_for_snapshot(
        self,
        request_id: str,
        snapshot_hash: str,
        *,
        include_bytes: bool = False,
    ) -> Dict[str, Dict[str, Any]]:
        """Return already-persisted signed letters keyed by bank_name for a snapshot revision."""
        cols = (
            "report_number, bank_name, filename, pdf_sha256, cert_fingerprint, "
            "signed_by, signed_at_ist, snapshot_hash, account_ids_json, total_held, created_at"
        )
        if include_bytes:
            cols += ", pdf_bytes"
        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT {cols}
                FROM freeze_request_letters
                WHERE request_id = ? AND snapshot_hash = ?
                ORDER BY bank_name ASC
                """,
                (request_id, snapshot_hash),
            ).fetchall()
            out: Dict[str, Dict[str, Any]] = {}
            for r in rows:
                entry = _letter_row_to_meta(r)
                entry["created_at"] = r["created_at"]
                if include_bytes:
                    entry["pdf_bytes"] = bytes(r["pdf_bytes"])
                out[str(r["bank_name"])] = entry
            return out

    def record_signing_failure(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        bank_name: Optional[str],
        error: str,
        actor: str,
        actor_name: str,
        role: str,
        bank_names: Optional[Sequence[str]] = None,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        """Persist a retryable SIGNING_FAILED state while preserving all already-signed letters."""
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        err_text = str(error)[:1000]
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = FreezeRequestStatus(row["status"])
            if current not in (
                FreezeRequestStatus.APPROVED,
                FreezeRequestStatus.SIGNING_FAILED,
            ):
                raise IllegalTransitionError(
                    f"Cannot record signing failure for request in status {current.value}."
                )
            if current == FreezeRequestStatus.APPROVED:
                validate_transition(current, FreezeRequestStatus.SIGNING_FAILED)

            targets = json.loads(row["target_accounts_json"] or "[]")
            expected_banks = (
                list(bank_names)
                if bank_names is not None
                else sorted({str(t["bank_name"]) for t in targets})
            )
            signed_by_bank = self._load_snapshot_letter_meta(conn, request_id, snapshot_hash)
            existing_progress = (
                json.loads(row["signing_progress_json"])
                if row["signing_progress_json"]
                else None
            )
            progress = _reconcile_signing_progress(
                existing_progress,
                snapshot_hash=snapshot_hash,
                bank_names=expected_banks,
                signed_meta_by_bank=signed_by_bank,
                ts=ts,
            )
            progress["state"] = "failed"
            progress["last_error"] = err_text
            progress["failed_bank"] = bank_name
            progress["lock_pid"] = None
            progress["lock_expires_at"] = None
            if bank_name and bank_name in progress["banks"]:
                if progress["banks"][bank_name]["status"] != "signed":
                    progress["banks"][bank_name]["status"] = "failed"
                    progress["banks"][bank_name]["updated_at"] = ts
                    progress["banks"][bank_name]["error"] = err_text

            conn.execute(
                """
                UPDATE freeze_requests
                SET status = ?, signed_letters_json = ?, signing_progress_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    FreezeRequestStatus.SIGNING_FAILED.value,
                    json.dumps(list(signed_by_bank.values())),
                    json.dumps(progress),
                    ts,
                    request_id,
                ),
            )
            scope = f"bank '{bank_name}'" if bank_name else "certificate setup"
            reason = (
                f"Signing failed at {scope} ({len(progress['signed_banks'])}/"
                f"{progress['total_banks']} bank letter(s) saved; retryable): {err_text}"
            )
            self._log_audit_and_event(
                conn,
                request_id=request_id,
                case_id=row["case_id"],
                old_status=current.value,
                new_status=FreezeRequestStatus.SIGNING_FAILED.value,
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

    def release_signing_lease(self, request_id: str) -> None:
        """Clear an in-process worker's signing lease if it is still held."""
        my_pid = os.getpid()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT signing_progress_json FROM freeze_requests WHERE id = ?",
                (request_id,),
            ).fetchone()
            if row is None or not row["signing_progress_json"]:
                return
            progress = json.loads(row["signing_progress_json"])
            if progress.get("lock_pid") == my_pid:
                progress["lock_pid"] = None
                progress["lock_expires_at"] = None
                conn.execute(
                    "UPDATE freeze_requests SET signing_progress_json = ? WHERE id = ?",
                    (json.dumps(progress), request_id),
                )

    def begin_dispatch(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        signed_letters: Sequence[Dict[str, Any]],
        channel: str = "local_outbox",
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        """Initialize or resume durable per-bank dispatch tracking."""
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            existing = (
                json.loads(row["dispatch_status_json"])
                if row["dispatch_status_json"]
                else None
            )
            status_doc = _reconcile_dispatch_status(
                existing,
                snapshot_hash=snapshot_hash,
                signed_letters=signed_letters,
                default_channel=channel,
            )
            status_doc["state"] = "in_progress"
            status_doc["attempts"] = int(status_doc["attempts"]) + 1
            status_doc["last_error"] = None
            status_doc["last_attempt_at"] = ts
            conn.execute(
                "UPDATE freeze_requests SET dispatch_status_json = ?, updated_at = ? WHERE id = ?",
                (json.dumps(status_doc), ts, request_id),
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def record_bank_dispatch(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        bank_name: str,
        report_number: str,
        channel: str,
        dispatch_id: Optional[str] = None,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        """Mark one bank letter durably dispatched so retries skip it."""
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            signed_letters = json.loads(row["signed_letters_json"] or "[]")
            existing = (
                json.loads(row["dispatch_status_json"])
                if row["dispatch_status_json"]
                else None
            )
            status_doc = _reconcile_dispatch_status(
                existing,
                snapshot_hash=snapshot_hash,
                signed_letters=signed_letters,
                default_channel=channel,
            )
            status_doc["banks"][bank_name] = {
                "status": "dispatched",
                "channel": channel,
                "report_number": report_number,
                "dispatch_id": dispatch_id,
                "updated_at": ts,
                "error": None,
            }
            ordered = sorted(status_doc["banks"].keys())
            status_doc["total_banks"] = len(ordered)
            status_doc["dispatched_banks"] = [
                b for b in ordered if status_doc["banks"][b]["status"] == "dispatched"
            ]
            status_doc["pending_banks"] = [
                b for b in ordered if status_doc["banks"][b]["status"] != "dispatched"
            ]
            if not status_doc["pending_banks"]:
                status_doc["state"] = "completed"
                status_doc["completed_at"] = ts
                status_doc["last_error"] = None
            conn.execute(
                "UPDATE freeze_requests SET dispatch_status_json = ?, updated_at = ? WHERE id = ?",
                (json.dumps(status_doc), ts, request_id),
            )
            updated = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_record(conn, updated)

    def record_dispatch_failure(
        self,
        request_id: str,
        *,
        snapshot_hash: str,
        bank_name: str,
        report_number: str,
        channel: str,
        error: str,
        actor: str,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        """Persist per-bank dispatch delivery failure without rolling back signed letters."""
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        err_text = str(error)[:1000]
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            signed_letters = json.loads(row["signed_letters_json"] or "[]")
            existing = (
                json.loads(row["dispatch_status_json"])
                if row["dispatch_status_json"]
                else None
            )
            status_doc = _reconcile_dispatch_status(
                existing,
                snapshot_hash=snapshot_hash,
                signed_letters=signed_letters,
                default_channel=channel,
            )
            if status_doc["banks"].get(bank_name, {}).get("status") != "dispatched":
                status_doc["banks"][bank_name] = {
                    "status": "failed",
                    "channel": channel,
                    "report_number": report_number,
                    "dispatch_id": None,
                    "updated_at": ts,
                    "error": err_text,
                }
            ordered = sorted(status_doc["banks"].keys())
            status_doc["total_banks"] = len(ordered)
            status_doc["dispatched_banks"] = [
                b for b in ordered if status_doc["banks"][b]["status"] == "dispatched"
            ]
            status_doc["pending_banks"] = [
                b for b in ordered if status_doc["banks"][b]["status"] != "dispatched"
            ]
            status_doc["state"] = "partial_failure"
            status_doc["last_error"] = err_text
            conn.execute(
                "UPDATE freeze_requests SET dispatch_status_json = ?, updated_at = ? WHERE id = ?",
                (json.dumps(status_doc), ts, request_id),
            )
            audit_log.log_action(
                action="freeze_request_dispatch_failed",
                actor=actor,
                case_id=row["case_id"],
                account_id=None,
                model_version="v1.0.0",
                details={
                    "request_id": request_id,
                    "bank_name": bank_name,
                    "report_number": report_number,
                    "channel": channel,
                    "error": err_text,
                },
                timestamp=ts,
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
        verification: Optional[List[Dict[str, Any]]] = None,
        bank_confirmation_reference: Optional[str] = None,
        bank_confirmation_date: Optional[str] = None,
        bank_confirmation_sha256: Optional[str] = None,
        bank_confirmed_amounts: Optional[Dict[str, int]] = None,
        now_iso: Optional[str] = None,
    ) -> FreezeRequestRecord:
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            # Serialize the read/validate/write transaction across worker processes.
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM freeze_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Freeze request '{request_id}' not found")
            current = FreezeRequestStatus(row["status"])
            validate_transition(current, new_status)
            snap_hash = str(row["snapshot_hash"] or "")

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
                if new_status == FreezeRequestStatus.APPROVED and verification is not None:
                    fields["verification_json"] = json.dumps(verification)
            elif new_status == FreezeRequestStatus.LETTERS_SIGNED:
                if signed_letters is not None:
                    fields["signed_letters_json"] = json.dumps(signed_letters)
                final_letters = (
                    signed_letters
                    if signed_letters is not None
                    else json.loads(row["signed_letters_json"] or "[]")
                )
                signed_by_bank = {str(sl["bank_name"]): sl for sl in final_letters}
                existing_progress = (
                    json.loads(row["signing_progress_json"])
                    if row["signing_progress_json"]
                    else None
                )
                progress = _reconcile_signing_progress(
                    existing_progress,
                    snapshot_hash=snap_hash,
                    bank_names=list(signed_by_bank.keys()),
                    signed_meta_by_bank=signed_by_bank,
                    ts=ts,
                )
                progress["state"] = "completed"
                progress["completed_at"] = ts
                progress["failed_bank"] = None
                progress["last_error"] = None
                progress["lock_pid"] = None
                progress["lock_expires_at"] = None
                fields["signing_progress_json"] = json.dumps(progress)
            elif new_status == FreezeRequestStatus.DISPATCHED:
                fields["dispatched_by"] = actor
                fields["dispatched_at"] = ts
                if dispatch_channel is not None:
                    fields["dispatch_channel"] = dispatch_channel
                if dispatch_reference is not None:
                    fields["dispatch_reference"] = dispatch_reference
                if row["dispatch_status_json"]:
                    d_doc = json.loads(row["dispatch_status_json"])
                    d_doc["state"] = "completed"
                    d_doc["completed_at"] = ts
                    d_doc["last_error"] = None
                    fields["dispatch_status_json"] = json.dumps(d_doc)
            elif new_status == FreezeRequestStatus.HOLD_ACTIVE:
                if bank_confirmation_reference is not None:
                    fields["bank_confirmation_reference"] = bank_confirmation_reference
                if bank_confirmation_date is not None:
                    fields["bank_confirmation_date"] = bank_confirmation_date
                if bank_confirmation_sha256 is not None:
                    fields["bank_confirmation_sha256"] = bank_confirmation_sha256
                if bank_confirmed_amounts is not None:
                    fields["bank_confirmed_amounts_json"] = json.dumps(bank_confirmed_amounts)

            set_clause = ", ".join(f"{k} = ?" for k in fields.keys())
            conn.execute(
                f"UPDATE freeze_requests SET {set_clause} WHERE id = ?",
                (*fields.values(), request_id),
            )

            if letter_blobs:
                meta_by_report = {
                    str(sl["report_number"]): sl for sl in (signed_letters or [])
                }
                for lb in letter_blobs:
                    sl_meta = meta_by_report.get(str(lb["report_number"]), {})
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO freeze_request_letters (
                            request_id, report_number, bank_name, filename,
                            pdf_sha256, cert_fingerprint, signed_by, signed_at_ist,
                            pdf_bytes, snapshot_hash, account_ids_json, total_held, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                            str(lb.get("snapshot_hash", snap_hash)),
                            json.dumps(
                                lb.get("account_ids", sl_meta.get("account_ids", []))
                            ),
                            int(lb.get("total_held", sl_meta.get("total_held", 0))),
                            str(lb.get("created_at", ts)),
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

    confirmed_amounts_out: Optional[Dict[str, int]] = None
    if rec.bank_confirmed_amounts is not None:
        confirmed_amounts_out = {
            (mask_account(str(k)) if is_viewer else str(k)): int(v)
            for k, v in rec.bank_confirmed_amounts.items()
        }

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
        "verification": rec.verification,
        "signing_progress": _strip_internal_progress_fields(rec.signing_progress),
        "dispatch_status": json.loads(json.dumps(rec.dispatch_status))
        if rec.dispatch_status is not None
        else None,
        "bank_confirmation_reference": rec.bank_confirmation_reference,
        "bank_confirmation_date": rec.bank_confirmation_date,
        "bank_confirmation_sha256": rec.bank_confirmation_sha256,
        "bank_confirmed_amounts": confirmed_amounts_out,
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
