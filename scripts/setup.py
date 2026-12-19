"""Install the backend and compile the local dashboard from the repository root."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", action="store_true", help="Start the offline dashboard after setup")
    options = parser.parse_args()
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    node = shutil.which("node")
    if not npm or not node or int(subprocess.check_output([node, "-p", "process.versions.node.split('.')[0]"])) < 22:
        raise SystemExit("Install Node.js 22+ with npm first.")
    if sys.version_info[:2] not in ((3, 11), (3, 12), (3, 13)):
        raise SystemExit("Use Python 3.11 to 3.13 for the pinned dependencies.")
    env = ROOT / ".venv"
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        venv.create(env, with_pip=True)
    def run(*args, cwd=ROOT):
        subprocess.run(args, cwd=cwd, check=True)
    run(python, "-m", "pip", "install", "--disable-pip-version-check", "--timeout", "90", "-r", "backend/requirements.txt")
    run(python, "-m", "pip", "check")
    run(python, "-c", "from kautilya.api.main import app", cwd=ROOT / "backend")
    run(npm, "ci", "--no-audit", "--no-fund", cwd=ROOT / "frontend")
    run(npm, "run", "build", cwd=ROOT / "frontend")
    if options.start:
        run(python, "backend/scripts/run_offline.py")
        return
    print("Setup complete. Configure local operators and a signing certificate before the demo.")


if __name__ == "__main__":
    main()
