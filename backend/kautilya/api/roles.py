"""Role-based access control for the Kautilya API.

Three roles:
- **viewer**: read-only, sees masked account numbers / phones.
- **investigator**: read + alert triage, cannot approve freezes.
- **supervisor**: full access, can approve freezes.

The role is passed in the ``X-Kautilya-Role`` header.  Missing or
unrecognised values default to ``viewer`` (least privilege).
"""

from __future__ import annotations

import enum
import re
from typing import Optional

from fastapi import Header, HTTPException


class Role(str, enum.Enum):
    VIEWER = "viewer"
    INVESTIGATOR = "investigator"
    SUPERVISOR = "supervisor"


# ── FastAPI dependency ───────────────────────────────────────────────


def get_role(x_kautilya_role: Optional[str] = Header(default=None)) -> Role:
    """Extract the caller's role from the request header.

    Defaults to ``viewer`` when the header is absent or unrecognised.
    """
    if x_kautilya_role is None:
        return Role.VIEWER
    try:
        return Role(x_kautilya_role.lower())
    except ValueError:
        return Role.VIEWER


def require_supervisor(
    x_kautilya_role: Optional[str] = Header(default=None),
) -> Role:
    """Dependency that rejects non-supervisor callers with 403."""
    role = get_role(x_kautilya_role)
    if role != Role.SUPERVISOR:
        raise HTTPException(
            status_code=403,
            detail="Only a supervisor may approve freeze orders",
        )
    return role


# ── Masking utilities ────────────────────────────────────────────────


def mask_account(account_id: str) -> str:
    """Mask an account ID: show only the last 4 characters.

    >>> mask_account("1234567890")
    '******7890'
    >>> mask_account("AB")
    '**'
    """
    if len(account_id) <= 4:
        return "*" * len(account_id)
    return "*" * (len(account_id) - 4) + account_id[-4:]


def mask_phone(phone: Optional[str]) -> Optional[str]:
    """Mask a phone number: show only the last 4 digits.

    >>> mask_phone("+919876543210")
    '*********3210'
    >>> mask_phone(None)
    """
    if phone is None:
        return None
    if len(phone) <= 4:
        return "*" * len(phone)
    return "*" * (len(phone) - 4) + phone[-4:]


_PAN_RE = re.compile(r"[A-Z]{5}\d{4}[A-Z]")


def mask_pan(pan: Optional[str]) -> Optional[str]:
    """Mask a PAN (Permanent Account Number).

    >>> mask_pan("ABCDE1234F")
    'XXXXX1234X'
    """
    if pan is None:
        return None
    if _PAN_RE.fullmatch(pan):
        return "XXXXX" + pan[5:9] + "X"
    return "*" * len(pan)
