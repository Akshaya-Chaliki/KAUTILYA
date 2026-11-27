from __future__ import annotations

import base64
import io
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
import pyotp
import qrcode
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from cryptography.fernet import Fernet, InvalidToken

from kautilya.auth.config import (
    ACCESS_TOKEN_TTL_SECONDS,
    PENDING_TOKEN_TTL_SECONDS,
    TOTP_ISSUER,
    TOTP_VALID_WINDOW,
    get_jwt_secret,
    get_totp_fernet_key,
)

_PASSWORD_HASHER = PasswordHasher()
_DUMMY_PASSWORD_HASH = _PASSWORD_HASHER.hash("kautilya-timing-padding-secret")
_SIX_DIGIT_RE = re.compile(r"^\d{6}$")


class TokenValidationError(ValueError):
    pass


def hash_password(password: str) -> str:
    return _PASSWORD_HASHER.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return bool(_PASSWORD_HASHER.verify(password_hash, password))
    except (VerificationError, InvalidHashError):
        return False


def dummy_password_verify(password: str) -> None:
    try:
        _PASSWORD_HASHER.verify(_DUMMY_PASSWORD_HASH, password)
    except (VerificationError, InvalidHashError):
        return None


def _fernet() -> Fernet:
    return Fernet(get_totp_fernet_key())


def encrypt_totp_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode("utf-8")).decode("utf-8")


def decrypt_totp_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt TOTP secret") from exc


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def provisioning_uri(secret: str, username: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name=TOTP_ISSUER)


def render_qr_data_uri(uri: str) -> str:
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def verify_totp_code(
    secret: str,
    code: str,
    last_used_step: Optional[int],
    now: Optional[datetime] = None,
) -> Optional[int]:
    cleaned = code.strip()
    if not _SIX_DIGIT_RE.fullmatch(cleaned):
        return None
    ts = int((now or datetime.now(timezone.utc)).timestamp())
    totp = pyotp.TOTP(secret)
    current_step = ts // totp.interval
    for offset in range(-TOTP_VALID_WINDOW, TOTP_VALID_WINDOW + 1):
        candidate_step = current_step + offset
        if candidate_step < 0:
            continue
        candidate_dt = datetime.fromtimestamp(
            candidate_step * totp.interval, tz=timezone.utc
        )
        if totp.verify(cleaned, for_time=candidate_dt, valid_window=0):
            if last_used_step is not None and candidate_step <= last_used_step:
                return None
            return candidate_step
    return None


def issue_pending_token(
    *,
    user_id: int,
    username: str,
    purpose: str,
    jti: str,
    now: datetime,
) -> str:
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "username": username,
        "token_use": "pending",
        "purpose": purpose,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=PENDING_TOKEN_TTL_SECONDS)).timestamp()),
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm="HS256")


def issue_access_token(
    *,
    user_id: int,
    username: str,
    role: str,
    jti: str,
    csrf_token: str,
    now: datetime,
) -> str:
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "token_use": "access",
        "jti": jti,
        "csrf": csrf_token,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ACCESS_TOKEN_TTL_SECONDS)).timestamp()),
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm="HS256")


def decode_token(
    token: str,
    *,
    expected_use: str,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    try:
        payload = jwt.decode(
            token,
            get_jwt_secret(),
            algorithms=["HS256"],
            options={"verify_exp": False},
        )
    except jwt.PyJWTError as exc:
        raise TokenValidationError("Invalid token") from exc

    if payload.get("token_use") != expected_use:
        raise TokenValidationError("Invalid token scope")

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)):
        raise TokenValidationError("Missing token expiration")

    ref_ts = int((now or datetime.now(timezone.utc)).timestamp())
    if ref_ts >= int(exp):
        raise TokenValidationError("Token expired")

    return payload
