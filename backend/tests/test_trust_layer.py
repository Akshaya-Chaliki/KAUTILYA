"""Tests for Trust Layer: SHA-256 hash chain, audit log, feedback store, and retrain guard."""

from datetime import datetime, timezone
import numpy as np
import pytest
from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.audit.log import AuditLog, audit_log
from kautilya.evidence.hash_chain import EvidenceHashChain
from kautilya.feedback.store import FeedbackStore
from kautilya.scoring.retrain import (
    ModelRegressionError,
    evaluate_metrics,
    retrain_model_pipeline,
)


# ── Hash Chain & Tamper Detection ─────────────────────────────────────────


def test_hash_chain_integrity():
    """Hash chain must compute H_i = SHA256(H_{i-1} + digest(e_i) + t_i) and verify cleanly."""
    chain = EvidenceHashChain()
    chain.append({"event": "case_created", "case_id": "CASE_001"})
    chain.append({"event": "alert_generated", "account_id": "A1", "risk": 96.1})
    chain.append({"event": "freeze_recommended", "account_id": "Z", "amount": 1_800_000})

    assert len(chain) == 3
    # Chain must verify cleanly
    assert chain.verify() is None

    # Verify link property: block 1 prev_hash == block 0 block_hash
    assert chain.blocks[1].prev_hash == chain.blocks[0].block_hash
    assert chain.blocks[2].prev_hash == chain.blocks[1].block_hash


def test_hash_chain_tamper_detection():
    """Any modification of payload, timestamp, or hash link must fail verification and return index."""
    chain = EvidenceHashChain()
    for i in range(5):
        chain.append({"index": i, "data": f"block_{i}"})

    assert chain.verify() is None

    # 1. Tamper with payload in block 2
    chain.blocks[2].payload["data"] = "tampered_data"
    assert chain.verify() == 2

    # Restore block 2 payload
    chain.blocks[2].payload["data"] = "block_2"
    assert chain.verify() is None

    # 2. Tamper with timestamp in block 4
    chain.blocks[4].timestamp = "2099-01-01T00:00:00"
    assert chain.verify() == 4

    # 3. Tamper with prev_hash link in block 1
    chain.blocks[1].prev_hash = "f" * 64
    assert chain.verify() == 1


# ── Append-Only Audit Log ─────────────────────────────────────────────────


def test_audit_log_append_and_verify():
    """Audit log must record user actions and maintain cryptographic integrity."""
    logger = AuditLog()
    rec1 = logger.log_action("query", "analyst_1", case_id="CASE_01")
    rec2 = logger.log_action("approve", "lead_inv", case_id="CASE_01", account_id="Z")
    rec3 = logger.log_action("reject", "lead_inv", case_id="CASE_01", account_id="A4")

    assert len(logger.records) == 3
    assert rec1.action == "query"
    assert rec2.action == "approve"
    assert rec3.action == "reject"

    # Integrity verification
    assert logger.verify_integrity() is None

    # Filtering
    approvals = logger.get_records(action="approve")
    assert len(approvals) == 1
    assert approvals[0].account_id == "Z"


# ── Feedback Store & Feature Snapshots ────────────────────────────────────


def test_feedback_store_and_to_training_data():
    """Feedback store must record decisions with snapshots and convert to arrays."""
    fb = FeedbackStore()
    snap1 = {"ptr": 0.95, "speed": 0.8, "fan_in": 0.4, "betweenness": 0.05}
    snap2 = {"ptr": 0.30, "speed": 0.1, "fan_in": 0.2, "betweenness": 0.01}

    e1 = fb.record_feedback("C1", "MULE_1", is_fraud=1, feature_snapshot=snap1, investigator="inv_a")
    e2 = fb.record_feedback("C1", "NORMAL_1", is_fraud=0, feature_snapshot=snap2, investigator="inv_a")

    assert len(fb.entries) == 2
    assert e1.is_fraud == 1
    assert e2.is_fraud == 0

    # Query
    fraud_entries = fb.get_feedback(is_fraud=1)
    assert len(fraud_entries) == 1
    assert fraud_entries[0].account_id == "MULE_1"

    # Convert to training data
    feature_keys = ["betweenness", "fan_in", "ptr", "speed"]
    X, y, keys = fb.to_training_data(feature_order=feature_keys)

    assert X.shape == (2, 4)
    assert len(y) == 2
    assert list(y) == [1, 0]
    assert keys == feature_keys


# ── Retraining Pipeline & Hold-Out Regression Guard ───────────────────────


class MockPredictor:
    """Mock model with fixed predictions for testing regression guard."""

    def __init__(self, preds: np.ndarray):
        self._preds = preds

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self._preds[: len(X)]


def test_retrain_regression_guard_aborts_on_regressed_model(tmp_path):
    """Retrain pipeline must abort and raise ModelRegressionError if metrics drop beyond tolerance."""
    # Holdout set: 20 items (10 positive, 10 negative)
    y_holdout = np.array([1] * 10 + [0] * 10)
    X_holdout = np.ones((20, 4))

    # Baseline model gets 100% precision & recall (perfect predictions)
    current_model = MockPredictor(y_holdout)

    # Candidate regressed model misses 5 positives (recall drops from 1.0 to 0.5)
    regressed_preds = np.array([1] * 5 + [0] * 5 + [0] * 10)
    candidate_regressed = MockPredictor(regressed_preds)

    fb = FeedbackStore()
    fb.record_feedback("C1", "A1", 1, {"f1": 1.0, "f2": 1.0, "f3": 1.0, "f4": 1.0}, "inv")

    X_base = np.ones((50, 4))
    y_base = np.array([1] * 25 + [0] * 25)

    with pytest.raises(ModelRegressionError) as exc_info:
        retrain_model_pipeline(
            current_model=current_model,
            X_baseline=X_base,
            y_baseline=y_base,
            feedback_store=fb,
            X_holdout=X_holdout,
            y_holdout=y_holdout,
            tolerance=0.01,
            save_dir=tmp_path,
            candidate_model_override=candidate_regressed,
        )

    assert "Retraining rejected: Candidate model regressed on hold-out!" in str(exc_info.value)
    # Ensure model was NOT saved to disk
    assert not (tmp_path / "xgboost_model.joblib").exists()


def test_retrain_succeeds_and_saves_when_metrics_pass(tmp_path):
    """Retrain pipeline saves new model and metadata when candidate metrics meet or exceed baseline."""
    rng = np.random.default_rng(42)
    X_base = rng.uniform(0.1, 0.9, size=(200, 4))
    y_base = (X_base[:, 0] > 0.5).astype(int)

    X_holdout = rng.uniform(0.1, 0.9, size=(100, 4))
    y_holdout = (X_holdout[:, 0] > 0.5).astype(int)

    # Simple model
    from xgboost import XGBClassifier
    base_model = XGBClassifier(n_estimators=10, max_depth=2, random_state=42)
    base_model.fit(X_base, y_base)

    fb = FeedbackStore()

    result = retrain_model_pipeline(
        current_model=base_model,
        X_baseline=X_base,
        y_baseline=y_base,
        feedback_store=fb,
        X_holdout=X_holdout,
        y_holdout=y_holdout,
        tolerance=0.02,
        save_dir=tmp_path,
    )

    assert result["status"] == "APPROVED"
    assert (tmp_path / "xgboost_model.joblib").exists()
    assert (tmp_path / "metadata.json").exists()
    assert "Baseline Model" in result["table"]


# ── API Wiring: /freeze/approve writes to Audit Log ───────────────────────


def test_api_freeze_approve_writes_audit_log():
    """POST /freeze/approve must append an entry to the audit log with valid hash chain."""
    from tests.auth_helpers import create_and_login_client

    client = create_and_login_client(role="supervisor")

    # 1. Load demo case
    resp_load = client.post("/cases/demo/load")
    assert resp_load.status_code == 200
    case_id = resp_load.json()["case_id"]

    # 2. Record initial audit log count
    initial_count = len(audit_log.records)

    # 3. Approve freeze for account Z
    approve_payload = {
        "case_id": case_id,
        "account_id": "Z",
        "investigator": "Officer_Sharma",
    }
    resp_approve = client.post("/freeze/approve", json=approve_payload)
    assert resp_approve.status_code == 200
    data = resp_approve.json()
    assert data["account_id"] == "Z"
    assert data["investigator"] == "Officer_Sharma"

    # 4. Verify audit log entry
    assert len(audit_log.records) == initial_count + 1
    latest_record = audit_log.records[-1]
    assert latest_record.action == "approve"
    assert latest_record.actor == "Officer_Sharma"
    assert latest_record.account_id == "Z"
    assert latest_record.case_id == case_id

    # 5. Verify cryptographic hash chain integrity
    assert audit_log.verify_integrity() is None
