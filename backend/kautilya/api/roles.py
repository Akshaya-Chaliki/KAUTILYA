from __future__ import annotations

import enum
import re
import secrets
from typing import Optional

from fastapi import Cookie, Depends, HTTPException, Request

from kautilya.auth.config import (
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    SESSION_COOKIE_NAME,
    AuthConfigError,
)
from kautilya.auth.service import AuthError, AuthenticatedUser, get_auth_service


class Role(str, enum.Enum):
    ADMIN = "admin"
    VIEWER = "viewer"
    INVESTIGATOR = "investigator"
    SUPERVISOR = "supervisor"


def check_case_access(user: AuthenticatedUser, case: dict) -> None:
    if user.role == Role.ADMIN:
        raise HTTPException(403, "Administrator access is limited to the audit console.")
    identity = [user.id, user.username]
    if (Role(user.role) == Role.INVESTIGATOR and case.get("owner") != identity
            and identity not in case.get("assigned", [])):
        raise HTTPException(403, "This case is not assigned to your account.")


def get_current_user(
    request: Request,
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> AuthenticatedUser:
    try:
        user = get_auth_service().authenticate_session(session_token)
        request.state.operator = user
        from kautilya.api.security import officer_limit
        officer_limit(request, user.id)
        route = request.scope["route"].path
        if user.role == Role.ADMIN and route not in {"/admin/audit", "/auth/me", "/auth/logout"}:
            raise HTTPException(403, "Administrator access is limited to the audit console.")
        case_id = request.path_params.get("case_id")
        if case_id and Role(user.role) == Role.INVESTIGATOR:
            case = request.app.state.case_store.get(case_id)
            if case is not None:
                check_case_access(user, case)
        return user
    except AuthConfigError as exc:
        raise HTTPException(503, "Offline authentication keys are not configured.") from exc
    except AuthError as exc:
        raise HTTPException(exc.status_code, exc.detail) from exc


def get_role(user: AuthenticatedUser = Depends(get_current_user)) -> Role:
    return Role(user.role)


def require_csrf(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
    csrf_cookie: Optional[str] = Cookie(default=None, alias=CSRF_COOKIE_NAME),
) -> AuthenticatedUser:
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        header_token = request.headers.get(CSRF_HEADER_NAME, "")
        if (
            not header_token
            or not csrf_cookie
            or not secrets.compare_digest(header_token, user.csrf_token)
            or not secrets.compare_digest(csrf_cookie, user.csrf_token)
        ):
            raise HTTPException(status_code=403, detail="CSRF validation failed.")
    return user


def require_case_writer(user: AuthenticatedUser = Depends(require_csrf)) -> AuthenticatedUser:
    if Role(user.role) not in (Role.INVESTIGATOR, Role.SUPERVISOR):
        raise HTTPException(403, "Read-only accounts cannot create or edit cases")
    return user


def require_supervisor(
    user: AuthenticatedUser = Depends(require_csrf),
) -> AuthenticatedUser:
    if Role(user.role) != Role.SUPERVISOR:
        raise HTTPException(
            status_code=403,
            detail="Only a supervisor may perform this action",
        )
    return user


def mask_account(account_id: str) -> str:
    if len(account_id) <= 4:
        return "*" * len(account_id)
    return "*" * (len(account_id) - 4) + account_id[-4:]


def mask_phone(phone: Optional[str]) -> Optional[str]:
    if phone is None:
        return None
    if len(phone) <= 4:
        return "*" * len(phone)
    return "*" * (len(phone) - 4) + phone[-4:]


_PAN_RE = re.compile(r"[A-Z]{5}\d{4}[A-Z]")


def mask_pan(pan: Optional[str]) -> Optional[str]:
    if pan is None:
        return None
    if _PAN_RE.fullmatch(pan):
        return "XXXXX" + pan[5:9] + "X"
    return "*" * len(pan)
