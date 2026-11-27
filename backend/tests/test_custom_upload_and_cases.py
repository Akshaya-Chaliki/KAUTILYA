"""Tests for custom case ingestion, preset test-case catalog, and synthetic generator routes."""

from __future__ import annotations

import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.ingestion.extractor import SAMPLE_COMPLAINT_1_DIGITAL_ARREST
from tests.auth_helpers import create_and_login_client

client: TestClient


@pytest.fixture(autouse=True)
def _login_client():
    global client
    client = create_and_login_client(role="supervisor")
    yield

_SAMPLE_DIR = Path(__file__).resolve().parents[2] / "data" / "sample"


def test_list_presets_includes_demo_generated_and_pdf() -> None:
    res = client.get("/cases/presets")
    assert res.status_code == 200
    presets = res.json()["presets"]
    ids = {p["preset_id"] for p in presets}

    assert "demo_case" in ids
    assert "pdf_clean_statement" in ids
    assert "pdf_noisy_complaint" in ids
    for expected in (
        "layering_syndicate",
        "circular_wash_ring",
        "fan_in_aggregator",
        "smurfing_structuring",
        "dormant_burst",
        "upi_collect_extortion",
        "upi_digital_arrest",
        "upi_vpa_churn",
    ):
        assert expected in ids


def test_load_all_presets_and_verify_pipeline_outputs() -> None:
    presets = client.get("/cases/presets").json()["presets"]
    assert len(presets) >= 11

    for p in presets:
        pid = p["preset_id"]
        load_res = client.post(f"/cases/presets/{pid}/load")
        assert load_res.status_code == 200, (pid, load_res.text)
        body = load_res.json()
        cid = body["case_id"]
        assert body["num_transactions"] > 0
        assert body["num_accounts"] >= 2

        g_res = client.get(f"/cases/{cid}/graph")
        assert g_res.status_code == 200
        a_res = client.get(f"/cases/{cid}/alerts")
        assert a_res.status_code == 200

        if pid == "pdf_noisy_complaint":
            # Noisy PDF contains malformed lines + Digital Arrest FIR
            assert len(body["parse_errors"]) >= 2
            assert body["extracted_complaint"] is not None
            assert len(body["extracted_complaint"]["amounts"]) >= 1


def test_get_preset_files_returns_raw_bundle() -> None:
    res = client.get("/cases/presets/layering_syndicate/files")
    assert res.status_code == 200
    body = res.json()
    assert "account_id,account_type" in body["accounts_csv"]
    assert "txn_id,from_account,to_account" in body["transactions_csv"]


def test_upload_custom_transactions_csv_infers_roles() -> None:
    txns_csv = "\n".join(
        [
            "txn_id,from_account,to_account,amount,timestamp,channel",
            "CT01,VIC_1,MULE_A,500000,2025-02-12T10:00:00,UPI",
            "CT02,VIC_2,MULE_B,400000,2025-02-12T10:05:00,UPI",
            "CT03,MULE_A,COL_HUB,450000,2025-02-12T10:20:00,IMPS",
            "CT04,MULE_B,COL_HUB,350000,2025-02-12T10:25:00,IMPS",
            "CT05,COL_HUB,OFFRAMP_CRYPTO,500000,2025-02-12T11:00:00,RTGS",
        ]
    )
    res = client.post(
        "/cases/upload",
        json={
            "case_name": "Custom Inferred Ring",
            "transactions_csv_text": txns_csv,
            "auto_generate_accounts": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["account_types_inferred"] is True
    assert body["num_transactions"] == 5
    assert body["num_accounts"] == 6
    assert body["recoverable_amount"] == 400000  # 50k + 50k + 300k
    assert body["top_collector"] == "COL_HUB"

    freeze_res = client.get(f"/cases/{body['case_id']}/freeze-list")
    assert freeze_res.status_code == 200
    assert freeze_res.json()["total_recoverable"] == 400000


def test_upload_custom_csv_with_malformed_row_reports_error() -> None:
    txns_csv = "\n".join(
        [
            "txn_id,from_account,to_account,amount,timestamp,channel",
            "TX1,V1,M1,250000,2025-02-12T10:00:00,UPI",
            "TX_BAD,V1,M1,NOT_A_NUMBER,2025-02-12T10:05:00,UPI",
            "TX2,M1,Z,200000,2025-02-12T10:15:00,IMPS",
        ]
    )
    res = client.post(
        "/cases/upload",
        json={"case_name": "Partial CSV", "transactions_csv_text": txns_csv},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["num_transactions"] == 2
    assert len(body["parse_errors"]) >= 1


def test_upload_statement_pdf_base64_matches_demo_invariants() -> None:
    pdf_bytes = (_SAMPLE_DIR / "statement_demo.pdf").read_bytes()
    accounts_csv = (_SAMPLE_DIR / "accounts.csv").read_text(encoding="utf-8")
    b64 = base64.b64encode(pdf_bytes).decode("ascii")

    res = client.post(
        "/cases/upload",
        json={
            "case_name": "Uploaded Statement PDF",
            "accounts_csv_text": accounts_csv,
            "statement_pdf_base64": f"data:application/pdf;base64,{b64}",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["num_transactions"] == 14
    assert body["recoverable_amount"] == 1_300_000
    assert body["top_collector"] == "Z"


def test_upload_complaint_only_builds_case() -> None:
    res = client.post(
        "/cases/upload",
        json={
            "case_name": "Complaint Only Case",
            "complaint_text": SAMPLE_COMPLAINT_1_DIGITAL_ARREST,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["num_transactions"] >= 1
    assert body["extracted_complaint"] is not None
    assert len(body["extracted_complaint"]["amounts"]) >= 1


def test_upload_empty_payload_returns_422() -> None:
    res = client.post("/cases/upload", json={"case_name": "Empty"})
    assert res.status_code == 422


def test_generate_synthetic_cases_all_10_typologies() -> None:
    typologies = [
        "layering",
        "circular",
        "fan_in_out",
        "structuring",
        "dormant_activation",
        "upi_collect_scam",
        "upi_digital_arrest",
        "upi_mule_vpa_churn",
        "upi_qr_swap",
        "upi_refund_fraud",
    ]
    for idx, typ in enumerate(typologies):
        res = client.post(
            "/cases/generate",
            json={
                "typology": typ,
                "seed": 3000 + idx,
                "load_immediately": idx < 3,
                "include_complaint": True,
            },
        )
        assert res.status_code == 200, (typ, res.text)
        body = res.json()
        assert body["typology"] == typ
        assert "account_id,account_type" in body["accounts_csv"]
        assert "txn_id,from_account,to_account" in body["transactions_csv"]
        if idx < 3:
            assert body["loaded_case"] is not None
            assert body["loaded_case"]["num_transactions"] > 0


def test_upload_data_quality_flags_duplicates_missing_timestamp_unknown_acct_and_balance() -> None:
    accounts_csv = "\n".join(
        [
            "account_id,account_type",
            "V1,victim",
            "M1,mule",
            "Z,control",
            "OFFRAMP,offramp",
        ]
    )
    txns_csv = "\n".join(
        [
            "txn_id,from_account,to_account,amount,timestamp,channel",
            "TX1,V1,M1,500000,2025-02-12T10:00:00,UPI",
            "TX1,V1,M1,500000,2025-02-12T10:00:00,UPI",  # duplicate txn_id
            "TX_NO_TS,M1,Z,100000,,IMPS",                 # missing timestamp
            "TX2,M1,UNKN_99,300000,2025-02-12T10:20:00,IMPS",  # unrecognized account
            "TX3,Z,OFFRAMP,200000,2025-02-12T11:00:00,RTGS",   # inconsistent Z balance (0 in -> 200k out)
        ]
    )
    res = client.post(
        "/cases/upload",
        json={
            "case_name": "Data Quality Stress Case",
            "accounts_csv_text": accounts_csv,
            "transactions_csv_text": txns_csv,
            "auto_generate_accounts": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["duplicates_removed"] == 1
    assert body["duplicate_txn_ids"] == ["TX1"]
    assert body["unrecognized_accounts"] == ["UNKN_99"]
    assert any("timestamp" in err["reason"].lower() for err in body["parse_errors"])
    assert body["conservation_check"] is not None
    assert body["conservation_check"]["conserved"] is False
    assert body["conservation_check"]["discrepancy"] != 0


def test_upload_rejects_unsupported_non_pdf_payload() -> None:
    bad_b64 = base64.b64encode(b"PK\x03\x04NOT_A_PDF_XLSX").decode("ascii")
    res = client.post(
        "/cases/upload",
        json={
            "case_name": "Bad Format",
            "statement_pdf_base64": f"data:application/pdf;base64,{bad_b64}",
        },
    )
    assert res.status_code == 422
    assert "Unsupported file format" in res.json()["detail"]
