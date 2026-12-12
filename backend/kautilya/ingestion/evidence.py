"""Persist original intake bytes independently of parser temporary files."""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Dict

from kautilya.db.sqlite_store import _connect, ensure_schema


def archive_sources(case_id: str, sources: Dict[str, bytes]) -> None:
    with _connect(ensure_schema()) as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS source_documents (
            case_id TEXT NOT NULL, filename TEXT NOT NULL, sha256 TEXT NOT NULL,
            content BLOB NOT NULL, created_at TEXT NOT NULL,
            PRIMARY KEY(case_id, filename))""")
        for filename, content in sources.items():
            conn.execute(
                "INSERT INTO source_documents VALUES (?, ?, ?, ?, ?)",
                (case_id, filename, hashlib.sha256(content).hexdigest(), content,
                 datetime.now(timezone.utc).isoformat()),
            )


def list_sources(case_id: str) -> list[dict]:
    with _connect(ensure_schema()) as conn:
        exists = conn.execute("SELECT 1 FROM sqlite_master WHERE name='source_documents'").fetchone()
        if not exists:
            return []
        return [dict(row) for row in conn.execute(
            "SELECT filename, sha256, length(content) AS size_bytes, created_at FROM source_documents WHERE case_id=? ORDER BY filename",
            (case_id,),
        )]


def read_source(case_id: str, filename: str) -> bytes | None:
    if filename not in {row['filename'] for row in list_sources(case_id)}:
        return None
    with _connect(ensure_schema()) as conn:
        row = conn.execute("SELECT content, sha256 FROM source_documents WHERE case_id=? AND filename=?", (case_id, filename)).fetchone()
        content = bytes(row['content'])
        if hashlib.sha256(content).hexdigest() != row['sha256']:
            raise ValueError("Source evidence failed its SHA-256 integrity check")
        return content
