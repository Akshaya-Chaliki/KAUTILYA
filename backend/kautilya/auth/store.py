from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import List, Optional


@dataclass
class UserRecord:
    id: int
    username: str
    display_name: str
    badge_id: str
    role: str
    password_hash: str
    totp_secret_enc: Optional[str]
    totp_enabled: bool
    totp_last_used_step: Optional[int]
    failed_attempts: int
    locked_until: Optional[str]
    created_at: str
    updated_at: str


@dataclass
class PendingTokenRecord:
    jti: str
    user_id: int
    purpose: str
    expires_at: str
    consumed_at: Optional[str]
    qr_issued_at: Optional[str]


@dataclass
class SessionRecord:
    jti: str
    user_id: int
    csrf_token: str
    expires_at: str
    revoked_at: Optional[str]


class AuthStore:
    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @staticmethod
    def _ensure_user_roles(conn: sqlite3.Connection) -> None:
        schema = """CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    display_name TEXT NOT NULL,
                    badge_id TEXT NOT NULL,
                    role TEXT NOT NULL CHECK (role IN ('viewer', 'investigator', 'supervisor', 'admin')),
                    password_hash TEXT NOT NULL,
                    totp_secret_enc TEXT,
                    totp_enabled INTEGER NOT NULL DEFAULT 0,
                    totp_last_used_step INTEGER,
                    failed_attempts INTEGER NOT NULL DEFAULT 0,
                    locked_until TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );"""
        # SQLite cannot widen a CHECK constraint in place. Keep user IDs and
        # the session/token foreign keys while rebuilding the parent table.
        conn.execute("PRAGMA foreign_keys = OFF")
        try:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").fetchone()
            if not existing:
                conn.execute(schema)
            elif "'admin'" not in existing[0]:
                conn.execute(schema.replace("IF NOT EXISTS users", "users_upgrade"))
                columns = [row[1] for row in conn.execute("PRAGMA table_info(users_upgrade)")]
                if set(columns) != {row[1] for row in conn.execute("PRAGMA table_info(users)")}:
                    raise RuntimeError("Unexpected user schema. Migration cancelled.")
                names = ", ".join(columns)
                conn.execute(f"INSERT INTO users_upgrade ({names}) SELECT {names} FROM users")
                conn.execute("DROP TABLE users")
                conn.execute("ALTER TABLE users_upgrade RENAME TO users")
                if conn.execute("PRAGMA foreign_key_check").fetchone():
                    raise RuntimeError("Account migration failed its foreign key check")
            conn.commit()
        finally:
            if conn.in_transaction:
                conn.rollback()
            conn.execute("PRAGMA foreign_keys = ON")

    def _init_schema(self) -> None:
        with self._connect() as conn:
            self._ensure_user_roles(conn)
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS access_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    occurred_at TEXT NOT NULL, actor TEXT NOT NULL, role TEXT NOT NULL,
                    action TEXT NOT NULL, resource TEXT NOT NULL, status INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS request_windows (
                    bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS pending_tokens (
                    jti TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    purpose TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    consumed_at TEXT,
                    qr_issued_at TEXT
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    jti TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    csrf_token TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    revoked_at TEXT
                );
                """
            )

    @staticmethod
    def _row_to_user(row: sqlite3.Row) -> UserRecord:
        return UserRecord(
            id=int(row["id"]),
            username=str(row["username"]),
            display_name=str(row["display_name"]),
            badge_id=str(row["badge_id"]),
            role=str(row["role"]),
            password_hash=str(row["password_hash"]),
            totp_secret_enc=row["totp_secret_enc"],
            totp_enabled=bool(row["totp_enabled"]),
            totp_last_used_step=row["totp_last_used_step"],
            failed_attempts=int(row["failed_attempts"]),
            locked_until=row["locked_until"],
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def create_user(
        self,
        *,
        username: str,
        display_name: str,
        badge_id: str,
        role: str,
        password_hash: str,
        now_iso: str,
    ) -> UserRecord:
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO users (
                    username, display_name, badge_id, role, password_hash,
                    totp_secret_enc, totp_enabled, totp_last_used_step,
                    failed_attempts, locked_until, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, NULL, 0, NULL, 0, NULL, ?, ?)
                """,
                (username, display_name, badge_id, role, password_hash, now_iso, now_iso),
            )
            row = conn.execute(
                "SELECT * FROM users WHERE id = ?", (cur.lastrowid,)
            ).fetchone()
            assert row is not None
            return self._row_to_user(row)

    def get_user_by_username(self, username: str) -> Optional[UserRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE username = ?", (username,)
            ).fetchone()
            return self._row_to_user(row) if row else None

    def get_user_by_id(self, user_id: int) -> Optional[UserRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            return self._row_to_user(row) if row else None

    def list_users(self) -> List[UserRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM users ORDER BY id ASC"
            ).fetchall()
            return [self._row_to_user(r) for r in rows]

    def record_failure(
        self,
        user_id: int,
        *,
        failed_attempts: int,
        locked_until: Optional[str],
        now_iso: str,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE users
                SET failed_attempts = ?, locked_until = ?, updated_at = ?
                WHERE id = ?
                """,
                (failed_attempts, locked_until, now_iso, user_id),
            )

    def clear_failures(self, user_id: int, now_iso: str) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE users
                SET failed_attempts = 0, locked_until = NULL, updated_at = ?
                WHERE id = ?
                """,
                (now_iso, user_id),
            )

    def set_unverified_totp_secret(
        self, user_id: int, secret_enc: str, now_iso: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE users
                SET totp_secret_enc = ?, totp_enabled = 0, totp_last_used_step = NULL, updated_at = ?
                WHERE id = ?
                """,
                (secret_enc, now_iso, user_id),
            )

    def activate_totp(
        self, user_id: int, used_step: int, now_iso: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE users
                SET totp_enabled = 1, totp_last_used_step = ?, failed_attempts = 0,
                    locked_until = NULL, updated_at = ?
                WHERE id = ?
                """,
                (used_step, now_iso, user_id),
            )

    def update_totp_used_step(
        self, user_id: int, used_step: int, now_iso: str
    ) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE users
                SET totp_last_used_step = ?, failed_attempts = 0,
                    locked_until = NULL, updated_at = ?
                WHERE id = ? AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)
                """,
                (used_step, now_iso, user_id, used_step),
            )
            return cur.rowcount == 1

    def reset_totp(self, user_id: int, now_iso: str) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE users
                SET totp_secret_enc = NULL, totp_enabled = 0, totp_last_used_step = NULL,
                    failed_attempts = 0, locked_until = NULL, updated_at = ?
                WHERE id = ?
                """,
                (now_iso, user_id),
            )
            conn.execute(
                "UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE user_id = ?",
                (now_iso, user_id),
            )
            conn.execute(
                "UPDATE pending_tokens SET consumed_at = COALESCE(consumed_at, ?) WHERE user_id = ?",
                (now_iso, user_id),
            )

    def create_pending_token(
        self, *, jti: str, user_id: int, purpose: str, expires_at: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO pending_tokens (jti, user_id, purpose, expires_at, consumed_at, qr_issued_at)
                VALUES (?, ?, ?, ?, NULL, NULL)
                """,
                (jti, user_id, purpose, expires_at),
            )

    def get_pending_token(self, jti: str) -> Optional[PendingTokenRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM pending_tokens WHERE jti = ?", (jti,)
            ).fetchone()
            if not row:
                return None
            return PendingTokenRecord(
                jti=str(row["jti"]),
                user_id=int(row["user_id"]),
                purpose=str(row["purpose"]),
                expires_at=str(row["expires_at"]),
                consumed_at=row["consumed_at"],
                qr_issued_at=row["qr_issued_at"],
            )

    def mark_pending_qr_issued(self, jti: str, now_iso: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE pending_tokens
                SET qr_issued_at = ?
                WHERE jti = ? AND consumed_at IS NULL AND qr_issued_at IS NULL
                """,
                (now_iso, jti),
            )
            return cur.rowcount == 1

    def consume_pending_token(self, jti: str, now_iso: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE pending_tokens
                SET consumed_at = ?
                WHERE jti = ? AND consumed_at IS NULL
                """,
                (now_iso, jti),
            )
            return cur.rowcount == 1

    def create_session(
        self, *, jti: str, user_id: int, csrf_token: str, expires_at: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sessions (jti, user_id, csrf_token, expires_at, revoked_at)
                VALUES (?, ?, ?, ?, NULL)
                """,
                (jti, user_id, csrf_token, expires_at),
            )

    def get_session(self, jti: str) -> Optional[SessionRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM sessions WHERE jti = ?", (jti,)
            ).fetchone()
            if not row:
                return None
            return SessionRecord(
                jti=str(row["jti"]),
                user_id=int(row["user_id"]),
                csrf_token=str(row["csrf_token"]),
                expires_at=str(row["expires_at"]),
                revoked_at=row["revoked_at"],
            )

    def revoke_session(self, jti: str, now_iso: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE jti = ?",
                (now_iso, jti),
            )

    @staticmethod
    def is_future_iso(iso_ts: Optional[str], now: datetime) -> bool:
        if not iso_ts:
            return False
        dt = datetime.fromisoformat(iso_ts)
        return dt > now
