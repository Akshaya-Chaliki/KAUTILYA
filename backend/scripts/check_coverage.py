"""Execute the backend suite with a 60% statement coverage gate."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "evaluation/phase2"
OUT.mkdir(exist_ok=True, parents=True)
os.chdir(ROOT)
with tempfile.TemporaryDirectory() as folder:
    os.environ.update(COVERAGE_FILE=str(Path(folder) / "coverage"), KAUTILYA_DEMO_GMAIL="0", OMP_NUM_THREADS="2")
    command = [sys.executable, "-B", "-X", "utf8", "-m", "coverage"]
    status = subprocess.call(command + ["run", "--source=backend/kautilya", "backend/scripts/run_checks.py",
                                        "backend/tests", "-q", "--tb=short", "--disable-warnings"])
    raw = Path(folder) / "raw.json"
    subprocess.run(command + ["json", "-o", str(raw)], check=True)
    report = json.loads(raw.read_text(encoding="utf8"))
    totals = report["totals"]
    passed = status == 0 and totals["percent_covered"] >= 60
    result = dict(timestamp=datetime.now(timezone.utc).isoformat(), command="python backend/scripts/check_coverage.py",
                  revision=subprocess.check_output(["git","rev-parse","HEAD"], text=True).strip(),
                  threshold=60, test_exit_code=status, passed=passed, totals=totals,
                  files={name.replace(chr(92), "/"): data["summary"] for name, data in report["files"].items()})
    (OUT / "coverage.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    print(f"Backend statement coverage {totals['percent_covered']:.2f}% (minimum 60%)")
    raise SystemExit(0 if passed else 1)
