"""One expiring review queue per case. Only server-generated text can enter it."""
from datetime import datetime, timezone
import hashlib
import json
from threading import Lock
from time import monotonic

from fastapi import HTTPException
from pydantic import BaseModel, Field

from kautilya.recovery.freeze_requests import compute_case_state_fingerprint

_pending = {}
_lock = Lock()


class Decision(BaseModel):
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    accept: bool


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def snapshot(case_id, case):
    return digest([compute_case_state_fingerprint(case_id, case), case.get("holds"),
                   sorted(case.get("approved_accounts", [])), case.get("owner")])


def offer(case_id, state, user, report, result):
    draft = dict(case_id=case_id, snapshot=state, author=user.username,
                 report=report, provider=result["mode"], text=result["text"],
                 sources=result["sources"], created=datetime.now(timezone.utc).isoformat())
    draft["digest"] = digest(draft)
    with _lock:
        now = monotonic()
        for key in list(_pending):
            if _pending[key][0] <= now:
                del _pending[key]
        if len(_pending) >= 100:
            del _pending[next(iter(_pending))]
        _pending[case_id] = (now + 900, draft)
    return draft["digest"]


def pending(case_id):
    with _lock:
        until, draft = _pending.get(case_id, (0, None))
        return draft if until > monotonic() else None


def decide(store, case_id, user, decision):
    with _lock:
        until, draft = _pending.get(case_id, (0, None))
        if until <= monotonic() or draft["digest"] != decision.digest:
            raise HTTPException(409, "Draft expired or replaced. Refresh and review again.")
        if draft["author"] == user.username:
            raise HTTPException(403, "Independent review required.")
        if decision.accept:
            case = store[case_id]
            version = store.get_revision(case_id)
            if not version or snapshot(case_id, case) != draft["snapshot"]:
                raise HTTPException(409, "Case changed. Generate a fresh narrative.")
            approved = dict(draft, reviewer=user.username, reviewed=datetime.now(timezone.utc).isoformat())
            store.save_metadata(case_id, case, version, reviewed_narrative=approved)
        del _pending[case_id]
        return draft


def approved_for(case_id, case):
    review = case.get("reviewed_narrative")
    if not review or review["snapshot"] != snapshot(case_id, case):
        return None
    original = {k:v for k,v in review.items() if k not in ("digest", "reviewer", "reviewed")}
    if digest(original) != review["digest"]:
        raise ValueError("Narrative content no longer matches the reviewed draft.")
    return review
