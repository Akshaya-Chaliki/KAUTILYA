"""Root conftest — tells pytest that ``backend/`` is the rootdir."""

# Never use the developer Gmail configuration in tests.
import os

os.environ["KAUTILYA_DEMO_GMAIL"] = "0"
