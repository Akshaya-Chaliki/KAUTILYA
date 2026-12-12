"""Tests for side-effect-free, on-demand SQLite case hydration and revision safety."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import List

import pytest

from kautilya.api import main
from kautilya.audit.log import audit_log
from kautilya.db.sqlite_store import (
    SQLiteCaseStore,
    StaleCaseRevisionError,
    get_supervisor_command_stats,
)
from kautilya.ingestion.validator import Account, Transaction


def _sample_inputs():
    accounts = [
        Account(account_id="V1", account_type="victim"),
        Account(account_id="M1", account_type="mule"),
        Account(account_id="M2", account_type="mule"),
        Account(account_id="OFF1", account_type="offramp"),
    ]
    txns = [
        Transaction(txn_id="T1", from_account="V1", to_account="M1", amount=60000, timestamp="2026-12-10T10:00:00", channel="UPI"),
        Transaction(txn_id="T2", from_account="V1", to_account="M2", amount=40000, timestamp="2026-12-10T10:05:00", channel="UPI"),
        Transaction(txn_id="T3", from_account="M1", to_account="OFF1", amount=10000, timestamp="2026-12-10T10:15:00", channel="IMPS"),
    ]
    acct_types = {a.account_id: a.account_type for a in accounts}
    return accounts, txns, acct_types, {"V1"}, {"OFF1"}


def _isolated_dbs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    state_db = tmp_path / "state.sqlite3"
    monkeypatch.setenv("KAUTILYA_STATE_DB", str(state_db))
    monkeypatch.setenv("KAUTILYA_FREEZE_DB", str(tmp_path / "freeze.sqlite3"))
    return state_db


def _counting_store():
    calls: List[str] = []
    store = SQLiteCaseStore()

    def _reconstruct(cid, payload):
        calls.append(cid)
        return main._reconstruct_case_entry(cid, payload)

    store.set_reconstructor(_reconstruct)
    return store, calls


def test_restart_and_open_does_not_duplicate_audit_events(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _isolated_dbs(tmp_path, monkeypatch)
    case_id, created_entry = main._register_loaded_case(*_sample_inputs())
    audit_count_after_create = len(audit_log.records)
    orig_trace = list(created_entry["supervisor"].state.agent_trace)
    orig_summaries = {
        k: v.summary for k, v in created_entry["pre_gate_results"].items()
    }

    restarted, calls = _counting_store()
    assert case_id in restarted
    assert len(restarted) == 1
    assert list(restarted) == [case_id]
    assert calls == []

    loaded = restarted[case_id]
    assert calls == [case_id]
    assert len(audit_log.records) == audit_count_after_create
    assert loaded["supervisor"].state.agent_trace == orig_trace
    assert {k: v.summary for k, v in loaded["pre_gate_results"].items()} == orig_summaries


def test_on_demand_hydration_loads_only_requested_case(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _isolated_dbs(tmp_path, monkeypatch)
    c1, _ = main._register_loaded_case(*_sample_inputs())
    c2, _ = main._register_loaded_case(*_sample_inputs())

    restarted, calls = _counting_store()
    _ = restarted[c2]
    _ = restarted[c2]  # Cache hit at identical DB version
    assert calls == [c2]
    assert c1 in restarted
    assert calls == [c2]


def test_cross_process_revision_refresh_and_stale_write_rejection(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _isolated_dbs(tmp_path, monkeypatch)
    case_id, _ = main._register_loaded_case(*_sample_inputs())
    audit_before = len(audit_log.records)

    proc_a, _ = _counting_store()
    proc_b, calls_b = _counting_store()

    entry_a = proc_a[case_id]
    entry_b = proc_b[case_id]
    assert proc_a.get_revision(case_id) == (0, 1)

    entry_a["approved_accounts"].append("M1")
    new_ver = proc_a.sync(case_id)
    assert new_ver == 2

    # Stale writer in proc_b is blocked instead of silently overwriting proc_a
    entry_b["approved_accounts"].append("M2")
    with pytest.raises(StaleCaseRevisionError):
        proc_b.sync(case_id)

    # Next read in proc_b detects db_version change and reloads cleanly without logging events
    fresh_b = proc_b[case_id]
    assert fresh_b["approved_accounts"] == ["M1"]
    assert len(calls_b) == 2
    assert len(audit_log.records) == audit_before


def test_legacy_row_without_agent_state_restores_without_audit_events(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    state_db = _isolated_dbs(tmp_path, monkeypatch)
    case_id, _ = main._register_loaded_case(*_sample_inputs())

    with sqlite3.connect(str(state_db)) as conn:
        conn.execute(
            "UPDATE cases SET agent_state_json = NULL, summary_json = NULL WHERE case_id = ?",
            (case_id,),
        )
        conn.commit()

    audit_before = len(audit_log.records)
    restarted, _ = _counting_store()
    loaded = restarted[case_id]
    assert len(audit_log.records) == audit_before
    assert loaded["supervisor"].state.status.value == "AWAITING_APPROVAL"
    assert len(loaded["pre_gate_results"]) == 5


def test_explicit_recompute_logs_versioned_audit_event(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _isolated_dbs(tmp_path, monkeypatch)
    case_id, _ = main._register_loaded_case(*_sample_inputs())
    restarted, _ = _counting_store()
    loaded = restarted[case_id]

    before = len(audit_log.records)
    loaded["supervisor"].recompute_until_gate(
        actor="sup_1", reason="policy_update", revision=2
    )
    added = audit_log.records[before:]
    recompute_events = [r for r in added if r.action == "case_analysis_recomputed"]
    assert len(recompute_events) == 1
    assert recompute_events[0].details == {"reason": "policy_update", "revision": 2}
    assert recompute_events[0].actor == "sup_1"


def test_supervisor_stats_skips_hydration_for_uncached_cases(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _isolated_dbs(tmp_path, monkeypatch)
    main._register_loaded_case(*_sample_inputs())

    restarted, calls = _counting_store()
    stats = get_supervisor_command_stats(
        cases_store=restarted,
        signed_store={},
        outbox_store={},
        audit_log=audit_log,
    )
    assert stats["cases_total"] == 1
    assert stats["total_recoverable_inr"] == 90000
    assert calls == []