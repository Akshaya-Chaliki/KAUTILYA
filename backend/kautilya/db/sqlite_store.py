"""Unified SQLite database manager and synchronized MutableMapping stores.

Persists all runtime operational state to ``auth_data/kautilya_state.sqlite3``
(or ``KAUTILYA_STATE_DB``) so cases, freeze holds, approvals, agent state,
signed PDFs, dispatch outbox records, and the cryptographic SHA-256 audit log
stay in sync across requests and server restarts while preserving exact
in-memory Python ``dict`` / ``list`` contracts.

``SQLiteCaseStore`` loads cases lazily on demand, validates persisted row
versions on read to pick up cross-process updates cleanly, and guards ``sync``
writes with optimistic concurrency via ``StaleCaseRevisionError``.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from collections.abc import MutableMapping, MutableSequence
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Optional, Set, Tuple

from kautilya.ingestion.validator import Account, Transaction

_LOCK = threading.RLock()
_INITIALIZED_DBS: Set[Path] = set()


class StaleCaseRevisionError(RuntimeError):
    """Raised when attempting to persist a case loaded at an outdated DB version."""


def get_state_db_path() -> Path:
    """Resolve the active state SQLite database path dynamically."""
    from kautilya.auth.config import get_auth_dir

    env_db = os.environ.get("KAUTILYA_STATE_DB", "").strip()
    if env_db:
        return Path(env_db)
    return get_auth_dir() / "kautilya_state.sqlite3"


def _connect(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def ensure_schema(db_path: Optional[Path] = None) -> Path:
    """Create tables, indexes, and additive migrations once per database file path."""
    target = Path(db_path) if db_path else get_state_db_path()
    with _LOCK:
        if target in _INITIALIZED_DBS and target.exists():
            return target
        with _connect(target) as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS cases (
                    case_id TEXT PRIMARY KEY,
                    accounts_json TEXT NOT NULL,
                    account_types_json TEXT NOT NULL,
                    transactions_json TEXT NOT NULL,
                    victims_json TEXT NOT NULL,
                    offramps_json TEXT NOT NULL,
                    approved_accounts_json TEXT NOT NULL DEFAULT '[]',
                    holds_json TEXT NOT NULL DEFAULT '{}',
                    dossier_citations_json TEXT NOT NULL DEFAULT '[]',
                    agent_state_json TEXT,
                    summary_json TEXT,
                    state_revision INTEGER NOT NULL DEFAULT 0,
                    db_version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS freeze_approvals (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    case_id TEXT NOT NULL,
                    account_id TEXT NOT NULL,
                    investigator TEXT NOT NULL,
                    approved_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_fa_case ON freeze_approvals(case_id);

                CREATE TABLE IF NOT EXISTS signed_reports (
                    report_key TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    report_number TEXT NOT NULL,
                    report_type TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    generated_at_utc TEXT NOT NULL,
                    generated_at_ist TEXT NOT NULL,
                    prepared_by TEXT NOT NULL,
                    role TEXT NOT NULL,
                    masked INTEGER NOT NULL,
                    signed INTEGER NOT NULL,
                    signed_by TEXT,
                    signed_at_ist TEXT,
                    cert_fingerprint TEXT,
                    evidence_hash TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    pdf_sha256 TEXT NOT NULL,
                    qr_payload TEXT NOT NULL,
                    qr_svg TEXT NOT NULL,
                    metadata_json TEXT NOT NULL,
                    pdf_bytes BLOB NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sr_case ON signed_reports(case_id);

                CREATE TABLE IF NOT EXISTS dispatch_outbox (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    dispatch_id TEXT UNIQUE NOT NULL,
                    case_id TEXT NOT NULL,
                    bank_name TEXT NOT NULL,
                    recipient_email TEXT NOT NULL,
                    report_number TEXT NOT NULL,
                    delivery_mode TEXT NOT NULL,
                    delivery_status TEXT NOT NULL,
                    eml_filename TEXT NOT NULL,
                    pdf_sha256 TEXT NOT NULL,
                    eml_sha256 TEXT NOT NULL,
                    dispatched_at_utc TEXT NOT NULL,
                    record_json TEXT NOT NULL,
                    eml_bytes BLOB NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_do_case ON dispatch_outbox(case_id);

                CREATE TABLE IF NOT EXISTS audit_records (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    log_id INTEGER NOT NULL,
                    action TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    case_id TEXT,
                    account_id TEXT,
                    model_version TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    details_json TEXT NOT NULL,
                    block_index INTEGER NOT NULL,
                    prev_hash TEXT NOT NULL,
                    data_digest TEXT NOT NULL,
                    block_hash TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_audit_case ON audit_records(case_id);
                """
            )
            cols = {
                str(r["name"])
                for r in conn.execute("PRAGMA table_info(cases)").fetchall()
            }
            for col_name, col_def in (
                ("agent_state_json", "TEXT"),
                ("summary_json", "TEXT"),
                ("db_version", "INTEGER NOT NULL DEFAULT 1"),
            ):
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE cases ADD COLUMN {col_name} {col_def}")
            conn.commit()
        _INITIALIZED_DBS.add(target)
        return target


def _serialize_holds(holds: Dict[str, Any]) -> str:
    out: Dict[str, Any] = {}
    for aid, meta in holds.items():
        sd = meta.get("start_date")
        sd_str = sd.isoformat() if isinstance(sd, date) else str(sd)
        out[aid] = {
            **meta,
            "start_date": sd_str,
        }
    return json.dumps(out, separators=(",", ":"), sort_keys=True)


def _deserialize_holds(raw: str) -> Dict[str, Any]:
    parsed = json.loads(raw or "{}")
    out: Dict[str, Any] = {}
    for aid, meta in parsed.items():
        sd_val = meta.get("start_date")
        sd = date.fromisoformat(sd_val) if isinstance(sd_val, str) else sd_val
        out[aid] = {
            **meta,
            "start_date": sd,
        }
    return out


def _extract_agent_state_json(entry: Dict[str, Any]) -> Optional[str]:
    sup = entry.get("supervisor")
    if sup is not None and callable(getattr(sup, "export_state", None)):
        payload = sup.export_state(entry.get("pre_gate_results"))
        return json.dumps(payload, separators=(",", ":"), default=str)
    raw = entry.get("agent_state")
    if isinstance(raw, dict):
        return json.dumps(raw, separators=(",", ":"), default=str)
    return None


def _build_case_summary_json(entry: Dict[str, Any]) -> str:
    res = entry.get("result") or {}
    rec_bal = res.get("recovery")
    total_recoverable = int(getattr(rec_bal, "total_recoverable", 0) or 0)
    freeze_balances = {
        str(it.account_id): int(it.balance)
        for it in (res.get("freeze_list") or [])
    }
    payload = {
        "total_recoverable": total_recoverable,
        "freeze_balances": freeze_balances,
        "demo_mail_case": entry.get("demo_mail_case") is True,
        "owner": entry.get("owner"),
        "assigned": entry.get("assigned", []),
        "reviewed_narrative": entry.get("reviewed_narrative"),
        "resolution_status": entry.get("resolution_status"),
        "refund_reference": entry.get("refund_reference"),
    }
    return json.dumps(payload, separators=(",", ":"), sort_keys=True)


class SQLiteCaseStore(MutableMapping):
    """On-demand SQLite-backed case registry with revision-checked local cache."""

    def __init__(self) -> None:
        self._caches: Dict[Path, Dict[str, Dict[str, Any]]] = {}
        self._versions: Dict[Path, Dict[str, Tuple[int, int, str]]] = {}
        self._reconstructor: Optional[Callable[[str, Dict[str, Any]], Dict[str, Any]]] = None

    def set_reconstructor(
        self, fn: Callable[[str, Dict[str, Any]], Dict[str, Any]]
    ) -> None:
        self._reconstructor = fn

    def _row_to_raw_payload(self, row: sqlite3.Row) -> Dict[str, Any]:
        agent_state = (
            json.loads(row["agent_state_json"])
            if row["agent_state_json"]
            else None
        )
        summary = json.loads(row["summary_json"]) if row["summary_json"] else {}
        payload: Dict[str, Any] = {
            "demo_mail_case": summary.get("demo_mail_case") is True,
            "owner": summary.get("owner"),
            "assigned": summary.get("assigned", []),
            "reviewed_narrative": summary.get("reviewed_narrative"),
            "accounts": [Account(**a) for a in json.loads(row["accounts_json"])],
            "account_types": json.loads(row["account_types_json"]),
            "transactions": [
                Transaction(
                    txn_id=t["txn_id"],
                    from_account=t["from_account"],
                    to_account=t["to_account"],
                    amount=int(t["amount"]),
                    timestamp=t["timestamp"],
                    channel=t["channel"],
                )
                for t in json.loads(row["transactions_json"])
            ],
            "victims": set(json.loads(row["victims_json"])),
            "offramps": set(json.loads(row["offramps_json"])),
            "approved_accounts": json.loads(row["approved_accounts_json"]),
            "holds": _deserialize_holds(row["holds_json"]),
            "dossier_citations": json.loads(row["dossier_citations_json"]),
            "state_revision": int(row["state_revision"]),
            "db_version": int(row["db_version"]),
            "agent_state": agent_state,
        }
        if summary.get("resolution_status") is not None:
            payload["resolution_status"] = summary["resolution_status"]
        if summary.get("refund_reference") is not None:
            payload["refund_reference"] = summary["refund_reference"]
        return payload

    def _load_one(self, db_path: Path, case_id: str) -> Optional[Dict[str, Any]]:
        cache = self._caches.setdefault(db_path, {})
        versions = self._versions.setdefault(db_path, {})
        with _connect(db_path) as conn:
            row = conn.execute(
                "SELECT * FROM cases WHERE case_id = ?", (case_id,)
            ).fetchone()
        if row is None:
            cache.pop(case_id, None)
            versions.pop(case_id, None)
            return None
        if self._reconstructor is None:
            return cache.get(case_id)
        stamp = (
            int(row["state_revision"]),
            int(row["db_version"]),
            str(row["updated_at"]),
        )
        entry = self._reconstructor(case_id, self._row_to_raw_payload(row))
        cache[case_id] = entry
        versions[case_id] = stamp
        return entry

    def _get_fresh(self, db_path: Path, case_id: str) -> Optional[Dict[str, Any]]:
        with _LOCK:
            cache = self._caches.setdefault(db_path, {})
            versions = self._versions.setdefault(db_path, {})
            with _connect(db_path) as conn:
                meta = conn.execute(
                    "SELECT state_revision, db_version, updated_at FROM cases WHERE case_id = ?",
                    (case_id,),
                ).fetchone()
            if meta is None:
                cache.pop(case_id, None)
                versions.pop(case_id, None)
                return None
            stamp = (
                int(meta["state_revision"]),
                int(meta["db_version"]),
                str(meta["updated_at"]),
            )
            if case_id in cache and versions.get(case_id) == stamp:
                return cache[case_id]
            return self._load_one(db_path, case_id)

    def _persist_case(
        self,
        db_path: Path,
        case_id: str,
        entry: Dict[str, Any],
        *,
        expected_db_version: Optional[int] = None,
        expected_state_revision: Optional[int] = None,
    ) -> int:
        now = datetime.now(timezone.utc).isoformat()
        accts_json = json.dumps(
            [
                a.model_dump(mode="json") if hasattr(a, "model_dump") else dict(a)
                for a in entry["accounts"]
            ],
            separators=(",", ":"),
        )
        txns_json = json.dumps(
            [
                {
                    "txn_id": t.txn_id,
                    "from_account": t.from_account,
                    "to_account": t.to_account,
                    "amount": int(t.amount),
                    "timestamp": t.timestamp,
                    "channel": t.channel,
                }
                for t in entry["transactions"]
            ],
            separators=(",", ":"),
        )
        acct_types_json = json.dumps(entry["account_types"], separators=(",", ":"))
        victims_json = json.dumps(sorted(entry["victims"]), separators=(",", ":"))
        offramps_json = json.dumps(sorted(entry["offramps"]), separators=(",", ":"))
        approved_json = json.dumps(
            list(entry.get("approved_accounts", [])), separators=(",", ":")
        )
        holds_json = _serialize_holds(entry.get("holds", {}))
        citations_json = json.dumps(
            entry.get("dossier_citations", []), separators=(",", ":")
        )
        agent_state_json = _extract_agent_state_json(entry)
        summary_json = _build_case_summary_json(entry)
        state_rev = int(entry.get("state_revision", 0))

        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("BEGIN IMMEDIATE")
                existing = conn.execute(
                    "SELECT state_revision, db_version FROM cases WHERE case_id = ?",
                    (case_id,),
                ).fetchone()
                if existing is not None:
                    cur_state_rev = int(existing["state_revision"])
                    cur_db_ver = int(existing["db_version"])
                    if expected_db_version is not None and cur_db_ver != expected_db_version:
                        raise StaleCaseRevisionError(
                            f"Case '{case_id}' was updated by another request or process "
                            f"(expected db_version={expected_db_version}, found {cur_db_ver}). "
                            "Reload the latest case state and retry."
                        )
                    if (
                        expected_state_revision is not None
                        and cur_state_rev != expected_state_revision
                    ):
                        raise StaleCaseRevisionError(
                            f"Case '{case_id}' state_revision changed concurrently "
                            f"(expected {expected_state_revision}, found {cur_state_rev})."
                        )
                    next_db_ver = cur_db_ver + 1
                    conn.execute(
                        """
                        UPDATE cases
                        SET approved_accounts_json = ?,
                            holds_json = ?,
                            dossier_citations_json = ?,
                            agent_state_json = ?,
                            summary_json = ?,
                            state_revision = ?,
                            db_version = ?,
                            updated_at = ?
                        WHERE case_id = ?
                        """,
                        (
                            approved_json,
                            holds_json,
                            citations_json,
                            agent_state_json,
                            summary_json,
                            state_rev,
                            next_db_ver,
                            now,
                            case_id,
                        ),
                    )
                else:
                    if expected_db_version is not None:
                        raise StaleCaseRevisionError(
                            f"Case '{case_id}' no longer exists in storage "
                            f"(expected db_version={expected_db_version})."
                        )
                    next_db_ver = 1
                    conn.execute(
                        """
                        INSERT INTO cases (
                            case_id, accounts_json, account_types_json, transactions_json,
                            victims_json, offramps_json, approved_accounts_json, holds_json,
                            dossier_citations_json, agent_state_json, summary_json,
                            state_revision, db_version, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            case_id,
                            accts_json,
                            acct_types_json,
                            txns_json,
                            victims_json,
                            offramps_json,
                            approved_json,
                            holds_json,
                            citations_json,
                            agent_state_json,
                            summary_json,
                            state_rev,
                            next_db_ver,
                            now,
                            now,
                        ),
                    )
                conn.commit()
            self._versions.setdefault(db_path, {})[case_id] = (state_rev, next_db_ver, now)
            return next_db_ver

    def save_metadata(self, case_id, case, version, **fields):
        if set(fields) - {"reviewed_narrative", "assigned"}:
            raise ValueError("Unsupported case metadata")
        path = ensure_schema()
        with _LOCK:
            if self._get_fresh(path, case_id) is not case:
                raise StaleCaseRevisionError("Case changed during review.")
            updated = dict(case, **fields)
            self._persist_case(path, case_id, updated, expected_state_revision=version[0],
                               expected_db_version=version[1])
            case.update(fields)

    def get_revision(self, case_id: str) -> Optional[Tuple[int, int]]:
        """Return persisted ``(state_revision, db_version)`` without hydrating the case."""
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            row = conn.execute(
                "SELECT state_revision, db_version FROM cases WHERE case_id = ?",
                (case_id,),
            ).fetchone()
        if row is None:
            return None
        return int(row["state_revision"]), int(row["db_version"])

    def invalidate(self, case_id: Optional[str] = None) -> None:
        """Drop one or all cached case entries for the active database (does not delete DB rows)."""
        db_path = ensure_schema()
        with _LOCK:
            if case_id is None:
                self._caches.pop(db_path, None)
                self._versions.pop(db_path, None)
            else:
                self._caches.get(db_path, {}).pop(case_id, None)
                self._versions.get(db_path, {}).pop(case_id, None)

    def reload(self, case_id: str) -> Dict[str, Any]:
        """Force a clean, read-only reload of ``case_id`` from SQLite."""
        db_path = ensure_schema()
        with _LOCK:
            entry = self._load_one(db_path, case_id)
        if entry is None:
            raise KeyError(case_id)
        return entry

    def sync(
        self,
        case_id: str,
        *,
        expected_db_version: Optional[int] = None,
        expected_state_revision: Optional[int] = None,
        check_revision: bool = True,
    ) -> int:
        """Persist in-place mutations on a cached case back to SQLite.

        Raises ``StaleCaseRevisionError`` if another process modified the row
        since this store instance loaded or last saved it (when ``check_revision=True``).
        """
        db_path = ensure_schema()
        with _LOCK:
            cache = self._caches.setdefault(db_path, {})
            if case_id not in cache:
                return 0
            versions = self._versions.setdefault(db_path, {})
            eff_db_ver = expected_db_version
            if eff_db_ver is None and check_revision and case_id in versions:
                eff_db_ver = versions[case_id][1]
            return self._persist_case(
                db_path,
                case_id,
                cache[case_id],
                expected_db_version=eff_db_ver,
                expected_state_revision=expected_state_revision,
            )

    def __getitem__(self, key: str) -> Dict[str, Any]:
        db_path = ensure_schema()
        entry = self._get_fresh(db_path, key)
        if entry is None:
            raise KeyError(key)
        return entry

    def __setitem__(self, key: str, value: Dict[str, Any]) -> None:
        db_path = ensure_schema()
        with _LOCK:
            cache = self._caches.setdefault(db_path, {})
            cache[key] = value
            self._persist_case(db_path, key, value)

    def __delitem__(self, key: str) -> None:
        db_path = ensure_schema()
        with _LOCK:
            cache = self._caches.setdefault(db_path, {})
            versions = self._versions.setdefault(db_path, {})
            existed_mem = key in cache
            cache.pop(key, None)
            versions.pop(key, None)
            with _connect(db_path) as conn:
                cur = conn.execute("DELETE FROM cases WHERE case_id = ?", (key,))
                conn.commit()
                existed_db = cur.rowcount > 0
        if not existed_mem and not existed_db:
            raise KeyError(key)

    def __iter__(self) -> Iterator[str]:
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            rows = conn.execute(
                "SELECT case_id FROM cases ORDER BY created_at ASC"
            ).fetchall()
        return iter([str(r["case_id"]) for r in rows])

    def __len__(self) -> int:
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            row = conn.execute("SELECT COUNT(*) FROM cases").fetchone()
        return int(row[0]) if row else 0

    def __contains__(self, key: object) -> bool:
        if not isinstance(key, str):
            return False
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            row = conn.execute(
                "SELECT 1 FROM cases WHERE case_id = ? LIMIT 1", (key,)
            ).fetchone()
        if row is None:
            with _LOCK:
                self._caches.get(db_path, {}).pop(key, None)
                self._versions.get(db_path, {}).pop(key, None)
            return False
        return True

    def clear(self) -> None:
        db_path = ensure_schema()
        with _LOCK:
            self._caches[db_path] = {}
            self._versions[db_path] = {}
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM cases")
                conn.execute("DELETE FROM freeze_approvals")
                conn.commit()


class SQLiteSignedReportStore(MutableMapping):
    """SQLite-backed store for PKCS#7 signed PDF reports & metadata."""

    def __init__(self) -> None:
        self._caches: Dict[Path, Dict[str, Any]] = {}
        self._hydrated_dbs: Set[Path] = set()

    def _active_cache(self) -> Tuple[Path, Dict[str, Any]]:
        db_path = ensure_schema()
        cache = self._caches.setdefault(db_path, {})
        if db_path not in self._hydrated_dbs:
            self._hydrate(db_path, cache)
            self._hydrated_dbs.add(db_path)
        return db_path, cache

    def _hydrate(self, db_path: Path, cache: Dict[str, Any]) -> None:
        # Index keys only. Opening the dashboard must not read every PDF.
        with _connect(db_path) as conn:
            for row in conn.execute("SELECT report_key FROM signed_reports"):
                cache.setdefault(row[0], None)

    def _load_report(self, db_path: Path, cache: Dict[str, Any], key: str) -> None:
        from kautilya.reports.service import GeneratedReportResult

        with _connect(db_path) as conn:
            rows = conn.execute("SELECT * FROM signed_reports WHERE report_key = ?", (key,)).fetchall()
        for r in rows:
            key = str(r["report_key"])
            cache[key] = GeneratedReportResult(
                report_number=r["report_number"],
                report_type=r["report_type"],
                case_id=r["case_id"],
                filename=r["filename"],
                generated_at_utc=r["generated_at_utc"],
                generated_at_ist=r["generated_at_ist"],
                prepared_by=r["prepared_by"],
                role=r["role"],
                masked=bool(r["masked"]),
                signed=bool(r["signed"]),
                signed_by=r["signed_by"],
                signed_at_ist=r["signed_at_ist"],
                cert_fingerprint=r["cert_fingerprint"],
                evidence_hash=r["evidence_hash"],
                content_hash=r["content_hash"],
                pdf_sha256=r["pdf_sha256"],
                qr_payload=r["qr_payload"],
                qr_svg=r["qr_svg"],
                pdf_bytes=bytes(r["pdf_bytes"]),
                metadata=json.loads(r["metadata_json"]),
            )

    def _persist(self, db_path: Path, key: str, res: Any) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO signed_reports (
                        report_key, case_id, report_number, report_type, filename,
                        generated_at_utc, generated_at_ist, prepared_by, role, masked,
                        signed, signed_by, signed_at_ist, cert_fingerprint, evidence_hash,
                        content_hash, pdf_sha256, qr_payload, qr_svg, metadata_json,
                        pdf_bytes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(report_key) DO UPDATE SET
                        cert_fingerprint = excluded.cert_fingerprint,
                        pdf_sha256 = excluded.pdf_sha256,
                        metadata_json = excluded.metadata_json,
                        pdf_bytes = excluded.pdf_bytes
                    """,
                    (
                        key,
                        res.case_id,
                        res.report_number,
                        res.report_type,
                        res.filename,
                        res.generated_at_utc,
                        res.generated_at_ist,
                        res.prepared_by,
                        res.role,
                        1 if res.masked else 0,
                        1 if res.signed else 0,
                        res.signed_by,
                        res.signed_at_ist,
                        res.cert_fingerprint,
                        res.evidence_hash,
                        res.content_hash,
                        res.pdf_sha256,
                        res.qr_payload,
                        res.qr_svg,
                        json.dumps(res.metadata, separators=(",", ":")),
                        sqlite3.Binary(res.pdf_bytes),
                        now,
                    ),
                )
                conn.commit()

    def __getitem__(self, key: str) -> Any:
        with _LOCK:
            db_path, cache = self._active_cache()
            if cache[key] is None:
                self._load_report(db_path, cache, key)
            if cache[key] is None:
                raise KeyError(key)
            return cache[key]

    def __setitem__(self, key: str, value: Any) -> None:
        db_path, cache = self._active_cache()
        cache[key] = value
        self._persist(db_path, key, value)

    def __delitem__(self, key: str) -> None:
        db_path, cache = self._active_cache()
        del cache[key]
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM signed_reports WHERE report_key = ?", (key,))
                conn.commit()

    def __iter__(self) -> Iterator[str]:
        _, cache = self._active_cache()
        return iter(cache)

    def __len__(self) -> int:
        _, cache = self._active_cache()
        return len(cache)

    def __contains__(self, key: object) -> bool:
        _, cache = self._active_cache()
        return key in cache

    def clear(self) -> None:
        db_path = ensure_schema()
        self._caches[db_path] = {}
        self._hydrated_dbs.add(db_path)
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM signed_reports")
                conn.commit()


class _SyncOutboxList(list):
    """List wrapper that mirrors ``insert`` / ``append`` calls into SQLite."""

    def __init__(
        self,
        case_id: str,
        store: "SQLiteDispatchOutboxStore",
        initial: Optional[List[Dict[str, Any]]] = None,
    ) -> None:
        super().__init__(initial or [])
        self._case_id = case_id
        self._store = store

    def append(self, item: Dict[str, Any]) -> None:
        super().append(item)
        self._store._persist_record(self._case_id, item)

    def insert(self, index: Any, item: Dict[str, Any]) -> None:
        super().insert(index, item)
        self._store._persist_record(self._case_id, item)


class SQLiteDispatchOutboxStore(MutableMapping):
    """SQLite-backed per-case dispatch outbox preserving EML BLOBs & metadata."""

    def __init__(self) -> None:
        self._caches: Dict[Path, Dict[str, Optional[_SyncOutboxList]]] = {}
        self._hydrated_dbs: Set[Path] = set()

    def _active_cache(self) -> Tuple[Path, Dict[str, Optional[_SyncOutboxList]]]:
        db_path = ensure_schema()
        cache = self._caches.setdefault(db_path, {})
        if db_path not in self._hydrated_dbs:
            self._hydrate(db_path, cache)
            self._hydrated_dbs.add(db_path)
        return db_path, cache

    def _hydrate(self, db_path: Path, cache: Dict[str, Optional[_SyncOutboxList]]) -> None:
        with _connect(db_path) as conn:
            for row in conn.execute("SELECT DISTINCT case_id FROM dispatch_outbox"):
                cache.setdefault(row[0], None)

    def packet_count(self) -> int:
        with _connect(ensure_schema()) as conn:
            return conn.execute("SELECT COUNT(*) FROM dispatch_outbox").fetchone()[0]

    def _persist_record(self, case_id: str, rec: Dict[str, Any]) -> None:
        db_path = ensure_schema()
        eml_bytes = rec.get("_eml_bytes", b"")
        rec_copy = {k: v for k, v in rec.items() if k != "_eml_bytes"}
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO dispatch_outbox (
                        dispatch_id, case_id, bank_name, recipient_email, report_number,
                        delivery_mode, delivery_status, eml_filename, pdf_sha256,
                        eml_sha256, dispatched_at_utc, record_json, eml_bytes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rec["dispatch_id"],
                        case_id,
                        rec["bank_name"],
                        rec["recipient_email"],
                        rec["report_number"],
                        rec["delivery_mode"],
                        rec["delivery_status"],
                        rec["eml_filename"],
                        rec["pdf_sha256"],
                        rec["eml_sha256"],
                        rec["dispatched_at_utc"],
                        json.dumps(rec_copy, separators=(",", ":")),
                        sqlite3.Binary(eml_bytes),
                    ),
                )
                conn.commit()

    def setdefault(self, key: str, default: Any = None) -> _SyncOutboxList:
        _, cache = self._active_cache()
        if key not in cache:
            wrapped = _SyncOutboxList(key, self, list(default or []))
            cache[key] = wrapped
            for rec in wrapped:
                self._persist_record(key, rec)
        return self[key]

    def __getitem__(self, key: str) -> _SyncOutboxList:
        with _LOCK:
            db_path, cache = self._active_cache()
            items = cache[key]
            if items is None:
                with _connect(db_path) as conn:
                    rows = conn.execute(
                        "SELECT record_json, eml_bytes FROM dispatch_outbox WHERE case_id=? ORDER BY seq DESC",
                        (key,),
                    )
                    items = _SyncOutboxList(key, self, [
                        {**json.loads(row[0]), "_eml_bytes": bytes(row[1])} for row in rows
                    ])
                cache[key] = items
            return items

    def __setitem__(self, key: str, value: List[Dict[str, Any]]) -> None:
        db_path, cache = self._active_cache()
        wrapped = _SyncOutboxList(key, self, list(value))
        cache[key] = wrapped
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM dispatch_outbox WHERE case_id = ?", (key,))
                conn.commit()
        for rec in wrapped:
            self._persist_record(key, rec)

    def __delitem__(self, key: str) -> None:
        db_path, cache = self._active_cache()
        del cache[key]
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM dispatch_outbox WHERE case_id = ?", (key,))
                conn.commit()

    def __iter__(self) -> Iterator[str]:
        _, cache = self._active_cache()
        return iter(cache)

    def __len__(self) -> int:
        _, cache = self._active_cache()
        return len(cache)

    def __contains__(self, key: object) -> bool:
        _, cache = self._active_cache()
        return key in cache

    def clear(self) -> None:
        db_path = ensure_schema()
        self._caches[db_path] = {}
        self._hydrated_dbs.add(db_path)
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM dispatch_outbox")
                conn.commit()


class SQLiteApprovalList(MutableSequence):
    """Synchronized list of legacy FreezeApprovalResponse records backed by SQLite."""

    def __init__(self, model_cls_loader: Optional[Callable[..., Any]] = None) -> None:
        self._caches: Dict[Path, List[Any]] = {}
        self._hydrated_dbs: Set[Path] = set()
        self._loader = model_cls_loader

    def set_loader(self, fn: Callable[..., Any]) -> None:
        self._loader = fn

    def _active_list(self) -> Tuple[Path, List[Any]]:
        db_path = ensure_schema()
        items = self._caches.setdefault(db_path, [])
        if db_path not in self._hydrated_dbs:
            with _connect(db_path) as conn:
                rows = conn.execute(
                    "SELECT payload_json FROM freeze_approvals ORDER BY id ASC"
                ).fetchall()
            for r in rows:
                data = json.loads(r["payload_json"])
                items.append(self._loader(**data) if self._loader else data)
            self._hydrated_dbs.add(db_path)
        return db_path, items

    def _persist_one(self, db_path: Path, item: Any) -> None:
        payload = item.model_dump() if hasattr(item, "model_dump") else dict(item)
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO freeze_approvals (
                        case_id, account_id, investigator, approved_at, payload_json
                    ) VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        payload["case_id"],
                        payload["account_id"],
                        payload["investigator"],
                        payload["approved_at"],
                        json.dumps(payload, separators=(",", ":")),
                    ),
                )
                conn.commit()

    def __getitem__(self, index: Any) -> Any:
        _, items = self._active_list()
        return items[index]

    def __setitem__(self, index: Any, value: Any) -> None:
        _, items = self._active_list()
        items[index] = value

    def __delitem__(self, index: Any) -> None:
        _, items = self._active_list()
        del items[index]

    def __len__(self) -> int:
        _, items = self._active_list()
        return len(items)

    def insert(self, index: int, value: Any) -> None:
        db_path, items = self._active_list()
        items.insert(index, value)
        self._persist_one(db_path, value)

    def clear(self) -> None:
        db_path = ensure_schema()
        self._caches[db_path] = []
        self._hydrated_dbs.add(db_path)
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM freeze_approvals")
                conn.commit()


class SQLiteAuditPersistence:
    """SQLite persistence helper for ``AuditLog`` records + hash chain blocks."""

    def row_count(self) -> int:
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            row = conn.execute("SELECT COUNT(*) FROM audit_records").fetchone()
        return int(row[0]) if row else 0

    def load_all(self) -> Tuple[Path, List[Dict[str, Any]]]:
        db_path = ensure_schema()
        with _connect(db_path) as conn:
            rows = conn.execute(
                "SELECT * FROM audit_records ORDER BY seq ASC"
            ).fetchall()
        return db_path, [dict(r) for r in rows]

    def append_record_and_block(self, record: Any, block: Any) -> None:
        db_path = ensure_schema()
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO audit_records (
                        log_id, action, actor, case_id, account_id, model_version,
                        timestamp, details_json, block_index, prev_hash, data_digest, block_hash
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        record.log_id,
                        record.action,
                        record.actor,
                        record.case_id,
                        record.account_id,
                        record.model_version,
                        record.timestamp,
                        json.dumps(record.details, separators=(",", ":"), default=str),
                        block.index,
                        block.prev_hash,
                        block.data_digest,
                        block.block_hash,
                    ),
                )
                conn.commit()

    def clear_all(self) -> Path:
        db_path = ensure_schema()
        with _LOCK:
            with _connect(db_path) as conn:
                conn.execute("DELETE FROM audit_records")
                conn.commit()
        return db_path


def get_database_sync_status() -> Dict[str, Any]:
    """Return live row counts and SQLite integrity status across all databases."""
    from kautilya.auth.config import get_auth_db_path, get_auth_dir

    state_db = ensure_schema()
    auth_db = get_auth_db_path()
    freeze_db = Path(
        os.environ.get("KAUTILYA_FREEZE_DB", "").strip()
        or (get_auth_dir() / "kautilya_freeze_requests.sqlite3")
    )

    counts: Dict[str, int] = {}
    integrity = "ok"
    with _connect(state_db) as conn:
        for tbl in (
            "cases",
            "freeze_approvals",
            "signed_reports",
            "dispatch_outbox",
            "audit_records",
        ):
            row = conn.execute(f"SELECT COUNT(*) AS c FROM {tbl}").fetchone()
            counts[tbl] = int(row["c"]) if row else 0
        ic = conn.execute("PRAGMA integrity_check").fetchone()
        if ic and str(ic[0]).lower() != "ok":
            integrity = str(ic[0])

    if auth_db.exists():
        with sqlite3.connect(str(auth_db), timeout=5.0) as aconn:
            try:
                counts["auth_users"] = int(
                    aconn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                )
            except sqlite3.Error:
                counts["auth_users"] = 0
    if freeze_db.exists():
        with sqlite3.connect(str(freeze_db), timeout=5.0) as fconn:
            try:
                counts["freeze_requests"] = int(
                    fconn.execute("SELECT COUNT(*) FROM freeze_requests").fetchone()[0]
                )
            except sqlite3.Error:
                counts["freeze_requests"] = 0

    return {
        "engine": "sqlite3",
        "journal_mode": "WAL",
        "integrity": integrity,
        "databases": {
            "state_db": str(state_db),
            "auth_db": str(auth_db),
            "freeze_requests_db": str(freeze_db),
        },
        "row_counts": counts,
    }


def get_supervisor_command_stats(
    *,
    cases_store: Any,
    signed_store: Any,
    outbox_store: Any,
    audit_log: Any,
    is_viewer: bool = False,
) -> Dict[str, Any]:
    """Compute real SQLite-backed Supervisor command metrics without eager case hydration."""
    from kautilya.auth.config import get_auth_db_path, get_auth_dir

    state_db = ensure_schema()
    auth_db = get_auth_db_path()
    freeze_db = Path(
        os.environ.get("KAUTILYA_FREEZE_DB", "").strip()
        or (get_auth_dir() / "kautilya_freeze_requests.sqlite3")
    )

    cases_total = 0
    cases_solved = 0
    active_holds_count = 0
    total_recoverable_inr = 0
    total_frozen_inr = 0
    known_case_ids: Set[str] = set()

    def _accumulate(
        recoverable: int,
        freeze_balances: Dict[str, int],
        holds_map: Dict[str, Any],
        resolution_status: Any,
        refund_reference: Any,
    ) -> None:
        nonlocal cases_total, cases_solved, active_holds_count, total_recoverable_inr, total_frozen_inr
        cases_total += 1
        total_recoverable_inr += int(recoverable or 0)
        confirmed_holds = {
            aid: h
            for aid, h in holds_map.items()
            if isinstance(h, dict)
            and h.get("bank_confirmation_reference")
            and h.get("status") == "confirmed"
        }
        active_holds_count += len(confirmed_holds)
        total_frozen_inr += sum(
            min(int(bal), int(confirmed_holds[aid].get("confirmed_amount", 0)))
            for aid, bal in freeze_balances.items()
            if aid in confirmed_holds
        )
        if resolution_status == "refunded" and refund_reference:
            cases_solved += 1

    def _accumulate_from_entry(case: Dict[str, Any]) -> None:
        res = case.get("result", {})
        rec_bal = res.get("recovery")
        recoverable = int(getattr(rec_bal, "total_recoverable", 0) or 0)
        freeze_balances = {
            str(it.account_id): int(it.balance)
            for it in res.get("freeze_list", [])
        }
        _accumulate(
            recoverable=recoverable,
            freeze_balances=freeze_balances,
            holds_map=case.get("holds", {}),
            resolution_status=case.get("resolution_status"),
            refund_reference=case.get("refund_reference"),
        )

    # 1. Case, Hold, Recoverable & Frozen metrics from SQLite `cases`
    if isinstance(cases_store, SQLiteCaseStore):
        with _LOCK:
            mem_cache = dict(cases_store._caches.get(state_db, {}))
            mem_versions = dict(cases_store._versions.get(state_db, {}))
        with _connect(state_db) as conn:
            case_rows = conn.execute(
                """
                SELECT case_id, holds_json, summary_json,
                       state_revision, db_version, updated_at
                FROM cases
                ORDER BY created_at ASC
                """
            ).fetchall()
        for r in case_rows:
            cid = str(r["case_id"])
            known_case_ids.add(cid)
            stamp = (
                int(r["state_revision"]),
                int(r["db_version"]),
                str(r["updated_at"]),
            )
            if cid in mem_cache and mem_versions.get(cid) == stamp:
                _accumulate_from_entry(mem_cache[cid])
            elif r["summary_json"]:
                summary = json.loads(r["summary_json"])
                _accumulate(
                    recoverable=int(summary.get("total_recoverable", 0) or 0),
                    freeze_balances=summary.get("freeze_balances") or {},
                    holds_map=_deserialize_holds(r["holds_json"]),
                    resolution_status=summary.get("resolution_status"),
                    refund_reference=summary.get("refund_reference"),
                )
            else:
                _accumulate_from_entry(cases_store[cid])
    else:
        for cid, case in cases_store.items():
            known_case_ids.add(str(cid))
            _accumulate_from_entry(case)

    # 2. Signed PDFs & Nodal Dispatches from SQLite
    signed_letters_count = len(signed_store)
    dispatched_packets_count = (outbox_store.packet_count() if isinstance(outbox_store, SQLiteDispatchOutboxStore)
                                else sum(len(v) for v in outbox_store.values()))

    # 3. Maker-Checker pending queue & solved freeze warrants from `freeze_requests` SQLite
    pending_approvals_count = 0
    pending_requests: List[Dict[str, Any]] = []
    if freeze_db.exists():
        with sqlite3.connect(str(freeze_db), timeout=5.0) as fconn:
            fconn.row_factory = sqlite3.Row
            try:
                rows = fconn.execute(
                    """
                    SELECT id, case_id, status, created_by_name, target_accounts_json,
                           total_held_amount, submitted_at, created_at
                    FROM freeze_requests
                    ORDER BY COALESCE(submitted_at, created_at) DESC
                    """
                ).fetchall()
                now = datetime.now(timezone.utc)
                seen_case_frozen: Set[str] = set()
                for r in rows:
                    st = str(r["status"])
                    accts = json.loads(r["target_accounts_json"] or "[]")
                    if st in ("SUBMITTED", "UNDER_REVIEW"):
                        pending_approvals_count += 1
                        ref_ts = r["submitted_at"] or r["created_at"]
                        age_min: Optional[float] = None
                        try:
                            age_min = max(
                                0.0,
                                (now - datetime.fromisoformat(str(ref_ts))).total_seconds()
                                / 60.0,
                            )
                        except ValueError:
                            age_min = None
                        if len(pending_requests) < 6:
                            pending_requests.append(
                                {
                                    "id": str(r["id"]),
                                    "case_id": str(r["case_id"]),
                                    "status": st,
                                    "created_by_name": "Cyber Officer"
                                    if is_viewer
                                    else str(r["created_by_name"]),
                                    "total_held_amount": int(r["total_held_amount"]),
                                    "account_count": len(accts),
                                    "pending_age_minutes": age_min,
                                    "review_alert_exceeded": bool(
                                        age_min is not None and age_min >= 30.0
                                    ),
                                }
                            )
                    elif st in (
                        "APPROVED",
                        "SIGNING_FAILED",
                        "LETTERS_SIGNED",
                        "DISPATCHED",
                        "HOLD_ACTIVE",
                        "EXTENDED",
                    ):
                        cid = str(r["case_id"])
                        if cid not in seen_case_frozen and cid not in known_case_ids:
                            cases_total += 1
                            seen_case_frozen.add(cid)
            except sqlite3.Error:
                pass

    # 4. Cyber Cell Staff Roster from `kautilya_auth.sqlite3`
    staff_counts = {"total": 0, "supervisors": 0, "investigators": 0, "viewers": 0}
    staff_roster: List[Dict[str, Any]] = []
    if auth_db.exists():
        with sqlite3.connect(str(auth_db), timeout=5.0) as aconn:
            aconn.row_factory = sqlite3.Row
            try:
                urows = aconn.execute(
                    """
                    SELECT username, display_name, badge_id, role, totp_enabled
                    FROM users
                    ORDER BY CASE role WHEN 'supervisor' THEN 0 WHEN 'investigator' THEN 1 ELSE 2 END, id ASC
                    """
                ).fetchall()
                for u in urows:
                    role_val = str(u["role"])
                    staff_counts["total"] += 1
                    if role_val == "supervisor":
                        staff_counts["supervisors"] += 1
                    elif role_val == "investigator":
                        staff_counts["investigators"] += 1
                    else:
                        staff_counts["viewers"] += 1
                    if len(staff_roster) < 12:
                        uname = str(u["username"])
                        staff_roster.append(
                            {
                                "username": f"***{uname[-3:]}" if is_viewer else uname,
                                "display_name": "Cyber Officer"
                                if is_viewer
                                else str(u["display_name"]),
                                "badge_id": "***"
                                if is_viewer
                                else str(u["badge_id"]),
                                "role": role_val,
                                "totp_enabled": bool(u["totp_enabled"]),
                            }
                        )
            except sqlite3.Error:
                pass

    # 5. Audit Chain Integrity
    tampered = audit_log.verify_integrity()
    audit_records_count = len(audit_log.records)

    return {
        "cases_total": cases_total,
        "cases_solved": cases_solved,
        "active_holds_count": active_holds_count,
        "total_recoverable_inr": total_recoverable_inr,
        "total_frozen_inr": total_frozen_inr,
        "pending_approvals_count": pending_approvals_count,
        "signed_letters_count": signed_letters_count,
        "dispatched_packets_count": dispatched_packets_count,
        "audit_records_count": audit_records_count,
        "audit_chain_valid": tampered is None,
        "staff_counts": staff_counts,
        "staff_roster": staff_roster,
        "pending_requests": pending_requests,
        "masked": is_viewer,
    }
