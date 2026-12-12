"""Run tests with disposable authentication/certificates and preserve demo files."""
from pathlib import Path
import os
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

if __name__ == "__main__":
    originals = {p: p.read_bytes() for p in (ROOT / "data/sample").glob("*.csv")}
    with tempfile.TemporaryDirectory(prefix="kautilya-checks-") as temporary:
        os.environ["KAUTILYA_AUTH_DIR"] = temporary
        os.environ["KAUTILYA_CERT_DIR"] = str(Path(temporary) / "certs")
        os.environ.pop("KAUTILYA_STATE_DB", None)
        os.environ.pop("KAUTILYA_FREEZE_DB", None)
        try:
            import pytest
            result = pytest.main(sys.argv[1:] or [str(ROOT / "backend/tests"), "-q", "--tb=short"])
        finally:
            for path, content in originals.items():
                path.write_bytes(content)
    raise SystemExit(result)
