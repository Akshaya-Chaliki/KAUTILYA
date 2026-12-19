"""Measure authenticated CSV intake through a serialized, usable graph for synthetic cases."""
from datetime import datetime, timedelta, timezone
import gc
import secrets
import hashlib
from cryptography.fernet import Fernet
import json
import os
from pathlib import Path
import platform
import random
import subprocess
import sys
import tempfile
import time

import psutil

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
SEED = 260019


def fixture():
    rng = random.Random(SEED)
    accounts = ["account_id,account_type"]
    ledger = ["txn_id,from_account,to_account,amount,timestamp,channel"]
    expected = {}
    start = datetime(2026, 1, 1)
    chains = []
    for n in range(100):
        chain = [f"{prefix}{n:03d}" for prefix in ("V", "M", "B", "C", "Z", "EXIT")]
        chains.append(chain)
        roles = ["victim", "mule", "mule", "company", "control", "offramp"]
        accounts.extend(f"{a},{r}" for a, r in zip(chain, roles))
    for _ in range(10):
        rng.shuffle(chains)
        for chain in chains:
            amount = rng.randint(10000, 250000)
            for source, target in zip(chain, chain[1:]):
                amount -= rng.randint(0, 200)
                tid = f"T{len(ledger):05d}"
                timestamp = (start + timedelta(seconds=len(ledger))).isoformat()
                channel = rng.choice(["UPI", "IMPS", "NEFT"])
                ledger.append(f"{tid},{source},{target},{amount},{timestamp},{channel}")
                expected[tid] = (source, target, amount)
    return dict(case_name="Synthetic 5000 transfer trail", auto_generate_accounts=False,
                accounts_csv_text="\n".join(accounts), transactions_csv_text="\n".join(ledger)), expected


def measure(client, payload, expected):
    start = time.perf_counter()
    upload = client.post("/cases/upload", json=payload).raise_for_status().json()
    split = time.perf_counter()
    graph = client.get("/cases/" + upload["case_id"] + "/graph").raise_for_status().json()
    end = time.perf_counter()
    actual = {e["data"]["id"]: (e["data"]["source"], e["data"]["target"], e["data"]["amount"])
              for e in graph["edges"]}
    valid = (len(graph["nodes"]) == 600 and len(graph["edges"]) == 5000 and actual == expected
             and bool(graph["victim_offramp_paths"]))
    return dict(upload_seconds=round(split-start, 4), graph_seconds=round(end-split, 4),
                total_seconds=round(end-start, 4), nodes=len(graph["nodes"]), edges=len(graph["edges"]),
                paths=len(graph["victim_offramp_paths"]), transfers_verified=actual == expected,
                passed=valid and end-start < 30)


def main():
    payload, expected = fixture()
    with tempfile.TemporaryDirectory(prefix="kty-trail-") as folder:
        os.environ.update(KAUTILYA_OFFLINE="1", KAUTILYA_DEMO_GMAIL="0", OMP_NUM_THREADS="2",
                          KAUTILYA_TOTP_KEY=Fernet.generate_key().decode(), KAUTILYA_JWT_SECRET=secrets.token_urlsafe(48),
                          KAUTILYA_AUTH_DIR=folder, KAUTILYA_CERT_DIR=folder,
                          KAUTILYA_AUTH_DB=str(Path(folder)/"auth.sqlite3"),
                          KAUTILYA_STATE_DB=str(Path(folder)/"state.sqlite3"),
                          KAUTILYA_FREEZE_DB=str(Path(folder)/"freeze.sqlite3"))
        from tests.auth_helpers import create_and_login_client

        runs = []
        with create_and_login_client("investigator") as client:
            for _ in range(3):
                runs.append(measure(client, payload, expected))
                print(runs[-1], flush=True)
        gc.collect()
    report = dict(timestamp=datetime.now(timezone.utc).isoformat(), seed=SEED,
                  command="python backend/scripts/benchmark_trail.py",
                  revision=subprocess.check_output(["git","rev-parse","HEAD"], cwd=ROOT, text=True).strip(),
                  machine=dict(os=platform.platform(), cpu=platform.processor(), threads=os.cpu_count(),
                               ram_gib=round(psutil.virtual_memory().total/2**30, 1), python=platform.python_version()),
                  input_sha256=hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest(),
                  scope="In-process API upload to decoded graph, excluding startup, authentication and browser rendering. 100 five-hop paths, ten rounds.",
                  limit_seconds=30, runs=runs, passed=all(row["passed"] for row in runs))
    output = ROOT/"evaluation/phase2/trail.json"
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_text(json.dumps(report, indent=2), encoding="utf8")
    raise SystemExit(0 if report["passed"] else 1)


if __name__ == "__main__":
    main()
