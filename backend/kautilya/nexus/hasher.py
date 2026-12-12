"""Privacy-preserving salted SHA-256 entity tokenizer for Kautilya Nexus."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import os
import re
from dataclasses import dataclass
from typing import Dict, List, Optional

from kautilya.ingestion.validator import Account

NEXUS_DEFAULT_SALT = secrets.token_hex(32)  # ephemeral demo key, never a public constant
IDENTIFIER_TYPES = ("phone", "vpa", "sim_id", "device_id")


@dataclass(frozen=True)
class EntityToken:
    """Salted SHA-256 correlation token emitted by a state node (no raw PII)."""

    identifier_type: str
    token_hash: str
    raw_value: str
    masked_value: str


def get_nexus_salt(salt: Optional[str] = None) -> str:
    """Return explicit salt, env override, or deterministic demo salt."""
    if salt:
        return salt
    return os.environ.get("KAUTILYA_NEXUS_SALT", NEXUS_DEFAULT_SALT)


def normalize_identifier(kind: str, value: str) -> str:
    """Normalize phone, VPA, SIM ID, or device ID before hashing."""
    cleaned = value.strip()
    if kind == "phone":
        digits = re.sub(r"\D", "", cleaned)
        if len(digits) > 10:
            digits = digits[-10:]
        return digits
    if kind == "vpa":
        return cleaned.lower()
    return cleaned.upper()


def mask_identifier(kind: str, value: str) -> str:
    """Mask identifier for Viewer RBAC or privacy-preserving previews."""
    cleaned = value.strip()
    if not cleaned:
        return "—"
    if kind == "phone":
        digits = re.sub(r"\D", "", cleaned)
        return f"******{digits[-4:]}" if len(digits) >= 4 else "******"
    if kind == "vpa" and "@" in cleaned:
        user, domain = cleaned.split("@", 1)
        prefix = user[:2] if len(user) >= 2 else user[:1]
        return f"{prefix}***@{domain}"
    if len(cleaned) <= 4:
        return "*" * len(cleaned)
    return f"{cleaned[:3]}***{cleaned[-3:]}"


def hash_entity_token(kind: str, value: str, salt: Optional[str] = None) -> str:
    """Compute salted SHA-256 digest for a normalized entity identifier."""
    active_salt = get_nexus_salt(salt)
    normalized = normalize_identifier(kind, value)
    payload = f"v2|{kind}|{normalized}".encode("utf-8")
    return hmac.new(active_salt.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def extract_account_tokens(
    account: Account,
    overrides: Optional[Dict[str, str]] = None,
    salt: Optional[str] = None,
) -> List[EntityToken]:
    """Extract salted SHA-256 tokens from an Account and optional state-node metadata."""
    tokens: List[EntityToken] = []
    ovr = overrides or {}
    for kind in IDENTIFIER_TYPES:
        raw = getattr(account, kind, None) or ovr.get(kind)
        if not raw or not str(raw).strip():
            continue
        raw_str = str(raw).strip()
        tokens.append(
            EntityToken(
                identifier_type=kind,
                token_hash=hash_entity_token(kind, raw_str, salt=salt),
                raw_value=raw_str,
                masked_value=mask_identifier(kind, raw_str),
            )
        )
    return tokens
