"""Simulator configuration loaded from environment variables.

All connection details are externalized — no hardcoded URLs or secrets.
"""

import os

KAUTILYA_API_URL: str = os.environ.get("KAUTILYA_API_URL", "http://localhost:8000")
API_V1_PREFIX: str = os.environ.get("API_V1_PREFIX", "/api/v1")
TRANSACTIONS_ENDPOINT: str = f"{KAUTILYA_API_URL}{API_V1_PREFIX}/transactions"

RETRY_MAX: int = int(os.environ.get("SIMULATOR_RETRY_MAX", "3"))
RETRY_DELAY: float = float(os.environ.get("SIMULATOR_RETRY_DELAY", "1.0"))
TIMEOUT: float = float(os.environ.get("SIMULATOR_TIMEOUT", "10.0"))
