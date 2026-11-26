from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Optional

HOLD_DAYS = 90
SHO_NOTICE_LEAD_DAYS = 15
MAX_EXTENSION_DAYS = 90

STATUS_ACTIVE = "active"
STATUS_NOTICE_DUE = "notice due"
STATUS_EXPIRED = "expired"
STATUS_EXTENDED = "extended"
STATUS_COVERED = "covered by legal direction"


@dataclass
class HoldDeadlineStatus:
    account_id: str
    start_date: str
    base_expiry_date: str
    expiry_date: str
    sho_notice_due_date: str
    as_of_date: str
    days_remaining: int
    days_to_notice: int
    extension_days: int
    covered_by_legal_direction: bool
    legal_direction_ref: Optional[str]
    status: str


def evaluate_hold_deadline(
    account_id: str,
    start_date: date,
    as_of: Optional[date] = None,
    extension_days: int = 0,
    covered_by_legal_direction: bool = False,
    legal_direction_ref: Optional[str] = None,
) -> HoldDeadlineStatus:
    if extension_days < 0 or extension_days > MAX_EXTENSION_DAYS:
        raise ValueError(
            f"extension_days must be between 0 and {MAX_EXTENSION_DAYS}"
        )

    ref_date = as_of or date.today()
    base_expiry = start_date + timedelta(days=HOLD_DAYS)
    expiry = base_expiry + timedelta(days=extension_days)
    notice_due = expiry - timedelta(days=SHO_NOTICE_LEAD_DAYS)
    days_remaining = (expiry - ref_date).days
    days_to_notice = (notice_due - ref_date).days

    if covered_by_legal_direction:
        status = STATUS_COVERED
    elif ref_date >= expiry:
        status = STATUS_EXPIRED
    elif ref_date >= notice_due:
        status = STATUS_NOTICE_DUE
    elif extension_days > 0:
        status = STATUS_EXTENDED
    else:
        status = STATUS_ACTIVE

    return HoldDeadlineStatus(
        account_id=account_id,
        start_date=start_date.isoformat(),
        base_expiry_date=base_expiry.isoformat(),
        expiry_date=expiry.isoformat(),
        sho_notice_due_date=notice_due.isoformat(),
        as_of_date=ref_date.isoformat(),
        days_remaining=days_remaining,
        days_to_notice=days_to_notice,
        extension_days=extension_days,
        covered_by_legal_direction=covered_by_legal_direction,
        legal_direction_ref=legal_direction_ref,
        status=status,
    )
