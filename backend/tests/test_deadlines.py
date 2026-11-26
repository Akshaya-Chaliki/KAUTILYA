from __future__ import annotations

from datetime import date, timedelta
import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.audit.log import audit_log
from kautilya.recovery.deadlines import (
    STATUS_ACTIVE,
    STATUS_COVERED,
    STATUS_EXPIRED,
    STATUS_EXTENDED,
    STATUS_NOTICE_DUE,
    evaluate_hold_deadline,
)


def test_hold_deadline_all_boundary_dates() -> None:
    start = date(2026, 1, 1)

    d0 = evaluate_hold_deadline("Z", start, as_of=start)
    assert d0.status == STATUS_ACTIVE
    assert d0.days_remaining == 90
    assert d0.days_to_notice == 75
    assert d0.expiry_date == "2026-04-01"
    assert d0.sho_notice_due_date == "2026-03-17"

    d74 = evaluate_hold_deadline("Z", start, as_of=start + timedelta(days=74))
    assert d74.status == STATUS_ACTIVE
    assert d74.days_remaining == 16
    assert d74.days_to_notice == 1

    d75 = evaluate_hold_deadline("Z", start, as_of=start + timedelta(days=75))
    assert d75.status == STATUS_NOTICE_DUE
    assert d75.days_remaining == 15
    assert d75.days_to_notice == 0

    d89 = evaluate_hold_deadline("Z", start, as_of=start + timedelta(days=89))
    assert d89.status == STATUS_NOTICE_DUE
    assert d89.days_remaining == 1

    d90 = evaluate_hold_deadline("Z", start, as_of=start + timedelta(days=90))
    assert d90.status == STATUS_EXPIRED
    assert d90.days_remaining == 0

    d91 = evaluate_hold_deadline("Z", start, as_of=start + timedelta(days=91))
    assert d91.status == STATUS_EXPIRED
    assert d91.days_remaining == -1


def test_hold_extension_and_legal_direction_boundaries() -> None:
    start = date(2026, 1, 1)

    ext164 = evaluate_hold_deadline(
        "CO_Y", start, as_of=start + timedelta(days=164), extension_days=90
    )
    assert ext164.status == STATUS_EXTENDED
    assert ext164.days_remaining == 16
    assert ext164.days_to_notice == 1

    ext165 = evaluate_hold_deadline(
        "CO_Y", start, as_of=start + timedelta(days=165), extension_days=90
    )
    assert ext165.status == STATUS_NOTICE_DUE
    assert ext165.days_remaining == 15

    ext179 = evaluate_hold_deadline(
        "CO_Y", start, as_of=start + timedelta(days=179), extension_days=90
    )
    assert ext179.status == STATUS_NOTICE_DUE
    assert ext179.days_remaining == 1

    ext180 = evaluate_hold_deadline(
        "CO_Y", start, as_of=start + timedelta(days=180), extension_days=90
    )
    assert ext180.status == STATUS_EXPIRED
    assert ext180.days_remaining == 0

    covered = evaluate_hold_deadline(
        "CO_Y",
        start,
        as_of=start + timedelta(days=200),
        covered_by_legal_direction=True,
        legal_direction_ref="Court Order #102/2026",
    )
    assert covered.status == STATUS_COVERED
    assert covered.legal_direction_ref == "Court Order #102/2026"

    with pytest.raises(ValueError):
        evaluate_hold_deadline("Z", start, as_of=start, extension_days=91)


def test_hold_deadline_api_endpoints_rbac_and_audit() -> None:
    audit_log.clear()
    client = TestClient(app)
    load_resp = client.post("/cases/demo/load")
    assert load_resp.status_code == 200
    case_id = load_resp.json()["case_id"]

    app_resp = client.post(
        "/freeze/approve",
        json={"case_id": case_id, "account_id": "Z", "investigator": "Sup_A"},
        headers={"X-Kautilya-Role": "supervisor"},
    )
    assert app_resp.status_code == 200
    start_str = app_resp.json()["approved_at"][:10]
    start_d = date.fromisoformat(start_str)

    fl_day75 = client.get(
        f"/cases/{case_id}/freeze-list?as_of={(start_d + timedelta(days=75)).isoformat()}",
        headers={"X-Kautilya-Role": "supervisor"},
    )
    assert fl_day75.status_code == 200
    holds = fl_day75.json()["holds"]
    assert len(holds) == 1
    assert holds[0]["account_id"] == "Z"
    assert holds[0]["status"] == STATUS_NOTICE_DUE

    viewer_fl = client.get(
        f"/cases/{case_id}/freeze-list",
        headers={"X-Kautilya-Role": "viewer"},
    )
    assert viewer_fl.status_code == 200
    assert viewer_fl.json()["holds"][0]["account_id"] == "*"

    inv_ext = client.post(
        f"/cases/{case_id}/holds/Z/extend",
        json={"extension_days": 90, "actor": "Inv_B"},
        headers={"X-Kautilya-Role": "investigator"},
    )
    assert inv_ext.status_code == 403

    before = len(audit_log.records)
    sup_ext = client.post(
        f"/cases/{case_id}/holds/Z/extend",
        json={
            "extension_days": 90,
            "actor": "Sup_A",
            "as_of": (start_d + timedelta(days=80)).isoformat(),
        },
        headers={"X-Kautilya-Role": "supervisor"},
    )
    assert sup_ext.status_code == 200
    assert sup_ext.json()["status"] == STATUS_EXTENDED
    assert len(audit_log.records) == before + 1

    sup_cov = client.post(
        f"/cases/{case_id}/holds/Z/legal-direction",
        json={"reference": "BNSS Sec 106 Order #44", "actor": "Sup_A"},
        headers={"X-Kautilya-Role": "supervisor"},
    )
    assert sup_cov.status_code == 200
    assert sup_cov.json()["status"] == STATUS_COVERED
    assert audit_log.verify_integrity() is None
