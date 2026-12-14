"""Start a local Kautilya demo with session-only Gmail credentials."""
import getpass
import os
import re
import smtplib
import socket
import ssl
from pathlib import Path

import uvicorn


if __name__ == "__main__":
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", 8000)) == 0:
            raise SystemExit("Port 8000 is already in use. Stop the current backend with Ctrl+C, then run this launcher again.")
    config = Path(__file__).with_name("demo_sender.local")
    sender = config.read_text(encoding="utf-8").strip().lower() if config.is_file() else ""
    if not sender:
        sender = input("Supervisor Gmail address: ").strip().lower()
    if not re.fullmatch(r"[a-z0-9.]+@gmail[.]com", sender):
        raise SystemExit("Enter a valid Gmail address.")
    password = "".join(getpass.getpass(f"App password for {sender} (hidden): ").split())
    if not re.fullmatch("[a-zA-Z0-9]{16}", password):
        raise SystemExit("Expected a 16-character app password.")
    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=12) as relay:
            relay.starttls(context=ssl.create_default_context())
            relay.login(sender, password)
    except smtplib.SMTPAuthenticationError:
        raise SystemExit("Gmail rejected this sender or app password. Generate a fresh app password for the displayed account.")
    except (OSError, smtplib.SMTPException):
        raise SystemExit("Gmail connection failed. Check access to smtp.gmail.com on port 587 and retry.")
    print("Gmail sign-in verified. Approving a fresh demo request will email the targeted demo banks.")
    os.environ.update(KAUTILYA_DEMO_GMAIL="1", KAUTILYA_SMTP_USER=sender,
                      KAUTILYA_SMTP_PASS=password)
    uvicorn.run("kautilya.api.main:app", host="127.0.0.1", port=8000)
