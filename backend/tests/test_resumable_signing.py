"""Tests for crash-safe, resumable, idempotent per-bank freeze letter signing & dispatch."""

from __future__ import annotations

import hashlib
import sqlite3
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from kautilya.agents.supervisor import Supervisor
from kautilya.api import freeze_request_routes as routes_mod
from kautilya.api.roles import get_current_user, require_csrf, require_supervisor
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import Account, Transaction
from kautilya.pipeline import run_case
from kautilya.recovery import freeze_requests as fr_mod
from kautilya.recovery.freeze_requests import FreezeRequestStatus, FreezeRequestStore


class _TrackingCaseStore(dict):
    def __init__(self, reconstructor):
        super().__init__()
        self._reconstructor = reconstructor
        self.sync_calls: List[str] = []

    def sync(self, case_id: str) -> None:
        self.sync_calls.append(case_id)


def _make_user(username: str, role: str, display_name: str):
    return SimpleNamespace(
        id=1 if username=="inv_1" else 2,
        username=username,
        role=role,
        display_name=display_name,
        badge_id="BADGE-01",
    )


def _build_case(case_id: str, raw: Dict[str, Any] | None = None) -> Dict[str, Any]:
    if raw is None:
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
        victims = {"V1"}
        offramps = {"OFF1"}
    else:
        accounts = raw["accounts"]
        txns = raw["transactions"]
        acct_types = raw["account_types"]
        victims = raw["victims"]
        offramps = raw["offramps"]

    result = run_case(txns, acct_types, victims, offramps)
    nx_graph = build_graph(txns, acct_types, result["features"])
    sup = Supervisor.create_case(case_id, accounts, txns)
    pre_gate = sup.run_until_gate()
    return {
        "owner": [1, "inv_1"],
        "result": result,
        "accounts": accounts,
        "account_types": acct_types,
        "transactions": txns,
        "victims": victims,
        "offramps": offramps,
        "nx_graph": nx_graph,
        "shap_map": {},
        "victim_offramp_paths": [],
        "approved_accounts": [],
        "holds": {},
        "dossier_citations": [],
        "state_revision": 0,
        "supervisor": sup,
        "pre_gate_results": {r.agent_name: r for r in pre_gate},
    }


def _make_client(db_path: Path, cases_store: dict, signed_store: dict, outbox_store: dict, active_user: dict) -> TestClient:
    app = FastAPI()
    app.include_router(
        routes_mod.create_freeze_request_router(
            cases_store,
            signed_store,
            outbox_store,
            store_provider=lambda: FreezeRequestStore(db_path),
        )
    )
    app.dependency_overrides[get_current_user] = lambda: active_user["user"]
    app.dependency_overrides[require_csrf] = lambda: active_user["user"]
    app.dependency_overrides[require_supervisor] = lambda: active_user["user"]
    return TestClient(app)


def _fake_pdf(case_id: str, bank_name: str, seq: int):
    raw_bytes = f"%PDF-1.4\n% {case_id} {bank_name} #{seq}\n%%EOF\n".encode("utf-8")
    return SimpleNamespace(
        report_number=f"KTY-FRL-{seq:04d}-{bank_name.replace(' ', '').upper()[:6]}",
        filename=f"{bank_name.lower().replace(' ', '_')}_{seq}.pdf",
        pdf_bytes=raw_bytes,
        pdf_sha256=hashlib.sha256(raw_bytes).hexdigest(),
        cert_fingerprint="AA:BB:CC:DD",
        signed_by="Supervisor One",
        signed_at_ist="11 Dec 2026, 09:40 IST",
        generated_at_ist="11 Dec 2026, 09:40 IST",
    )


def _patch_banks(monkeypatch: pytest.MonkeyPatch) -> None:
    def _resolve(aid: str, is_viewer: bool = False) -> Dict[str, str]:
        mapping = {
            "M1": {"display_name": "Mule One", "bank_name": "Bank Alpha", "ifsc": "ALPH0001"},
            "M2": {"display_name": "Mule Two", "bank_name": "Bank Beta", "ifsc": "BETA0002"},
        }
        return mapping.get(aid, {"display_name": aid, "bank_name": "Unmapped Institution", "ifsc": ""})

    monkeypatch.setattr(fr_mod, "resolve_entity", _resolve)
    monkeypatch.setattr(routes_mod, "setup_demo_certificate", lambda cert_dir=None: None)


def _create_and_submit(client: TestClient, active_user: dict, case_id: str) -> str:
    active_user["user"] = _make_user("inv_1", "investigator", "Investigator One")
    created = client.post("/freeze-requests", json={"case_id": case_id})
    assert created.status_code == 200, created.text
    req_id = created.json()["id"]
    submitted = client.post(f"/freeze-requests/{req_id}/submit", json={"investigator_note": "Layering confirmed"})
    assert submitted.status_code == 200, submitted.text
    return req_id


def _count_letter_rows(db_path: Path, request_id: str) -> int:
    with sqlite3.connect(str(db_path)) as conn:
        return int(
            conn.execute(
                "SELECT COUNT(*) FROM freeze_request_letters WHERE request_id = ?",
                (request_id,),
            ).fetchone()[0]
        )


def test_signing_failure_restart_and_resume_completes_without_duplicates(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_banks(monkeypatch)
    db_path = tmp_path / "freeze.sqlite3"
    case_id = "case-resume-001"
    cases = _TrackingCaseStore(_build_case)
    cases[case_id] = _build_case(case_id)
    signed: Dict[str, Any] = {}
    outbox: Dict[str, List[Dict[str, Any]]] = {}
    active = {"user": _make_user("inv_1", "investigator", "Investigator One")}
    client = _make_client(db_path, cases, signed, outbox, active)

    req_id = _create_and_submit(client, active, case_id)

    calls: List[str] = []
    should_fail = {"Bank Beta": True}

    def _gen_pdf(*, case_id: str, bank_name: str, **kwargs):
        calls.append(bank_name)
        if should_fail.get(bank_name):
            raise RuntimeError("Simulated PKCS#12 token failure")
        return _fake_pdf(case_id, bank_name, len(calls))

    monkeypatch.setattr(routes_mod, "generate_report_pdf", _gen_pdf)

    # First approval attempt signs Bank Alpha, fails on Bank Beta
    active["user"] = _make_user("sup_1", "supervisor", "Supervisor One")
    resp_fail = client.post(f"/freeze-requests/{req_id}/approve", json={"reason": "Verified"})
    assert resp_fail.status_code == 500
    body_fail = resp_fail.json()
    assert body_fail["retryable"] is True
    assert body_fail["request"]["status"] == FreezeRequestStatus.SIGNING_FAILED.value
    assert body_fail["request"]["signing_progress"]["signed_banks"] == ["Bank Alpha"]
    assert body_fail["request"]["signing_progress"]["pending_banks"] == ["Bank Beta"]
    assert body_fail["request"]["signing_progress"]["failed_bank"] == "Bank Beta"
    assert "lock_pid" not in body_fail["request"]["signing_progress"]
    alpha_report_num = body_fail["request"]["signed_letters"][0]["report_number"]
    assert _count_letter_rows(db_path, req_id) == 1

    # Maker cannot resume own submission (SoD enforced)
    active["user"] = _make_user("inv_1", "investigator", "Investigator One")
    sod_resp = client.post(f"/freeze-requests/{req_id}/resume-signing")
    assert sod_resp.status_code == 403

    # Simulate full server restart with empty in-memory stores pointing to the same SQLite DB
    restarted_cases = _TrackingCaseStore(_build_case)
    restarted_signed: Dict[str, Any] = {}
    restarted_outbox: Dict[str, List[Dict[str, Any]]] = {}
    should_fail["Bank Beta"] = False
    active["user"] = _make_user("sup_1", "supervisor", "Supervisor One")
    restarted_client = _make_client(db_path, restarted_cases, restarted_signed, restarted_outbox, active)

    resp_ok = restarted_client.post(f"/freeze-requests/{req_id}/resume-signing")
    assert resp_ok.status_code == 200, resp_ok.text
    done = resp_ok.json()
    assert done["status"] == FreezeRequestStatus.LETTERS_SIGNED.value
    assert done["signing_progress"]["state"] == "completed"
    assert done["signing_progress"]["signed_banks"] == ["Bank Alpha", "Bank Beta"]
    assert done["signing_progress"]["pending_banks"] == []

    # Bank Alpha was reused rather than regenerated; Bank Beta was signed on retry
    assert calls == ["Bank Alpha", "Bank Beta", "Bank Beta"]
    assert _count_letter_rows(db_path, req_id) == 2
    assert len(done["signed_letters"]) == 2
    by_bank = {lt["bank_name"]: lt for lt in done["signed_letters"]}
    assert by_bank["Bank Alpha"]["report_number"] == alpha_report_num

    # Exactly ONE APPROVED transition exists across the entire history
    approved_events = [e for e in done["events"] if e["new_status"] == "APPROVED"]
    assert len(approved_events) == 1

    # Repeating resume-signing is an idempotent no-op
    resp_repeat = restarted_client.post(f"/freeze-requests/{req_id}/resume-signing")
    assert resp_repeat.status_code == 200
    assert calls == ["Bank Alpha", "Bank Beta", "Bank Beta"]

    # Repeating /approve once signed is rejected with 409
    assert restarted_client.post(f"/freeze-requests/{req_id}/approve").status_code == 409


def test_hard_crash_left_in_approved_state_recovers_via_resume(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_banks(monkeypatch)
    db_path = tmp_path / "freeze_crash.sqlite3"
    case_id = "case-crash-002"
    cases = _TrackingCaseStore(_build_case)
    cases[case_id] = _build_case(case_id)
    active = {"user": _make_user("inv_1", "investigator", "Investigator One")}
    client = _make_client(db_path, cases, {}, {}, active)
    req_id = _create_and_submit(client, active, case_id)

    # Simulate crash immediately after transitioning to APPROVED (0 letters written, stale in_progress)
    store = FreezeRequestStore(db_path)
    store.transition(
        req_id,
        new_status=FreezeRequestStatus.UNDER_REVIEW,
        actor="sup_1",
        actor_name="Supervisor One",
        role="supervisor",
        reason="Review started",
    )
    rec = store.transition(
        req_id,
        new_status=FreezeRequestStatus.APPROVED,
        actor="sup_1",
        actor_name="Supervisor One",
        role="supervisor",
        reason="Approved before crash",
    )
    store.begin_signing(
        req_id,
        snapshot_hash=rec.snapshot_hash or "",
        bank_names=["Bank Alpha", "Bank Beta"],
        actor="sup_1",
    )

    counter = {"n": 0}
    def _gen_pdf(*, case_id: str, bank_name: str, **kwargs):
        counter["n"] += 1
        return _fake_pdf(case_id, bank_name, counter["n"])

    monkeypatch.setattr(routes_mod, "generate_report_pdf", _gen_pdf)
    active["user"] = _make_user("sup_1", "supervisor", "Supervisor One")

    # Direct /approve on APPROVED returns 409 pointing to /resume-signing
    conflict = client.post(f"/freeze-requests/{req_id}/approve")
    assert conflict.status_code == 409
    assert "resume-signing" in conflict.json()["detail"]

    resumed = client.post(f"/freeze-requests/{req_id}/resume-signing")
    assert resumed.status_code == 200, resumed.text
    payload = resumed.json()
    assert payload["status"] == FreezeRequestStatus.LETTERS_SIGNED.value
    assert len(payload["signed_letters"]) == 2
    assert len([e for e in payload["events"] if e["new_status"] == "APPROVED"]) == 1


def test_partial_dispatch_retry_skips_already_dispatched_banks(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_banks(monkeypatch)
    db_path = tmp_path / "freeze_dispatch.sqlite3"
    case_id = "case-dispatch-003"
    cases = _TrackingCaseStore(_build_case)
    cases[case_id] = _build_case(case_id)
    signed: Dict[str, Any] = {}
    outbox: Dict[str, List[Dict[str, Any]]] = {}
    active = {"user": _make_user("inv_1", "investigator", "Investigator One")}
    client = _make_client(db_path, cases, signed, outbox, active)
    req_id = _create_and_submit(client, active, case_id)

    seq = {"n": 0}
    monkeypatch.setattr(
        routes_mod,
        "generate_report_pdf",
        lambda *, case_id, bank_name, **kw: (seq.__setitem__("n", seq["n"] + 1) or _fake_pdf(case_id, bank_name, seq["n"])),
    )

    dispatch_calls: List[str] = []
    fail_beta = {"flag": True}

    def _fake_dispatch(*, case_id: str, bank_name: str, outbox_store: dict, **kw):
        dispatch_calls.append(bank_name)
        if bank_name == "Bank Beta" and fail_beta["flag"]:
            raise RuntimeError("Transient outbox write error")
        rec_obj = {
            "dispatch_id": f"DSP-{len(dispatch_calls)}",
            "bank_name": bank_name,
            "report_number": next(
                v.report_number for k, v in signed.items() if k.startswith(f"{case_id}:") and bank_name.lower().replace(" ", "_") in v.filename
            ),
        }
        outbox_store.setdefault(case_id, []).append(rec_obj)
        return rec_obj

    monkeypatch.setattr(routes_mod, "send_freeze_dispatch", _fake_dispatch)

    active["user"] = _make_user("sup_1", "supervisor", "Supervisor One")
    first = client.post(f"/freeze-requests/{req_id}/approve", json={"auto_dispatch": True})
    assert first.status_code == 500
    fbody = first.json()
    assert fbody["request"]["status"] == FreezeRequestStatus.LETTERS_SIGNED.value
    assert fbody["request"]["dispatch_status"]["state"] == "partial_failure"
    assert fbody["request"]["dispatch_status"]["dispatched_banks"] == ["Bank Alpha"]
    assert fbody["request"]["dispatch_status"]["pending_banks"] == ["Bank Beta"]

    fail_beta["flag"] = False
    retry = client.post(f"/freeze-requests/{req_id}/dispatch", json={"reference": "RETRY-1"})
    assert retry.status_code == 200, retry.text
    rbody = retry.json()
    assert rbody["status"] == FreezeRequestStatus.DISPATCHED.value
    assert rbody["dispatch_status"]["state"] == "completed"
    # Bank Alpha was NOT dispatched a second time
    assert dispatch_calls == ["Bank Alpha", "Bank Beta", "Bank Beta"]
    assert len(outbox[case_id]) == 2
    assert case_id in cases.sync_calls