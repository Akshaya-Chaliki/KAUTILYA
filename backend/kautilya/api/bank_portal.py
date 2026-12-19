"""Email possession grants one demo response for a single signed letter."""
import base64
import hashlib
import io
import json
import secrets
import time
from datetime import datetime, timezone

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field, StrictInt
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4

from kautilya.api.roles import get_current_user, require_supervisor
from kautilya.audit.log import audit_log


def connect(store):
    db = store._connect()
    db.execute("""CREATE TABLE IF NOT EXISTS demo_bank_replies(
        request_id TEXT, bank TEXT, digest TEXT UNIQUE, expires INTEGER,
        reply TEXT, PRIMARY KEY(request_id, bank))""")
    return db


def invite(store, request_id, bank):
    token = secrets.token_urlsafe(32)
    with connect(store) as db:
        db.execute("""INSERT INTO demo_bank_replies VALUES (?,?,?,?,NULL)
            ON CONFLICT(request_id,bank) DO UPDATE SET digest=excluded.digest,
            expires=excluded.expires WHERE reply IS NULL""",
            (request_id, bank, hashlib.sha256(token.encode()).hexdigest(), int(time.time()) + 86400))
    return "http://127.0.0.1:5173/#bank/" + token


class Access(BaseModel):
    token: str = Field(min_length=43, max_length=43)


class Reply(Access):
    reference: str = Field(pattern=r"^[A-Za-z0-9./_-]{3,60}$")
    amounts: dict[str, StrictInt]
    reason: str = Field(default="", max_length=300)


def resolve(store, token):
    digest = hashlib.sha256(token.encode()).hexdigest()
    with connect(store) as db:
        row = db.execute("SELECT request_id,bank FROM demo_bank_replies WHERE digest=? AND expires>? AND reply IS NULL",
                         (digest, time.time())).fetchone()
    if not row:
        raise HTTPException(410, "This link has expired or was already used.")
    rec = store.get(row[0])
    if not rec or rec.status != "DISPATCHED":
        raise HTTPException(409, "This request is not open for replies. Check with the supervisor.")
    targets = {t["account_id"]: t["held_amount"] for t in rec.target_accounts if t["bank_name"] == row[1]}
    return rec, row[1], targets, digest


def receipt(reply, others=()):
    out = io.BytesIO()
    pdf = Canvas(out, pagesize=A4)
    for item in [reply, *others]:
        if item is not reply:
            pdf.showPage()
        draw_reply(pdf, item)
    pdf.save()
    return base64.b64encode(out.getvalue()).decode()


def draw_reply(pdf, reply):
    lines = ["KAUTILYA   /   DEMO BANK ACKNOWLEDGMENT", reply["bank"], reply["request_id"],
             reply["timestamp"], "Reference " + reply["reference"], reply["decision"],
             "Amounts reported in INR"]
    lines.extend(f"{key}    {amount:,}" for key, amount in reply["amounts"].items())
    lines.extend(reply["reason"][i:i+72] for i in range(0, len(reply["reason"]), 72))
    for i, line in enumerate(lines):
        if i and i % 38 == 0:
            pdf.showPage()
        pdf.setFont("Helvetica", 11)
        pdf.drawString(40, 790 - 18 * (i % 38), line)


def check_amounts(store, request_id, amounts):
    with connect(store) as db:
        rows = db.execute("SELECT reply FROM demo_bank_replies WHERE request_id=?", (request_id,)).fetchall()
    for row in rows:
        if not row[0]:
            raise HTTPException(409, "Wait for all invited bank responses before finalizing holds.")
        if any(amounts.get(key) != value for key, value in json.loads(row[0])["amounts"].items()):
            raise HTTPException(409, "Amounts must match the bank responses, including any rejected accounts.")


def register(router, provider, visible):
    @router.post("/bank/access")
    def access(body: Access):
        rec, bank, targets, _ = resolve(provider(), body.token)
        return dict(bank=bank, targets=targets, request_id=rec.id)

    @router.post("/bank/respond")
    def respond(body: Reply):
        store = provider()
        rec, bank, targets, digest = resolve(store, body.token)
        if not targets or targets.keys() != body.amounts.keys() or any(
                v < 0 or v > targets[k] for k, v in body.amounts.items()):
            raise HTTPException(422, "Enter a whole rupee amount within each requested limit.")
        total = sum(body.amounts.values())
        decision = "Rejected" if not total else "Full" if body.amounts == targets else "Partial"
        if decision != "Full" and not body.reason.strip():
            raise HTTPException(422, "Explain the shortfall or rejection.")
        data = dict(request_id=rec.id, bank=bank, decision=decision, reference=body.reference,
                    amounts=body.amounts, reason=body.reason.strip(), timestamp=datetime.now(timezone.utc).isoformat())
        raw = json.dumps(data, sort_keys=True)
        with connect(store) as db:
            change = db.execute("""UPDATE demo_bank_replies SET reply=? WHERE digest=? AND reply IS NULL
                AND expires>? AND EXISTS (SELECT 1 FROM freeze_requests WHERE id=? AND status='DISPATCHED')""",
                (raw, digest, time.time(), rec.id))
            if not change.rowcount:
                raise HTTPException(409, "The request is closed or already answered.")
        audit_log.log_action("demo_bank_response", bank, case_id=rec.case_id,
                             details=dict(request_id=rec.id, decision=decision, amount=total,
                                          sha256=hashlib.sha256(raw.encode()).hexdigest()))
        return dict(decision=decision, total=total, receipt=receipt(data))

    @router.post("/{request_id}/bank-review")
    def review(request_id: str, user=Depends(require_supervisor)):
        with connect(provider()) as db:
            rows = db.execute("SELECT reply FROM demo_bank_replies WHERE request_id=? ORDER BY bank", (request_id,)).fetchall()
        if not rows or any(not r[0] for r in rows):
            raise HTTPException(409, "Waiting for the remaining bank responses.")
        items = [json.loads(r[0]) for r in rows]
        return dict(amounts={k: n for item in items for k, n in item["amounts"].items()},
                    reference=" / ".join(item["reference"] for item in items),
                    date=min(item["timestamp"][:10] for item in items),
                    pdf=receipt(items[0], items[1:]))

    @router.get("/{request_id}/bank-replies")
    def replies(request_id: str, user=Depends(get_current_user)):
        if user.role not in ("supervisor", "investigator"):
            raise HTTPException(403, "Officer access required")
        store = provider()
        record = store.get(request_id)
        if not record:
            raise HTTPException(404, "Freeze request not found")
        if not visible(record, user) or (user.role == "investigator" and record.created_by != user.username):
            raise HTTPException(403, "Case access required")
        with connect(store) as db:
            rows = db.execute("SELECT bank,reply FROM demo_bank_replies WHERE request_id=?", (request_id,)).fetchall()
        return [dict(bank=bank, reply=json.loads(raw) if raw else None,
                     pdf=receipt(json.loads(raw)) if raw and user.role == "supervisor" else None)
                for bank, raw in rows]
