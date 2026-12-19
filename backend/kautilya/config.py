"""Settings loaded from .env — Ollama host, model, data dir, API port, risk policy."""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Any

# ── Paths ────────────────────────────────────────────────────────────
PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent.parent  # Kautilya/
DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(PROJECT_ROOT / "data")))
SAMPLE_DIR: Path = DATA_DIR / "sample"
SYNTHETIC_DIR: Path = DATA_DIR / "synthetic"
MODELS_DIR: Path = PROJECT_ROOT / "backend" / "models"

# ── Ollama (local drafting) ──────────────────────────
OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "qwen3:4b")

# ── API ──────────────────────────────────────────────────────────────
API_PORT: int = int(os.getenv("API_PORT", "8000"))

# ── Hand-set Logistic scoring weights (original worked-example baseline)
HAND_SET_LOGISTIC_BIAS: float = -4.0
HAND_SET_LOGISTIC_W_PTR: float = 3.2
HAND_SET_LOGISTIC_W_SPEED: float = 2.5
HAND_SET_LOGISTIC_W_FAN_IN: float = 1.1
HAND_SET_LOGISTIC_W_NEW_CP: float = 1.8

# Backward-compatibility aliases (do not change demo case expected values)
LOGISTIC_BIAS: float = HAND_SET_LOGISTIC_BIAS
LOGISTIC_W_PTR: float = HAND_SET_LOGISTIC_W_PTR
LOGISTIC_W_SPEED: float = HAND_SET_LOGISTIC_W_SPEED
LOGISTIC_W_FAN_IN: float = HAND_SET_LOGISTIC_W_FAN_IN
LOGISTIC_W_NEW_CP: float = HAND_SET_LOGISTIC_W_NEW_CP

# ── Versioned Risk Classification Policy & Blend Weights ─────────────
# Single source of truth across API endpoints, agents, snapshots, exports, and UI.
# Hand-set priority thresholds for the deployed logistic baseline; not calibrated
# as a fraud probability or validated on operational casework.
RISK_POLICY_VERSION: str = "2026-12-11-v1"
MEDIUM_RISK_THRESHOLD: float = float(os.getenv("MEDIUM_RISK_THRESHOLD", "30.0"))
FLAG_THRESHOLD: float = float(os.getenv("FLAG_THRESHOLD", "50.0"))
DEFAULT_BLEND_WEIGHTS: dict[str, float] = {"alpha": 0.25, "beta": 0.55, "gamma": 0.20}

RISK_LABELS: dict[str, str] = {
    "HIGH": "High",
    "MEDIUM": "Medium",
    "LOW": "Low",
}


def round_risk_score(score: float) -> float:
    """Round a priority score consistently (2 decimals) before displaying or banding."""
    return round(float(score), 2)


def _resolve_risk_cuts(
    flag_threshold: float | None = None,
    medium_threshold: float | None = None,
) -> tuple[float, float]:
    """Return validated (medium_cut, high_cut) with medium_cut <= high_cut."""
    raw_high = FLAG_THRESHOLD if flag_threshold is None else float(flag_threshold)
    raw_med = MEDIUM_RISK_THRESHOLD if medium_threshold is None else float(medium_threshold)
    high_cut = max(0.0, min(100.0, raw_high))
    med_cut = min(max(0.0, min(100.0, raw_med)), high_cut)
    return med_cut, high_cut


def classify_risk(
    score: float,
    *,
    flag_threshold: float | None = None,
    medium_threshold: float | None = None,
) -> str:
    """Classify a 0–100 behavioral priority score into HIGH, MEDIUM, or LOW."""
    val = float(score)
    if math.isnan(val):
        return "LOW"
    med_cut, high_cut = _resolve_risk_cuts(
        flag_threshold=flag_threshold,
        medium_threshold=medium_threshold,
    )
    if val >= high_cut:
        return "HIGH"
    if val >= med_cut:
        return "MEDIUM"
    return "LOW"


def is_high_risk(score: float, *, flag_threshold: float | None = None) -> bool:
    """Return True when score meets or exceeds the configured HIGH threshold."""
    return classify_risk(score, flag_threshold=flag_threshold) == "HIGH"


def risk_label(level: str) -> str:
    """Return the canonical human-readable label for a risk level code."""
    return RISK_LABELS.get(str(level).upper(), str(level))


def get_risk_policy(
    *,
    flag_threshold: float | None = None,
    medium_threshold: float | None = None,
) -> dict[str, Any]:
    """Return the serialized versioned risk-classification policy."""
    med_cut, high_cut = _resolve_risk_cuts(
        flag_threshold=flag_threshold,
        medium_threshold=medium_threshold,
    )
    return {
        "version": RISK_POLICY_VERSION,
        "scale_min": 0.0,
        "scale_max": 100.0,
        "flag_threshold": high_cut,
        "high_threshold": high_cut,
        "medium_threshold": med_cut,
        "is_calibrated_probability": False,
        "description": (
            "Behavioral priority score bands (0–100) for the active "
            "scorer. Accounts scoring at or above flag_threshold are classified HIGH "
            "across alerts, graph nodes, counts, and agent traces. Not a calibrated "
            "probability of fraud."
        ),
        "bands": [
            {
                "level": "HIGH",
                "label": RISK_LABELS["HIGH"],
                "min_score": high_cut,
                "max_score": 100.0,
                "inclusive_min": True,
                "inclusive_max": True,
                "flagged": True,
                "description": f"Score >= {high_cut:g}; prioritized for investigator review.",
            },
            {
                "level": "MEDIUM",
                "label": RISK_LABELS["MEDIUM"],
                "min_score": med_cut,
                "max_score": high_cut,
                "inclusive_min": True,
                "inclusive_max": False,
                "flagged": False,
                "description": (
                    f"Score >= {med_cut:g} and < {high_cut:g}; held under observation."
                ),
            },
            {
                "level": "LOW",
                "label": RISK_LABELS["LOW"],
                "min_score": 0.0,
                "max_score": med_cut,
                "inclusive_min": True,
                "inclusive_max": False,
                "flagged": False,
                "description": f"Score < {med_cut:g}; below observation threshold.",
            },
        ],
    }

def offline_mode() -> bool:
    """Process-level switch for disconnected investigations."""
    return os.environ.get("KAUTILYA_OFFLINE", "").strip().lower() in {"1", "true", "yes", "on"}
