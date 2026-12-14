"""Tests verifying SQLite persistence and cross-restart synchronization."""

from __future__ import annotations

from kautilya.api.main import (
    _approvals,
    _cases,
    _dispatch_outbox,
    _signed_reports,
)
from kautilya.audit.log import audit_log
from kautilya.reports.setup_cert import setup_demo_certificate
from tests.auth_helpers import create_and_login_client, approve_via_maker_checker, confirm_test_bank_hold


def test_sqlite_persists_and_rehydrates_full_case_across_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("KAUTILYA_CERT_DIR", str(tmp_path))
    monkeypatch.setattr("kautilya.reports.signing.DEFAULT_CERT_DIR", tmp_path)
    setup_demo_certificate(cert_dir=tmp_path, passphrase="sync-passphrase-123", force=True)
    monkeypatch.setenv("KAUTILYA_CERT_PASSPHRASE", "sync-passphrase-123")

    sup_client = create_and_login_client(role="supervisor")

    # 1. Load canonical demo case (persisted to SQLite `cases` table)
    load_resp = sup_client.post("/cases/demo/load")
    assert load_resp.status_code == 200
    case_id = load_resp.json()["case_id"]

    # 2. Pick the first bank target & approve its freeze hold (persists hold + approval + audit record)
    outbox_init = sup_client.get(f"/cases/{case_id}/dispatch/outbox").json()
    first_target = outbox_init["targets"][0]
    bank_name = first_target["bank_name"]
    acct_id = first_target["account_ids"][0]

    apr_resp = approve_via_maker_checker(sup_client, case_id, [acct_id])
    assert apr_resp.status_code == 200

    # 3. Sign a freeze letter PDF & dispatch to local outbox
    sign_resp = sup_client.post(
        f"/cases/{case_id}/reports/sign",
        json={
            "report_type": "freeze_letter",
            "bank_name": bank_name,
            "actor": "SP. Verma",
        },
    )
    assert sign_resp.status_code == 200
    report_number = sign_resp.json()["report_number"]

    disp_resp = sup_client.post(
        f"/cases/{case_id}/dispatch/send",
        json={
            "bank_name": bank_name,
            "actor": "SP. Verma",
            "mode": "local_outbox",
            "note": "Urgent SQLite sync test",
        },
    )
    assert disp_resp.status_code == 200, disp_resp.text

    # Verify /db/status reports live counts & integrity
    db_status = sup_client.get("/db/status")
    assert db_status.status_code == 200
    status_json = db_status.json()
    assert status_json["engine"] == "sqlite3"
    assert status_json["journal_mode"] == "WAL"
    assert status_json["integrity"] == "ok"
    assert status_json["row_counts"]["cases"] == 1
    assert status_json["row_counts"]["freeze_approvals"] == 0  # retired legacy store
    assert status_json["row_counts"]["signed_reports"] >= 1
    assert status_json["row_counts"]["dispatch_outbox"] == 1
    assert status_json["row_counts"]["audit_records"] >= 3

    before_audit_count = len(audit_log.records)

    # 4. Simulate full server restart by wiping ALL in-memory caches
    _cases._caches.clear()
    _cases._versions.clear()
    _approvals._caches.clear()
    _approvals._hydrated_dbs.clear()
    _signed_reports._caches.clear()
    _signed_reports._hydrated_dbs.clear()
    _dispatch_outbox._caches.clear()
    _dispatch_outbox._hydrated_dbs.clear()
    audit_log._loaded_db = None
    audit_log._records = []

    assert len(_signed_reports) >= 1
    assert len(_dispatch_outbox) == 1
    assert _dispatch_outbox.packet_count() == 1
    for store in (_signed_reports, _dispatch_outbox):
        assert all(value is None for cache in store._caches.values() for value in cache.values())

    # 5. Re-query API: case, graph invariants, freeze list, signed PDF, outbox & audit chain all rehydrate seamlessly!
    graph_resp = sup_client.get(f"/cases/{case_id}/graph")
    assert graph_resp.status_code == 200
    g = graph_resp.json()
    assert _cases[case_id]["demo_mail_case"] is True
    assert len(g["nodes"]) == 13
    assert len(g["edges"]) == 14
    assert g["top_collector"] == "Z"

    freeze_resp = sup_client.get(f"/cases/{case_id}/freeze-list")
    assert freeze_resp.status_code == 200
    fl = freeze_resp.json()
    assert acct_id in fl["approved_accounts"]
    assert fl["total_recoverable"] == 1_300_000

    signed_dl = sup_client.get(f"/cases/{case_id}/reports/signed/{report_number}")
    assert signed_dl.status_code == 200
    assert signed_dl.headers["x-report-signed"] == "true"

    outbox_resp = sup_client.get(f"/cases/{case_id}/dispatch/outbox")
    assert outbox_resp.status_code == 200
    assert len(outbox_resp.json()["dispatches"]) == 1

    verify_resp = sup_client.get("/audit/verify")
    assert verify_resp.status_code == 200
    assert verify_resp.json()["valid"] is True
    assert verify_resp.json()["total_records"] >= before_audit_count

    # 6. Verify Supervisor Command Stats endpoint reflects real SQLite counts across restarts
    stats_resp = sup_client.get("/supervisor/stats")
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["cases_total"] == 1
    assert stats["cases_solved"] == 0
    assert stats["total_frozen_inr"] == 0
    assert stats["staff_counts"]["supervisors"] >= 1
    assert stats["audit_chain_valid"] is True

    # 7. Single-click unified approve-all completes remaining accounts + PKCS#7 signing + dispatch
    unified_resp = sup_client.post(f"/cases/{case_id}/freeze/approve-all", json={})
    assert unified_resp.status_code == 410

    # 8. Legacy/evicted Maker-Checker FreezeRequest auto-rehydrates from sealed snapshot cleanly
    inv_client = create_and_login_client(role="investigator")
    case2_id = inv_client.post("/cases/demo/load").json()["case_id"]
    draft = inv_client.post(
        "/freeze-requests",
        json={
            "case_id": case2_id,
            "investigator_note": "Snapshot rehydration check",
            "checklist": {
                "conservation_passed": True,
                "evidence_verified": True,
                "legal_basis_attached": True,
            },
        },
    ).json()
    sub = inv_client.post(f"/freeze-requests/{draft['id']}/submit", json={})
    assert sub.status_code == 200

    # Evict case2 from _cases entirely (simulating pre-SQLite FreezeRequest row)
    del _cases[case2_id]
    assert case2_id not in _cases

    assert sup_client.post(f"/freeze-requests/{draft['id']}/start-review").status_code == 200
    apr_evicted = sup_client.post(
        f"/freeze-requests/{draft['id']}/approve",
        json={"reason": "Verify rehydration from snapshot", "auto_dispatch": True},
    )
    assert apr_evicted.status_code == 200, apr_evicted.text
    assert apr_evicted.json()["status"] == "DISPATCHED"
    assert case2_id in _cases
