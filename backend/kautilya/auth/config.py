from __future__ import annotations

import os
from pathlib import Path

from dotenv import dotenv_values

SESSION_COOKIE_NAME = "kautilya_session"
CSRF_COOKIE_NAME = "kautilya_csrf"
CSRF_HEADER_NAME = "x-csrf-token"

ACCESS_TOKEN_TTL_SECONDS = 900
PENDING_TOKEN_TTL_SECONDS = 300
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_SECONDS = 900
TOTP_VALID_WINDOW = 1
TOTP_ISSUER = "KAUTILYA"


class AuthConfigError(RuntimeError):
    pass


def get_auth_dir() -> Path:
    env_dir = os.environ.get("KAUTILYA_AUTH_DIR")
    if env_dir:
        return Path(env_dir)
    return Path(__file__).resolve().parents[3] / "auth_data"


def get_auth_db_path() -> Path:
    env_db = os.environ.get("KAUTILYA_AUTH_DB")
    if env_db:
        return Path(env_db)
    return get_auth_dir() / "kautilya_auth.sqlite3"


def _local_secret(name: str) -> str:
    """Use only named keys. Isolated auth directories never inherit workspace secrets."""
    configured = os.environ.get("KAUTILYA_AUTH_ENV_FILE")
    if not configured and (os.environ.get("KAUTILYA_AUTH_DIR") or os.environ.get("KAUTILYA_AUTH_DB")):
        return ""
    path = Path(configured) if configured else Path(__file__).resolve().parents[3] / ".env"
    if not path.is_file():
        return ""
    return (dotenv_values(path, interpolate=False).get(name) or "").strip()


def get_totp_fernet_key() -> bytes:
    raw = os.environ.get("KAUTILYA_TOTP_KEY", "").strip()
    if not raw:
        key_file = Path(
            os.environ.get("KAUTILYA_TOTP_KEY_FILE") or (get_auth_dir() / ".totp.key")
        )
        if key_file.exists():
            raw = key_file.read_text(encoding="utf-8").strip()
    if not raw:
        raw = _local_secret("KAUTILYA_TOTP_KEY")
    if not raw:
        raise AuthConfigError(
            "TOTP encryption key is not configured outside the repository."
        )
    return raw.encode("utf-8")


def get_jwt_secret() -> str:
    raw = os.environ.get("KAUTILYA_JWT_SECRET", "").strip()
    if not raw:
        key_file = Path(
            os.environ.get("KAUTILYA_JWT_SECRET_FILE") or (get_auth_dir() / ".jwt.key")
        )
        if key_file.exists():
            raw = key_file.read_text(encoding="utf-8").strip()
    if not raw:
        raw = _local_secret("KAUTILYA_JWT_SECRET")
    if len(raw) < 32:
        raise AuthConfigError(
            "JWT signing secret is not configured outside the repository."
        )
    return raw
