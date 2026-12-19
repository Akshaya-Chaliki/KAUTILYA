"""Start Kautilya on loopback with local assets and outbound Python sockets restricted."""
import base64
import hashlib
import ipaddress
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]


def restrict_network(event, args):
    if event in ("socket.connect", "socket.sendto", "socket.sendmsg"):
        if not isinstance(args[1], tuple):
            return
        host = args[1][0]
    elif event in ("socket.getaddrinfo", "socket.gethostbyname", "socket.gethostbyaddr"):
        host = args[0]
    else:
        return
    if isinstance(host, bytes):
        host = host.decode("ascii")
    if host in (None, "localhost"):
        return
    try:
        if ipaddress.ip_address(host).is_loopback:
            return
    except ValueError:
        pass
    raise PermissionError("External connections disabled in Kautilya offline mode")


def main():
    os.environ.update(KAUTILYA_OFFLINE="1", KAUTILYA_DEMO_GMAIL="0")
    sys.path.insert(0, str(ROOT / "backend"))
    sys.addaudithook(restrict_network)
    if sys.argv[1:] == ["--check"]:
        import runpy
        sys.argv = ["run_checks.py", str(ROOT / "backend/tests/test_offline.py"),
                    str(ROOT / "backend/tests/test_investigation_flow.py"), "-qs", "--tb=short"]
        runpy.run_path(str(Path(__file__).with_name("run_checks.py")), run_name="__main__")
        return

    import uvicorn
    from fastapi import FastAPI
    from fastapi.staticfiles import StaticFiles
    from kautilya.api.main import app

    dist = ROOT / "frontend/dist"
    if not (dist / "index.html").exists():
        raise SystemExit("Build the UI first with npm --prefix frontend run build")
    html = (dist / "index.html").read_text(encoding="utf8")
    hashes = " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode() + "'"
        for script in re.findall(r"<script>(.*?)</script>", html, re.S)
    )
    server = FastAPI(openapi_url=None)

    @server.middleware("http")
    async def local_assets(request, call_next):
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = (
            f"default-src 'self'; script-src 'self' {hashes}; connect-src 'self'; "
            "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
            "font-src 'self' data:; worker-src 'self' blob:; frame-src 'self' blob:; "
            "object-src 'none'; form-action 'self'; base-uri 'self'; frame-ancestors 'self'"
        )
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        return response

    server.mount("/api", app)
    server.mount("/", StaticFiles(directory=dist, html=True))
    uvicorn.run(server, host="127.0.0.1", port=8050, access_log=False)


if __name__ == "__main__":
    main()
