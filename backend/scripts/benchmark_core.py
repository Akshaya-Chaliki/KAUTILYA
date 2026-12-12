"""Reproducible single-process kernel benchmark, not an API capacity claim."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import platform
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from kautilya.ingestion.validator import Transaction
from kautilya.features.behaviour import compute_all_features
from kautilya.recovery.balances import recovery_summary
from kautilya.recovery.freeze_list import what_if


def main():
    rows = []
    for size in (1000, 10000, 100000):
        ledger = []
        origin = datetime(2026, 1, 1)
        for i in range(size):
            group, step = divmod(i, 4)
            v, m = f"V{group % 20}", f"M{group % 20}"
            source, target, amount = [(v, m, 100), (m, "COL", 100), ("COL", "OFF", 80), ("COL", m, 20)][step]
            ledger.append(Transaction(txn_id=f"T{i:09}", from_account=source, to_account=target,
                                      amount=amount, timestamp=(origin + timedelta(seconds=i)).isoformat(), channel="UPI"))
        victims = {f"V{i}" for i in range(20)}
        times = {}
        for name, operation in [
            ("features", lambda: compute_all_features(ledger, {})),
            ("attributed_recovery", lambda: recovery_summary(ledger, victims, {"OFF"})),
            ("what_if", lambda: what_if({"transactions": ledger, "victims": victims, "offramps": {"OFF"}}, "COL", 10)),
        ]:
            started = time.perf_counter()
            result = operation()
            times[name] = round(time.perf_counter() - started, 4)
            if name == "attributed_recovery":
                assert 0 <= result.total_recoverable <= result.total_victim_loss
        rows.append({"transactions": size, "accounts": 42, "seconds": times})
        print(rows[-1], flush=True)
    payload = {"measured_at_utc": datetime.now(timezone.utc).isoformat(), "python": platform.python_version(),
               "scope": "Single process, 42-account synthetic ledger. No HTTP, PDF, graph enumeration, concurrency or peak-memory measurement.", "measurements": rows}
    (ROOT / "evaluation/core_benchmark.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
