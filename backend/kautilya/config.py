"""Settings loaded from .env — Ollama host, model, data dir, API port."""

from __future__ import annotations

import os
from pathlib import Path

# ── Paths ────────────────────────────────────────────────────────────
PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent.parent  # Kautilya/
DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(PROJECT_ROOT / "data")))
SAMPLE_DIR: Path = DATA_DIR / "sample"

# ── Ollama (unused until LLM-drafting step) ──────────────────────────
OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "llama3")

# ── API ──────────────────────────────────────────────────────────────
API_PORT: int = int(os.getenv("API_PORT", "8000"))

# ── Logistic scoring weights (Step 4) ────────────────────────────────
LOGISTIC_BIAS: float = -4.0
LOGISTIC_W_PTR: float = 3.2
LOGISTIC_W_SPEED: float = 2.5
LOGISTIC_W_FAN_IN: float = 1.1
LOGISTIC_W_NEW_CP: float = 1.8
