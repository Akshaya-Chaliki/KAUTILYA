from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import _cases
from kautilya.audit.log import audit_log
from kautilya.nexus.hasher import hash_entity_token, normalize_identifier
from tests.auth_helpers import create_and_login_client

client: TestClient


@pytest.fixture(autouse=True)
def _clean_state():
    global client
    _cases.clear()
    audit_log.clear()
    client = create_and_login_client(role="investigator")
    yield
    _cases.clear()
    audit_log.clear()


def test_hash_entity_token_normalization_and_salt_isolation():
    assert normalize_identifier("phone", "+91-98490 11223") == "9849011223"
    assert normalize_identifier("vpa", " Rohit.Yadav77@PSFB ") == "rohit.yadav77@psfb"

    h1 = hash_entity_token("phone", "+91-9849011223", salt="salt-a")
    h2 = hash_entity_token("phone", "9849011223", salt="salt-a")
    h3 = hash_entity_token("phone", "9849011223", salt="salt-b")
    assert h1 == h2
    assert len(h1) == 64
    assert h1 != h3


def test_nexus_presets_and_federated_scan_detects_cross_state_links():
    presets_resp = client.get("/nexus/presets")
    assert presets_resp.status_code == 200
    pdata = presets_resp.json()
    assert len(pdata["nodes"]) >= 3
    assert set(pdata["default_selected"]) >= {"demo_case", "upi_digital_arrest"}

    scan_resp = client.post(
        "/nexus/scan",
        json={"preset_ids": ["demo_case", "upi_digital_arrest", "upi_vpa_churn"]},
    )
    assert scan_resp.status_code == 200
    data = scan_resp.json()

    assert data["masked"] is False
    assert data["states_count"] == 3
    assert data["shared_entities_count"] >= 3
    assert data["bridge_accounts_count"] >= 3
    assert data["total_linked_exposure"] > 0

    id_types = {m["identifier_type"] for m in data["matches"]}
    assert {"phone", "vpa", "sim_id", "device_id"} & id_types

    cross_edges = [e for e in data["graph_edges"] if e["edge_kind"] == "cross_state_link"]
    assert len(cross_edges) >= 3

    advisory = data["advisory"]
    assert advisory["advisory_id"].startswith("KTY-JIA-2026-")
    assert len(advisory["advisory_hash"]) == 64
    assert "CONFIRMED INTER-STATE SYNDICATE LINK" in advisory["summary_headline"]
    assert "KAUTILYA NEXUS" in advisory["markdown_text"]
    assert len(advisory["linked_state_cases"]) == 3
    assert len(advisory["cross_state_links"]) >= 3
    assert advisory["total_combined_volume"] > 0
    assert "Cases Linked Across State Cyber Cells" in advisory["markdown_text"]

    actions = [r.action for r in audit_log.records]
    assert "nexus_federated_scan" in actions


def test_nexus_scan_requires_at_least_two_states():
    resp = client.post("/nexus/scan", json={"preset_ids": ["demo_case"]})
    assert resp.status_code == 422


def test_nexus_viewer_role_masks_identifiers_and_accounts():
    from kautilya.api.main import _cases
    before = set(_cases)
    viewer_client = create_and_login_client(role="viewer")
    resp = viewer_client.post(
        "/nexus/scan",
        json={"preset_ids": ["demo_case", "upi_digital_arrest"]},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["masked"] is True
    assert set(_cases) == before
    assert data["shared_entities_count"] >= 1
    for m in data["matches"]:
        assert "+91-9849011223" not in m["display_value"]
        assert "rohit.yadav77@psfb" not in m["display_value"]
