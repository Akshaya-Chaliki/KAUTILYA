from __future__ import annotations

import secrets
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Callable, Optional, Tuple

from kautilya.audit.log import audit_log
from kautilya.auth.config import (
    ACCESS_TOKEN_TTL_SECONDS,
    LOCKOUT_SECONDS,
    MAX_FAILED_ATTEMPTS,
    PENDING_TOKEN_TTL_SECONDS,
    AuthConfigError,
    get_auth_db_path,
)
from kautilya.auth.crypto import (
    TokenValidationError,
    decode_token,
    decrypt_totp_secret,
    dummy_password_verify,
    encrypt_totp_secret,
    generate_totp_secret,
    hash_password,
    issue_access_token,
    issue_pending_token,
    provisioning_uri,
    render_qr_data_uri,
    verify_password,
    verify_totp_code,
)
from kautilya.auth.store import AuthStore, UserRecord

VALID_ROLES = ("viewer", "investigator", "supervisor")
INVALID_CREDENTIALS_MSG = "Invalid username or password."
LOCKED_ACCOUNT_MSG = (
    "Account is temporarily locked after repeated failed verification attempts. Try again later."
)


class AuthError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


@dataclass
class AuthenticatedUser:
    id: int
    username: str
    display_name: str
    badge_id: str
    role: str
    session_jti: str
    csrf_token: str
    expires_at: str


@dataclass
class PasswordStepResult:
    pending_token: str
    requires_enrollment: bool
    expires_in: int


@dataclass
class EnrollmentStartResult:
    qr_data_uri: str
    provisioning_uri: str
    manual_key: str
    username: str
    issuer: str


class AuthService:
    def __init__(
        self,
        store: AuthStore,
        now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ) -> None:
        self.store = store
        self.now_fn = now_fn

    def _now(self, override: Optional[datetime] = None) -> datetime:
        return override or self.now_fn()

    def _log_auth(
        self,
        action: str,
        actor: str,
        details: Optional[dict] = None,
        now: Optional[datetime] = None,
    ) -> None:
        audit_log.log_action(
            action=action,
            actor=actor,
            case_id=None,
            account_id=None,
            details=details or {},
            timestamp=self._now(now).isoformat(),
        )

    def create_user(
        self,
        *,
        username: str,
        password: str,
        role: str,
        display_name: str = "",
        badge_id: str = "",
        actor: str = "local_admin",
    ) -> UserRecord:
        clean_username = username.strip().lower()
        clean_role = role.strip().lower()
        if not clean_username or len(clean_username) < 2:
            raise AuthError(400, "Username must be at least 2 characters.")
        if clean_role not in VALID_ROLES:
            raise AuthError(400, "Role must be viewer, investigator, or supervisor.")
        if len(password) < 8:
            raise AuthError(400, "Password must be at least 8 characters.")

        now = self._now()
        try:
            user = self.store.create_user(
                username=clean_username,
                display_name=display_name.strip() or clean_username,
                badge_id=badge_id.strip() or f"OP-{clean_role[:3].upper()}",
                role=clean_role,
                password_hash=hash_password(password),
                now_iso=now.isoformat(),
            )
        except sqlite3.IntegrityError as exc:
            raise AuthError(409, f"User '{clean_username}' already exists.") from exc

        self._log_auth(
            "auth_user_created",
            actor,
            {"username": user.username, "role": user.role},
            now,
        )
        return user

    def reset_authenticator(
        self,
        username: str,
        *,
        actor: str = "local_admin",
    ) -> UserRecord:
        clean_username = username.strip().lower()
        user = self.store.get_user_by_username(clean_username)
        if not user:
            raise AuthError(404, f"User '{clean_username}' not found.")
        now = self._now()
        self.store.reset_totp(user.id, now.isoformat())
        self._log_auth(
            "auth_totp_reset",
            actor,
            {"username": user.username, "role": user.role},
            now,
        )
        refreshed = self.store.get_user_by_id(user.id)
        assert refreshed is not None
        return refreshed

    def unlock_user(
        self,
        username: str,
        *,
        actor: str = "local_admin",
    ) -> UserRecord:
        clean_username = username.strip().lower()
        user = self.store.get_user_by_username(clean_username)
        if not user:
            raise AuthError(404, f"User '{clean_username}' not found.")
        now = self._now()
        self.store.clear_failures(user.id, now.isoformat())
        self._log_auth(
            "auth_user_unlocked",
            actor,
            {"username": user.username},
            now,
        )
        refreshed = self.store.get_user_by_id(user.id)
        assert refreshed is not None
        return refreshed

    def _check_not_locked(self, user: UserRecord, now: datetime) -> None:
        if self.store.is_future_iso(user.locked_until, now):
            self._log_auth(
                "auth_lockout_rejected",
                user.username,
                {"username": user.username},
                now,
            )
            raise AuthError(423, LOCKED_ACCOUNT_MSG)
        if user.locked_until is not None and not self.store.is_future_iso(
            user.locked_until, now
        ):
            self.store.clear_failures(user.id, now.isoformat())

    def _register_failure(
        self,
        user: UserRecord,
        action: str,
        now: datetime,
    ) -> None:
        attempts = user.failed_attempts + 1
        locked_until: Optional[str] = None
        if attempts >= MAX_FAILED_ATTEMPTS:
            locked_until = (now + timedelta(seconds=LOCKOUT_SECONDS)).isoformat()
            self.store.record_failure(
                user.id,
                failed_attempts=attempts,
                locked_until=locked_until,
                now_iso=now.isoformat(),
            )
            self._log_auth(
                "auth_lockout",
                user.username,
                {"username": user.username, "failed_attempts": attempts},
                now,
            )
            raise AuthError(423, LOCKED_ACCOUNT_MSG)
        self.store.record_failure(
            user.id,
            failed_attempts=attempts,
            locked_until=None,
            now_iso=now.isoformat(),
        )
        self._log_auth(
            action,
            user.username,
            {"username": user.username, "failed_attempts": attempts},
            now,
        )

    def login_password(
        self,
        username: str,
        password: str,
        *,
        now: Optional[datetime] = None,
    ) -> PasswordStepResult:
        ref_now = self._now(now)
        clean_username = username.strip().lower()
        user = self.store.get_user_by_username(clean_username)
        if not user:
            dummy_password_verify(password)
            self._log_auth(
                "auth_login_failed",
                clean_username or "unknown",
                {"reason": "invalid_credentials"},
                ref_now,
            )
            raise AuthError(401, INVALID_CREDENTIALS_MSG)

        self._check_not_locked(user, ref_now)
        refreshed = self.store.get_user_by_id(user.id)
        assert refreshed is not None
        user = refreshed

        if not verify_password(user.password_hash, password):
            self._register_failure(user, "auth_login_failed", ref_now)
            raise AuthError(401, INVALID_CREDENTIALS_MSG)

        purpose = "totp_verify" if user.totp_enabled else "totp_enroll"
        jti = uuid.uuid4().hex
        expires_at = (ref_now + timedelta(seconds=PENDING_TOKEN_TTL_SECONDS)).isoformat()
        self.store.create_pending_token(
            jti=jti,
            user_id=user.id,
            purpose=purpose,
            expires_at=expires_at,
        )
        pending_token = issue_pending_token(
            user_id=user.id,
            username=user.username,
            purpose=purpose,
            jti=jti,
            now=ref_now,
        )
        self._log_auth(
            "auth_password_verified",
            user.username,
            {"username": user.username, "requires_enrollment": not user.totp_enabled},
            ref_now,
        )
        return PasswordStepResult(
            pending_token=pending_token,
            requires_enrollment=not user.totp_enabled,
            expires_in=PENDING_TOKEN_TTL_SECONDS,
        )

    def _validate_pending_token(
        self,
        pending_token: str,
        *,
        expected_purpose: str,
        now: datetime,
    ) -> Tuple[UserRecord, str]:
        try:
            payload = decode_token(
                pending_token,
                expected_use="pending",
                now=now,
            )
        except (TokenValidationError, AuthConfigError) as exc:
            raise AuthError(401, "Login verification session expired or invalid.") from exc

        jti = str(payload.get("jti", ""))
        purpose = str(payload.get("purpose", ""))
        rec = self.store.get_pending_token(jti)
        if not rec or rec.consumed_at is not None or purpose != expected_purpose or rec.purpose != expected_purpose:
            raise AuthError(401, "Login verification token is invalid or already used.")
        if not self.store.is_future_iso(rec.expires_at, now):
            raise AuthError(401, "Login verification session expired.")
        user = self.store.get_user_by_id(rec.user_id)
        if not user:
            raise AuthError(401, "User account unavailable.")
        return user, jti

    def start_enrollment(
        self,
        pending_token: str,
        *,
        now: Optional[datetime] = None,
    ) -> EnrollmentStartResult:
        ref_now = self._now(now)
        user, jti = self._validate_pending_token(
            pending_token, expected_purpose="totp_enroll", now=ref_now
        )
        if user.totp_enabled:
            raise AuthError(409, "Authenticator is already active for this user.")
        if not self.store.mark_pending_qr_issued(jti, ref_now.isoformat()):
            raise AuthError(
                409,
                "Enrolment QR was already issued for this sign-in attempt. Sign in again to restart.",
            )

        secret = generate_totp_secret()
        self.store.set_unverified_totp_secret(
            user.id, encrypt_totp_secret(secret), ref_now.isoformat()
        )
        uri = provisioning_uri(secret, user.username)
        qr_uri = render_qr_data_uri(uri)
        self._log_auth(
            "auth_enroll_started",
            user.username,
            {"username": user.username},
            ref_now,
        )
        return EnrollmentStartResult(
            qr_data_uri=qr_uri,
            provisioning_uri=uri,
            manual_key=secret,
            username=user.username,
            issuer="KAUTILYA",
        )

    def _issue_session(
        self, user: UserRecord, now: datetime
    ) -> Tuple[str, AuthenticatedUser]:
        jti = uuid.uuid4().hex
        csrf_token = secrets.token_urlsafe(32)
        expires_at = (now + timedelta(seconds=ACCESS_TOKEN_TTL_SECONDS)).isoformat()
        self.store.create_session(
            jti=jti,
            user_id=user.id,
            csrf_token=csrf_token,
            expires_at=expires_at,
        )
        access_token = issue_access_token(
            user_id=user.id,
            username=user.username,
            role=user.role,
            jti=jti,
            csrf_token=csrf_token,
            now=now,
        )
        auth_user = AuthenticatedUser(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            badge_id=user.badge_id,
            role=user.role,
            session_jti=jti,
            csrf_token=csrf_token,
            expires_at=expires_at,
        )
        return access_token, auth_user

    def confirm_enrollment(
        self,
        pending_token: str,
        code: str,
        *,
        now: Optional[datetime] = None,
    ) -> Tuple[str, AuthenticatedUser]:
        ref_now = self._now(now)
        user, jti = self._validate_pending_token(
            pending_token, expected_purpose="totp_enroll", now=ref_now
        )
        self._check_not_locked(user, ref_now)
        user = self.store.get_user_by_id(user.id) or user

        if user.totp_enabled:
            raise AuthError(409, "Authenticator is already active.")
        if not user.totp_secret_enc:
            raise AuthError(400, "Enrolment has not been started.")

        secret = decrypt_totp_secret(user.totp_secret_enc)
        matched_step = verify_totp_code(
            secret, code, user.totp_last_used_step, now=ref_now
        )
        if matched_step is None:
            self._register_failure(user, "auth_enroll_failed", ref_now)
            raise AuthError(401, "Invalid or expired authenticator code.")

        if not self.store.consume_pending_token(jti, ref_now.isoformat()):
            raise AuthError(401, "Login verification token already used.")

        self.store.activate_totp(user.id, matched_step, ref_now.isoformat())
        self._log_auth(
            "auth_enroll_activated",
            user.username,
            {"username": user.username, "role": user.role},
            ref_now,
        )
        return self._issue_session(user, ref_now)

    def verify_totp_login(
        self,
        pending_token: str,
        code: str,
        *,
        now: Optional[datetime] = None,
    ) -> Tuple[str, AuthenticatedUser]:
        ref_now = self._now(now)
        user, jti = self._validate_pending_token(
            pending_token, expected_purpose="totp_verify", now=ref_now
        )
        self._check_not_locked(user, ref_now)
        user = self.store.get_user_by_id(user.id) or user

        if not user.totp_enabled or not user.totp_secret_enc:
            raise AuthError(400, "Authenticator enrolment required.")

        secret = decrypt_totp_secret(user.totp_secret_enc)
        matched_step = verify_totp_code(
            secret, code, user.totp_last_used_step, now=ref_now
        )
        if matched_step is None:
            self._register_failure(user, "auth_totp_failed", ref_now)
            raise AuthError(401, "Invalid, expired, or already used authenticator code.")

        if not self.store.update_totp_used_step(
            user.id, matched_step, ref_now.isoformat()
        ):
            self._register_failure(user, "auth_totp_reused", ref_now)
            raise AuthError(401, "Authenticator code already used.")

        if not self.store.consume_pending_token(jti, ref_now.isoformat()):
            raise AuthError(401, "Login verification token already used.")

        self._log_auth(
            "auth_login_success",
            user.username,
            {"username": user.username, "role": user.role},
            ref_now,
        )
        return self._issue_session(user, ref_now)

    def authenticate_session(
        self,
        access_token: Optional[str],
        *,
        now: Optional[datetime] = None,
    ) -> AuthenticatedUser:
        if not access_token:
            raise AuthError(401, "Authentication required.")
        ref_now = self._now(now)
        try:
            payload = decode_token(access_token, expected_use="access", now=ref_now)
        except (TokenValidationError, AuthConfigError) as exc:
            raise AuthError(401, "Session expired or invalid.") from exc

        jti = str(payload.get("jti", ""))
        sess = self.store.get_session(jti)
        if not sess or sess.revoked_at is not None or not self.store.is_future_iso(sess.expires_at, ref_now):
            raise AuthError(401, "Session expired or revoked.")

        user = self.store.get_user_by_id(sess.user_id)
        if not user:
            raise AuthError(401, "User account unavailable.")

        return AuthenticatedUser(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            badge_id=user.badge_id,
            role=user.role,
            session_jti=sess.jti,
            csrf_token=sess.csrf_token,
            expires_at=sess.expires_at,
        )

    def logout(
        self,
        user: AuthenticatedUser,
        *,
        now: Optional[datetime] = None,
    ) -> None:
        ref_now = self._now(now)
        self.store.revoke_session(user.session_jti, ref_now.isoformat())
        self._log_auth(
            "auth_logout",
            user.username,
            {"username": user.username},
            ref_now,
        )


@lru_cache(maxsize=4)
def _cached_auth_service(db_path_str: str) -> AuthService:
    return AuthService(AuthStore(Path(db_path_str)))


def get_auth_service() -> AuthService:
    return _cached_auth_service(str(get_auth_db_path()))
