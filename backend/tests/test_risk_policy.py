"""Boundary and endpoint tests for the unified versioned risk policy."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from kautilya.api import main
from kautilya.config import (
    RISK_POLICY_VERSION,
    classify_risk,
    get_risk_policy,
    is_high_risk,
    risk_label,
    round_risk_score,
)


@pytest.mark.parametrize(
    ("score", "expected"),
    [
        (0.0, "LOW"),
        (29.99, "LOW"),
        (30.0, "MEDIUM"),
        (49.99, "MEDIUM"),
        (50.0, "HIGH"),
        (69.99, "HIGH"),
        (70.0, "HIGH"),
        (80.0, "HIGH"),
        (90.0, "HIGH"),
        (100.0, "HIGH"),
        (float("nan"), "LOW"),
    ],
)
def test_default_risk_classification_boundaries(score: float, expected: str) -> None:
    assert classify_risk(score, flag_threshold=50.0, medium_threshold=30.0) == expected
    assert is_high_risk(score, flag_threshold=50.0) is (expected == "HIGH")


def test_inverted_medium_threshold_is_clamped_to_flag_threshold() -> None:
    policy = get_risk_policy(flag_threshold=25.0, medium_threshold=40.0)
    assert policy["high_threshold"] == 25.0
    assert policy["medium_threshold"] == 25.0
    assert classify_risk(24.99, flag_threshold=25.0, medium_threshold=40.0) == "LOW"
    assert classify_risk(25.0, flag_threshold=25.0, medium_threshold=40.0) == "HIGH"


def test_round_risk_score_and_labels() -> None:
    assert round_risk_score(49.996) == 50.0
    assert classify_risk(round_risk_score(49.996), flag_threshold=50.0) == "HIGH"
    assert risk_label("HIGH") == "High"
    assert risk_label("MEDIUM") == "Medium"
    assert risk_label("LOW") == "Low"


def test_risk_policy_endpoint_tracks_main_threshold(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(main, "FLAG_THRESHOLD", 60.0)
    monkeypatch.setattr(main, "MEDIUM_RISK_THRESHOLD", 35.0)
    client = TestClient(main.app)

    resp = client.get("/risk-policy")
    assert resp.status_code == 200
    body = resp.json()
    assert body["version"] == RISK_POLICY_VERSION
    assert body["flag_threshold"] == 60.0
    assert body["medium_threshold"] == 35.0
    assert body["is_calibrated_probability"] is False
    assert [b["level"] for b in body["bands"]] == ["HIGH", "MEDIUM", "LOW"]
    assert main._risk_level(59.99) == "MEDIUM"
    assert main._risk_level(60.0) == "HIGH"