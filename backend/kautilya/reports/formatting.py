from __future__ import annotations

import hashlib
import io
import json
import re
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Optional
from zoneinfo import ZoneInfo

import qrcode

from kautilya.api.roles import mask_account

IST = ZoneInfo("Asia/Kolkata")
MONTHS = (
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
)
ENTITY_DIR_PATH = Path(__file__).resolve().parent / "entity_directory.json"


def format_inr(amount: int) -> str:
    if isinstance(amount, bool) or not isinstance(amount, int):
        raise TypeError("Money amounts must be integer rupees")
    sign = "-" if amount < 0 else ""
    digits = str(abs(amount))
    if len(digits) <= 3:
        return f"{sign}₹{digits}"
    last3 = digits[-3:]
    rest = digits[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    grouped = ",".join(reversed(groups)) + "," + last3
    return f"{sign}₹{grouped}"


def format_ist_timestamp(iso_ts: Optional[str] = None) -> str:
    if iso_ts is None or not str(iso_ts).strip():
        dt = datetime.now(timezone.utc).astimezone(IST)
    else:
        raw = str(iso_ts).strip()
        if raw.endswith("Z") or raw.endswith("z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is not None:
            dt = dt.astimezone(IST)
        else:
            dt = dt.replace(tzinfo=IST)
    mon = MONTHS[dt.month - 1]
    return f"{dt.day} {mon} {dt.year}, {dt.hour:02d}:{dt.minute:02d} IST"


@lru_cache(maxsize=1)
def load_entity_directory() -> Dict[str, Dict[str, Any]]:
    if not ENTITY_DIR_PATH.exists():
        return {}
    with open(ENTITY_DIR_PATH, "r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return {k: v for k, v in raw.items() if not str(k).startswith("_")}


def mask_initials(name: str) -> str:
    parts = [re.sub(r"[^A-Za-z0-9]", "", p) for p in name.split() if p]
    return " ".join(f"{p[0].upper()}." for p in parts if p)


def resolve_entity(account_id: str, is_viewer: bool) -> Dict[str, Any]:
    directory = load_entity_directory()
    entry = directory.get(account_id)
    id_ref = mask_account(account_id) if is_viewer else account_id
    if not entry:
        return {
            "account_id": id_ref,
            "raw_account_id": account_id,
            "display_name": id_ref,
            "entity_type": None,
            "bank_name": "Unmapped Institution",
            "masked_account": id_ref,
            "ifsc_code": "—",
            "wallet_address": None,
            "city": None,
            "kyc_status": None,
        }
    raw_name = str(entry.get("display_name") or id_ref)
    display_name = mask_initials(raw_name) if is_viewer else raw_name
    raw_ifsc = entry.get("ifsc_code")
    ifsc_out = (
        f"{raw_ifsc[:4]}*******" if (is_viewer and raw_ifsc) else (raw_ifsc or "—")
    )
    raw_wallet = entry.get("wallet_address")
    wallet_out = mask_account(raw_wallet) if (is_viewer and raw_wallet) else raw_wallet
    masked_acct = entry.get("masked_account") or id_ref
    return {
        "account_id": id_ref,
        "raw_account_id": account_id,
        "display_name": display_name,
        "entity_type": entry.get("entity_type"),
        "bank_name": entry.get("bank_name") or "Unmapped Institution",
        "masked_account": masked_acct,
        "ifsc_code": ifsc_out,
        "wallet_address": wallet_out,
        "city": None if is_viewer else entry.get("city"),
        "kyc_status": entry.get("kyc_status"),
    }


def compute_content_hash(payload: Any) -> str:
    canonical = json.dumps(payload, sort_keys=True, default=str, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def build_qr_payload(case_id: str, report_number: str, content_hash: str) -> str:
    return json.dumps(
        {
            "case_id": case_id,
            "report_number": report_number,
            "content_hash": content_hash,
        },
        sort_keys=True,
        separators=(",", ":"),
    )


def make_qr_png_bytes(payload_str: str, box_size: int = 10) -> bytes:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=box_size,
        border=4,
    )
    # Keep one byte segment: mixed numeric segments in hex digests confuse
    # some offline scanners even when the encoded symbol is valid.
    qr.add_data(payload_str, optimize=0)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_qr_svg(payload_str: str) -> str:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=1,
        border=4,
    )
    qr.add_data(payload_str, optimize=0)
    qr.make(fit=True)
    matrix = qr.get_matrix()
    size = len(matrix)
    rects = []
    for r, row in enumerate(matrix):
        for c, val in enumerate(row):
            if val:
                rects.append(f'<rect x="{c}" y="{r}" width="1" height="1" fill="#0B0F17"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'width="88" height="88" shape-rendering="crispEdges">'
        f'<rect width="{size}" height="{size}" fill="#FFFFFF"/>'
        f'{"".join(rects)}</svg>'
    )
