"""Request controls and a metadata-only access journal, separate from signed evidence."""
from datetime import datetime, timezone
import hashlib
import logging
import sqlite3
import time

from fastapi import Depends, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from kautilya.auth.service import get_auth_service

# Fixed windows are shared by processes using the same SQLite auth database.
WINDOW = 60
LIMITS = {"authentication": 12, "bank": 40, "public": 240, "read": 240,
          "write": 60, "ingestion": 12, "copilot": 20, "views": 240}


def check_limit(group, identity, *, now=None):
    now = int(time.time()) if now is None else now
    key = group + ":" + hashlib.sha256(identity.encode()).hexdigest()
    with get_auth_service().store._connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM request_windows WHERE expires <= ?", (now,))
        db.execute("""INSERT INTO request_windows VALUES (?, ?, 1)
                      ON CONFLICT(bucket) DO UPDATE SET hits=hits+1""", (key, now + WINDOW))
        hits, expires = db.execute("SELECT hits,expires FROM request_windows WHERE bucket=?", (key,)).fetchone()
    if hits > LIMITS[group]:
        retry = max(1, expires - now)
        raise HTTPException(429, f"Too many requests. Retry in {retry} seconds.",
                            headers={"Retry-After": str(retry)})


def public_limit(request: Request):
    route = request.scope["route"].path
    if route in {"/auth/login", "/auth/enroll/start", "/auth/enroll/confirm", "/auth/verify-totp"}:
        group = "authentication"
    elif route.startswith("/freeze-requests/bank/"):
        group = "bank"
    elif route in {"/copilot/colab/exchange", "/risk-policy"}:
        group = "public"
    else:
        return
    host = request.client.host if request.client else "unknown"
    check_limit(group, route + ":" + host)


def officer_limit(request: Request, uid: int):
    route = request.scope["route"].path
    if route == "/auth/logout":
        return
    if route in {"/cases/upload", "/cases/generate", "/cases/demo/load", "/cases/presets/{preset_id}/load"}:
        group = "ingestion"
    elif route.endswith("/views/{screen}"):
        group = "views"
    elif "/copilot" in route and request.method == "POST":
        group = "copilot"
    else:
        group = "read" if request.method == "GET" else "write"
    check_limit(group, str(uid))


def record_access(request, status):
    route = request.scope.get("route")
    if not route or not hasattr(route, "path") or route.path in {"/health", "/docs", "/openapi.json", "/redoc"}:
        return
    user = getattr(request.state, "operator", None)
    # Never persist raw URLs, tokens, account IDs, request bodies or query strings.
    resource = ""
    for key in ("case_id", "request_id"):
        if value := request.path_params.get(key):
            resource = key[:-3] + "-" + hashlib.sha256(str(value).encode()).hexdigest()[:16]
            break
    action = request.method + " " + route.path
    if screen := getattr(request.state, "view_screen", None):
        action = "VIEW " + screen
    with get_auth_service().store._connect() as db:
        db.execute("""INSERT INTO access_events(occurred_at,actor,role,action,resource,status)
                      VALUES (?,?,?,?,?,?)""",
                   (datetime.now(timezone.utc).isoformat(), user.username if user else "anonymous",
                    user.role if user else "public", action, resource, status))


def install_controls(app):
    from kautilya.api.roles import get_current_user, require_csrf

    @app.post("/cases/{case_id}/views/{screen}")
    def journal_view(case_id: str, screen: str, request: Request, user=Depends(require_csrf)):
        if screen not in {"alerts", "graph", "geomap", "replay", "timeline", "freeze", "refunds",
                          "crypto", "copilot", "agents", "legal", "evidence", "ingest", "nexus"}:
            raise HTTPException(422, "Unknown case screen.")
        if case_id not in request.app.state.case_store:
            raise HTTPException(404, "Case not found")
        request.state.view_screen = screen
        return {"recorded": True}

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Pydantic error objects include raw input, even for secrets.
        return JSONResponse({"detail": "Invalid request. Check required fields, formats and limits."},
                            status_code=422)

    @app.middleware("http")
    async def journal(request, call_next):
        if request.method == "OPTIONS":
            return await call_next(request)
        try:
            response = await call_next(request)
        except Exception as exc:
            logging.getLogger(__name__).error("API request failed (%s)", type(exc).__name__)
            # Avoid reflecting stack traces, SQL or submitted values.
            response = JSONResponse({"detail": "Request failed. Check the current state before retrying."},
                                    status_code=500)
        try:
            await run_in_threadpool(record_access, request, response.status_code)
        except sqlite3.Error:
            response = JSONResponse({"detail": "Audit storage unavailable. Verify state before retrying."},
                                status_code=503)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    def require_admin(user=Depends(get_current_user)):
        if user.role != "admin":
            raise HTTPException(403, "Audit administrator required.")
        return user

    @app.get("/admin/audit", dependencies=[Depends(require_admin)])
    def access_history(limit: int = Query(50, ge=1, le=100),
                       before: int | None = Query(None, ge=1, le=9223372036854775807),
                       outcome: str = Query("all", pattern="^(all|denied|limited|errors|changes)$")):
        filters = {"all": "1", "denied": "status IN (401,403)", "limited": "status=429",
                   "errors": "status>=400", "changes": "action NOT LIKE 'GET %' AND action NOT LIKE 'VIEW %' AND status BETWEEN 200 AND 299"}
        with get_auth_service().store._connect() as db:
            rows = db.execute(f"""SELECT id,occurred_at,actor,role,action,resource,status
                                  FROM access_events WHERE id < ? AND {filters[outcome]}
                                  ORDER BY id DESC LIMIT ?""",
                              (before or 9223372036854775807, limit + 1)).fetchall()
        return {"events": [dict(r) for r in rows[:limit]],
                "before": rows[limit-1]["id"] if len(rows) > limit else None}
