from __future__ import annotations

import os

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from kautilya.api.roles import get_current_user, require_csrf
from kautilya.api.schemas import (
    AuthSessionResponse,
    EnrollmentStartResponse,
    LoginPasswordRequest,
    LoginPasswordResponse,
    PendingTokenRequest,
    TotpVerifyRequest,
)
from kautilya.auth.config import (
    ACCESS_TOKEN_TTL_SECONDS,
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    AuthConfigError,
)
from kautilya.auth.service import AuthError, AuthenticatedUser, get_auth_service


def _is_secure_request(request: Request) -> bool:
    if os.environ.get("KAUTILYA_COOKIE_SECURE", "").strip() == "1":
        return True
    proto = request.headers.get("x-forwarded-proto", "").strip().lower()
    if proto == "https":
        return True
    return request.url.scheme == "https"


def _set_session_cookies(
    response: Response,
    request: Request,
    access_token: str,
    csrf_token: str,
) -> None:
    secure = _is_secure_request(request)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=access_token,
        httponly=True,
        samesite="strict",
        secure=secure,
        max_age=ACCESS_TOKEN_TTL_SECONDS,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        samesite="strict",
        secure=secure,
        max_age=ACCESS_TOKEN_TTL_SECONDS,
        path="/",
    )


def _clear_session_cookies(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(key=CSRF_COOKIE_NAME, path="/")


def _session_response(user: AuthenticatedUser) -> AuthSessionResponse:
    return AuthSessionResponse(
        username=user.username,
        display_name=user.display_name,
        badge_id=user.badge_id,
        role=user.role,
        expires_at=user.expires_at,
        csrf_token=user.csrf_token,
    )


def create_auth_router() -> APIRouter:
    router = APIRouter(prefix="/auth", tags=["auth"])

    @router.post("/login", response_model=LoginPasswordResponse)
    def login_password(req: LoginPasswordRequest) -> LoginPasswordResponse:
        try:
            svc = get_auth_service()
            res = svc.login_password(req.username, req.password)
        except AuthConfigError as exc:
            raise HTTPException(503, "Offline authentication keys are not configured.") from exc
        except AuthError as exc:
            raise HTTPException(exc.status_code, exc.detail) from exc
        return LoginPasswordResponse(
            pending_token=res.pending_token,
            requires_enrollment=res.requires_enrollment,
            expires_in=res.expires_in,
        )

    @router.post("/enroll/start", response_model=EnrollmentStartResponse)
    def start_enrollment(req: PendingTokenRequest) -> EnrollmentStartResponse:
        try:
            svc = get_auth_service()
            res = svc.start_enrollment(req.pending_token)
        except AuthConfigError as exc:
            raise HTTPException(503, "Offline authentication keys are not configured.") from exc
        except AuthError as exc:
            raise HTTPException(exc.status_code, exc.detail) from exc
        return EnrollmentStartResponse(
            qr_data_uri=res.qr_data_uri,
            provisioning_uri=res.provisioning_uri,
            manual_key=res.manual_key,
            username=res.username,
            issuer=res.issuer,
        )

    @router.post("/enroll/confirm", response_model=AuthSessionResponse)
    def confirm_enrollment(
        req: TotpVerifyRequest,
        request: Request,
        response: Response,
    ) -> AuthSessionResponse:
        try:
            svc = get_auth_service()
            token, user = svc.confirm_enrollment(req.pending_token, req.code)
        except AuthConfigError as exc:
            raise HTTPException(503, "Offline authentication keys are not configured.") from exc
        except AuthError as exc:
            raise HTTPException(exc.status_code, exc.detail) from exc
        request.state.operator = user
        _set_session_cookies(response, request, token, user.csrf_token)
        return _session_response(user)

    @router.post("/verify-totp", response_model=AuthSessionResponse)
    def verify_totp(
        req: TotpVerifyRequest,
        request: Request,
        response: Response,
    ) -> AuthSessionResponse:
        try:
            svc = get_auth_service()
            token, user = svc.verify_totp_login(req.pending_token, req.code)
        except AuthConfigError as exc:
            raise HTTPException(503, "Offline authentication keys are not configured.") from exc
        except AuthError as exc:
            raise HTTPException(exc.status_code, exc.detail) from exc
        request.state.operator = user
        _set_session_cookies(response, request, token, user.csrf_token)
        return _session_response(user)

    @router.get("/me", response_model=AuthSessionResponse)
    def get_session_me(
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> AuthSessionResponse:
        return _session_response(user)

    @router.post("/logout")
    def logout(
        response: Response,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> dict[str, bool]:
        try:
            svc = get_auth_service()
            svc.logout(user)
        except AuthConfigError as exc:
            raise HTTPException(503, "Offline authentication keys are not configured.") from exc
        _clear_session_cookies(response)
        return {"logged_out": True}

    return router
