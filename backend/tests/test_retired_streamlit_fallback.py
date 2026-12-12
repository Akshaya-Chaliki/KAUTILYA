"""Guardrails ensuring the unauthenticated Streamlit fallback remains retired."""

from __future__ import annotations

import ast
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_streamlit_fallback_has_no_broken_imports_or_direct_approval() -> None:
    app_path = REPO_ROOT / "streamlit_fallback" / "app.py"
    source = app_path.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(app_path))

    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module:
            assert "kautilya.recovery.what_if" not in node.module
            assert "kautilya.agents.supervisor" not in node.module
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            assert node.func.attr != "approve"


def test_streamlit_fallback_exits_nonzero_when_executed_directly() -> None:
    app_path = REPO_ROOT / "streamlit_fallback" / "app.py"
    proc = subprocess.run(
        [sys.executable, str(app_path)],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 1
    assert "retired" in proc.stderr.lower()


def test_docker_compose_excludes_streamlit_and_persists_state_env() -> None:
    compose = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert re.search(r"(?m)^\s{2}streamlit:\s*$", compose) is None
    for env_key in ("KAUTILYA_AUTH_DIR", "KAUTILYA_STATE_DB", "KAUTILYA_FREEZE_DB", "KAUTILYA_CERT_DIR"):
        assert env_key in compose


def test_demo_launcher_does_not_run_streamlit() -> None:
    script = (REPO_ROOT / "scripts" / "demo.ps1").read_text(encoding="utf-8")
    active_lines = [
        ln for ln in script.splitlines() if not ln.lstrip().startswith("#")
    ]
    assert not any("streamlit run" in ln.lower() for ln in active_lines)