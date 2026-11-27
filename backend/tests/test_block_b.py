"""Block B tests: Merkle tree evidence, role-based access, masking."""

import json

import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.api.roles import mask_account, mask_pan, mask_phone
from tests.auth_helpers import create_and_login_client
from kautilya.evidence.merkle import (
    MerkleTree,
    build_merkle_tree,
    generate_qr_data,
    verify_bundle,
)


# ── Merkle tree ──────────────────────────────────────────────────────


def _sample_items(n: int = 5):
    return [{"item_id": f"E{i}", "data": f"evidence_{i}"} for i in range(n)]


class TestMerkleTree:
    def test_build_tree_root_deterministic(self):
        items = _sample_items(5)
        t1 = build_merkle_tree("CASE_01", items)
        t2 = build_merkle_tree("CASE_01", items)
        assert t1.root_hash == t2.root_hash

    def test_build_tree_leaf_count(self):
        items = _sample_items(7)
        tree = build_merkle_tree("CASE_01", items)
        assert len(tree.leaves) == 7
        assert tree.case_id == "CASE_01"

    def test_verify_bundle_ok(self):
        items = _sample_items(5)
        tree = build_merkle_tree("CASE_01", items)
        assert verify_bundle(tree, items) is None

    def test_verify_bundle_detects_tamper(self):
        items = _sample_items(5)
        tree = build_merkle_tree("CASE_01", items)
        tampered = [dict(it) for it in items]
        tampered[2]["data"] = "TAMPERED"
        idx = verify_bundle(tree, tampered)
        assert idx == 2

    def test_verify_bundle_detects_first_tamper(self):
        items = _sample_items(5)
        tree = build_merkle_tree("CASE_01", items)
        tampered = [dict(it) for it in items]
        tampered[0]["data"] = "TAMPERED"
        tampered[3]["data"] = "ALSO_TAMPERED"
        idx = verify_bundle(tree, tampered)
        assert idx == 0  # first tampered item

    def test_proof_valid(self):
        items = _sample_items(8)
        tree = build_merkle_tree("CASE_01", items)
        for i in range(8):
            proof = tree.get_proof(i)
            assert tree.verify_proof(proof)

    def test_proof_invalid_leaf(self):
        items = _sample_items(4)
        tree = build_merkle_tree("CASE_01", items)
        proof = tree.get_proof(1)
        proof.leaf_hash = "0" * 64  # corrupt
        assert not tree.verify_proof(proof)

    def test_empty_items_raises(self):
        with pytest.raises(ValueError, match="empty"):
            build_merkle_tree("CASE_01", [])

    def test_to_dict(self):
        items = _sample_items(3)
        tree = build_merkle_tree("CASE_01", items)
        d = tree.to_dict()
        assert d["case_id"] == "CASE_01"
        assert d["root_hash"] == tree.root_hash
        assert d["leaf_count"] == 3
        assert len(d["leaves"]) == 3

    def test_qr_data_contains_root(self):
        items = _sample_items(4)
        tree = build_merkle_tree("CASE_01", items)
        qr = generate_qr_data(tree)
        payload = json.loads(qr)
        assert payload["root_hash"] == tree.root_hash
        assert payload["case_id"] == "CASE_01"

    def test_single_item_tree(self):
        items = [{"item_id": "ONLY", "data": "singleton"}]
        tree = build_merkle_tree("CASE_01", items)
        assert len(tree.leaves) == 1
        assert verify_bundle(tree, items) is None

    def test_proof_out_of_range(self):
        items = _sample_items(3)
        tree = build_merkle_tree("CASE_01", items)
        with pytest.raises(IndexError):
            tree.get_proof(5)


# ── Roles & access control ──────────────────────────────────────────

@pytest.fixture()
def sup_client():
    return create_and_login_client(role="supervisor")


@pytest.fixture()
def case_id(sup_client) -> str:
    r = sup_client.post("/cases/demo/load")
    return r.json()["case_id"]


class TestRoles:
    def test_supervisor_can_approve(self, sup_client, case_id):
        r = sup_client.post(
            "/freeze/approve",
            json={"case_id": case_id, "account_id": "Z", "investigator": "sup1"},
        )
        assert r.status_code == 200

    def test_investigator_gets_403(self, case_id):
        inv = create_and_login_client(role="investigator")
        r = inv.post(
            "/freeze/approve",
            json={"case_id": case_id, "account_id": "Z", "investigator": "inv1"},
        )
        assert r.status_code == 403

    def test_viewer_gets_403(self, case_id):
        viewer = create_and_login_client(role="viewer")
        r = viewer.post(
            "/freeze/approve",
            json={"case_id": case_id, "account_id": "Z", "investigator": "v1"},
        )
        assert r.status_code == 403

    def test_unauthenticated_gets_401(self, case_id):
        anon = TestClient(app)
        r = anon.post(
            "/freeze/approve",
            json={"case_id": case_id, "account_id": "Z", "investigator": "anon"},
        )
        assert r.status_code == 401

    def test_spoofed_role_header_ignored_for_viewer(self, case_id):
        viewer = create_and_login_client(role="viewer")
        r = viewer.post(
            "/freeze/approve",
            json={"case_id": case_id, "account_id": "Z", "investigator": "x"},
            headers={"X-Kautilya-Role": "supervisor"},
        )
        assert r.status_code == 403


class TestGetRole:
    def test_session_role_comes_from_authenticated_user(self):
        for rname in ("viewer", "investigator", "supervisor"):
            c = create_and_login_client(role=rname)
            me = c.get("/auth/me", headers={"X-Kautilya-Role": "supervisor"})
            assert me.status_code == 200
            assert me.json()["role"] == rname


# ── Masking ──────────────────────────────────────────────────────────


class TestMasking:
    def test_mask_account_long(self):
        assert mask_account("1234567890") == "******7890"

    def test_mask_account_short(self):
        assert mask_account("AB") == "**"

    def test_mask_account_exact_4(self):
        assert mask_account("ABCD") == "****"

    def test_mask_account_5(self):
        assert mask_account("ABCDE") == "*BCDE"

    def test_mask_phone(self):
        assert mask_phone("+919876543210") == "*********3210"

    def test_mask_phone_none(self):
        assert mask_phone(None) is None

    def test_mask_phone_short(self):
        assert mask_phone("123") == "***"

    def test_mask_pan_valid(self):
        assert mask_pan("ABCDE1234F") == "XXXXX1234X"

    def test_mask_pan_none(self):
        assert mask_pan(None) is None

    def test_mask_pan_invalid(self):
        assert mask_pan("SHORT") == "*****"
