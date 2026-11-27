"""Shared fixtures for Kautilya test suite.

Defines the demo-case data inline (same values as make_demo_case.py)
and writes sample CSVs so the API can load them.
"""

from __future__ import annotations

import csv
import secrets
from pathlib import Path

import pytest
from cryptography.fernet import Fernet

from kautilya.auth.service import _cached_auth_service
from kautilya.ingestion.validator import Transaction

FIXED_DATE = "2024-01-15"

RAW_ACCOUNTS: list[tuple[str, str]] = [
    ("V1", "victim"), ("V2", "victim"), ("V3", "victim"),
    ("V4", "victim"), ("V5", "victim"),
    ("A1", "mule"), ("A2", "mule"), ("A3", "mule"), ("A4", "mule"),
    ("CO_X", "company"), ("CO_Y", "company"),
    ("Z", "control"),
    ("OFFRAMP", "offramp"),
]

RAW_TXNS: list[tuple[str, str, str, int, str, str]] = [
    ("T01", "V1",  "A1",      800_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T02", "V2",  "A1",      750_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T03", "V3",  "A2",      600_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T04", "V4",  "A3",      550_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T05", "V5",  "A4",      400_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T06", "A1",  "CO_X",  1_000_000, f"{FIXED_DATE}T10:40:00", "NEFT"),
    ("T07", "A1",  "CO_Y",    500_000, f"{FIXED_DATE}T10:40:00", "NEFT"),
    ("T08", "A2",  "CO_X",    500_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T09", "A2",  "Z",       100_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T10", "A3",  "CO_Y",    500_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T11", "A4",  "CO_Y",    350_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T12", "CO_X", "Z",    1_200_000, f"{FIXED_DATE}T14:00:00", "RTGS"),
    ("T13", "CO_Y", "Z",      950_000, f"{FIXED_DATE}T14:00:00", "RTGS"),
    ("T14", "Z",  "OFFRAMP", 1_800_000, f"{FIXED_DATE}T16:30:00", "RTGS"),
]


# ── Session fixture: write CSVs for the API ─────────────────────────


@pytest.fixture(scope="session", autouse=True)
def _ensure_sample_csvs() -> None:
    """Guarantee that ``data/sample/*.csv`` exist before any test runs."""
    sample_dir = Path(__file__).resolve().parent.parent.parent / "data" / "sample"
    sample_dir.mkdir(parents=True, exist_ok=True)

    with open(sample_dir / "accounts.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["account_id", "account_type"])
        w.writerows(RAW_ACCOUNTS)

    with open(sample_dir / "transactions.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["txn_id", "from_account", "to_account",
                     "amount", "timestamp", "channel"])
        w.writerows(RAW_TXNS)


@pytest.fixture(autouse=True)
def _isolated_auth_env(tmp_path_factory, monkeypatch):
    auth_dir = tmp_path_factory.mktemp("auth_store")
    monkeypatch.setenv("KAUTILYA_AUTH_DIR", str(auth_dir))
    monkeypatch.setenv("KAUTILYA_AUTH_DB", str(auth_dir / "auth.sqlite3"))
    monkeypatch.setenv("KAUTILYA_TOTP_KEY", Fernet.generate_key().decode("utf-8"))
    monkeypatch.setenv("KAUTILYA_JWT_SECRET", secrets.token_urlsafe(48))
    _cached_auth_service.cache_clear()
    yield
    _cached_auth_service.cache_clear()


# ── Reusable fixtures ───────────────────────────────────────────────


@pytest.fixture()
def demo_transactions() -> list[Transaction]:
    """Return the 14 demo-case transactions as validated models."""
    return [
        Transaction(
            txn_id=r[0], from_account=r[1], to_account=r[2],
            amount=r[3], timestamp=r[4], channel=r[5],
        )
        for r in RAW_TXNS
    ]


@pytest.fixture()
def account_types() -> dict[str, str]:
    return {r[0]: r[1] for r in RAW_ACCOUNTS}


@pytest.fixture()
def victims() -> set[str]:
    return {r[0] for r in RAW_ACCOUNTS if r[1] == "victim"}


@pytest.fixture()
def offramps() -> set[str]:
    return {r[0] for r in RAW_ACCOUNTS if r[1] == "offramp"}
