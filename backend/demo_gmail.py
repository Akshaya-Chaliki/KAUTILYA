"""Start a local Kautilya demo with session-only Gmail credentials."""
import getpass
import os
import re
from pathlib import Path

import uvicorn


if __name__ == "__main__":
    config = Path(__file__).with_name("demo_sender.local")
    sender = config.read_text(encoding="utf-8").strip().lower() if config.is_file() else ""
    if not sender:
        sender = input("Supervisor Gmail address: ").strip().lower()
    if not re.fullmatch(r"[a-z0-9.]+@gmail[.]com", sender):
        raise SystemExit("Enter a valid Gmail address.")
    password = "".join(getpass.getpass(f"App password for {sender} (hidden): ").split())
    if not re.fullmatch("[a-zA-Z0-9]{16}", password):
        raise SystemExit("Expected a 16-character app password.")
    os.environ.update(KAUTILYA_DEMO_GMAIL="1", KAUTILYA_SMTP_USER=sender,
                      KAUTILYA_SMTP_PASS=password)
    uvicorn.run("kautilya.api.main:app", host="127.0.0.1", port=8000)
