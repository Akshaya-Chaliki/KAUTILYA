"""Settings loaded from .env — Ollama host, model, data dir, API port."""

from __future__ import annotations

import os
from pathlib import Path

# ── Paths ────────────────────────────────────────────────────────────
PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent.parent  # Kautilya/
DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(PROJECT_ROOT / "data")))
SAMPLE_DIR: Path = DATA_DIR / "sample"
SYNTHETIC_DIR: Path = DATA_DIR / "synthetic"
MODELS_DIR: Path = PROJECT_ROOT / "backend" / "models"

# ── Ollama (unused until LLM-drafting step) ──────────────────────────
OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "llama3")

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

# ── Risk Flag Threshold & Blend Weights ──────────────────────────────
# Default flag threshold selected on validation split to maximize F1 subject to FPR < 5%
FLAG_THRESHOLD: float = float(os.getenv("FLAG_THRESHOLD", "50.0"))
DEFAULT_BLEND_WEIGHTS: dict[str, float] = {"alpha": 0.25, "beta": 0.55, "gamma": 0.20}
