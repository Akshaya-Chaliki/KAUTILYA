"""Run a loopback-only, disposable authenticated read benchmark."""
import asyncio
import json
import math
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone

import httpx
import psutil
import uvicorn
from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))


def summarize(results):
    samples = sorted(ms for ms, ok in results)
    return {"requests":len(samples), "failed":sum(not ok for _,ok in results),
            **{f"p{p}_ms": round(samples[math.ceil(len(samples)*p/100)-1], 2) for p in (50,95)}}


async def exercise(url, accounts):
    proc = psutil.Process()
    peak = proc.memory_info().rss
    async def monitor():
        nonlocal peak
        while True:
            peak = max(peak, proc.memory_info().rss)
            await asyncio.sleep(.02)

    async with httpx.AsyncClient(base_url=url, trust_env=False, timeout=30,
                                 limits=httpx.Limits(max_connections=100, max_keepalive_connections=100)) as client:
        async def read(i, route, cross=False):
            cookie, case = accounts[i%2]
            if cross:
                case = accounts[1-i%2][1]
            start = time.perf_counter()
            try:
                r = await client.get(f"/cases/{case}/{route}",headers={"Cookie":cookie})
                ok = r.status_code == (403 if cross else 200)
                if ok and not cross and route == "summary":
                    ok = r.json()["case_id"] == case and r.json()["num_transactions"] == 14
            except (httpx.HTTPError, ValueError, KeyError):
                ok = False
            return (time.perf_counter()-start)*1000, ok

        monitor_task = asyncio.create_task(monitor())
        measurements = []
        for clients in (1,10,25,100):
            for route in ("summary","graph"):
                results = []
                start = time.perf_counter()
                for _ in range(3):
                    results.extend(await asyncio.gather(*(read(i,route) for i in range(clients))))
                measurements.append(dict(concurrency=clients, route=route,
                                         requests_per_second=round(len(results)/(time.perf_counter()-start),2),
                                         **summarize(results)))
        isolation = await asyncio.gather(*(read(i,"summary",True) for i in range(100)))
        monitor_task.cancel()
        return dict(measured_at=datetime.now(timezone.utc).isoformat(),
                    scope="One Uvicorn worker, loopback HTTP, two authenticated investigator sessions, two synthetic 14-transfer cases. Three bursts per route. RSS includes client and server. No inference, signing or writes.",
                    measurements=measurements, cross_case_expected_403=summarize(isolation),
                    sampled_peak_rss_mib=round(peak/2**20,1))


def main():
    # Windows keeps SQLite handles alive until the server process exits.
    if len(sys.argv) == 1:
        with tempfile.TemporaryDirectory(prefix="kautilya-load-") as tmp:
            subprocess.run([sys.executable, "-B", __file__, tmp], check=True)
        return
    tmp = sys.argv[1]
    if Path(tmp).parent == Path(tempfile.gettempdir()) and Path(tmp).name.startswith("kautilya-load-"):
        os.environ.update(KAUTILYA_AUTH_DIR=tmp, KAUTILYA_AUTH_DB=tmp+"/auth.db",
                          KAUTILYA_STATE_DB=tmp+"/state.db", KAUTILYA_FREEZE_DB=tmp+"/freeze.db",
                          KAUTILYA_DEMO_GMAIL="0", KAUTILYA_TOTP_KEY=Fernet.generate_key().decode(),
                          KAUTILYA_JWT_SECRET=secrets.token_urlsafe(48))
        from tests.auth_helpers import create_and_login_client
        from kautilya.api.main import app
        accounts = []
        for _ in range(2):
            session = create_and_login_client("investigator")
            case = session.post("/cases/demo/load").raise_for_status().json()["case_id"]
            accounts.append(("; ".join(f"{k}={v}" for k,v in session.cookies.items()),case))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            server = uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False))
            worker = threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
            worker.start()
            try:
                deadline = time.monotonic()+30
                while not server.started:
                    if not worker.is_alive() or time.monotonic()>deadline:
                        raise RuntimeError("Local test server failed to start")
                    time.sleep(.05)
                report = asyncio.run(exercise(f"http://127.0.0.1:{sock.getsockname()[1]}", accounts))
            finally:
                server.should_exit = True
                worker.join(15)
        (ROOT/"evaluation/concurrent_reads.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
        print(json.dumps(report))
        if report["cross_case_expected_403"]["failed"] or any(m["failed"] for m in report["measurements"]):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
