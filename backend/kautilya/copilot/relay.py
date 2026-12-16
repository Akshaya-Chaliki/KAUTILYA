"""Shared by the laptop and the interactive notebook. Synthetic demo only."""
import base64
import hashlib
import json
import re
import secrets
import httpx
from cryptography.fernet import Fernet, InvalidToken


class DemoChannel:
    def __init__(self, key, side):
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
            raise ValueError("Copy a fresh private pairing code.")
        def derive(label):
            return hashlib.sha256(("kty-v1/" + label + "/" + key).encode()).digest()
        self.url = "https://ntfy.sh/kty_" + derive(side).hex()[:40]
        self.cipher = Fernet(base64.urlsafe_b64encode(derive("cipher/" + side)))

    def send(self, **data):
        raw = json.dumps(data, ensure_ascii=False).encode()
        if len(raw) > 16384:
            raise ValueError("Demo message too long")
        ident = secrets.token_bytes(16)
        parts = [raw[i:i+2800] for i in range(0, len(raw), 2800)]
        for index, part in enumerate(parts):
            self._post(self.cipher.encrypt(ident + bytes([index, len(parts)]) + part))

    def _post(self, token):
        httpx.post(self.url, content=token, timeout=6, trust_env=False,
                   headers={"X-Cache":"no", "X-Firebase":"no",
                            "Content-Type":"text/plain"}).raise_for_status()

    def events(self):
        pending = {}
        with httpx.stream("GET", self.url + "/json", timeout=75, trust_env=False) as stream:
            stream.raise_for_status()
            for line in stream.iter_lines():
                try:
                    event = json.loads(line)
                    if event.get("event") in ("open", "keepalive"):
                        yield {"kind": event["event"]}
                    elif event.get("event") == "message":
                        frame = self.cipher.decrypt(event["message"].encode(), ttl=60)
                        ident, index, count = frame[:16], frame[16], frame[17]
                        if not 0 <= index < count <= 6:
                            continue
                        if len(pending) >= 8 and ident not in pending:
                            pending.pop(next(iter(pending)))
                        parts = pending.setdefault(ident, {})
                        parts[index] = frame[18:]
                        if len(parts) != count:
                            continue
                        del pending[ident]
                        data = json.loads(b"".join(parts[i] for i in range(count)))
                        if isinstance(data, dict):
                            yield data
                except (InvalidToken, ValueError, KeyError, IndexError, AttributeError):
                    continue
