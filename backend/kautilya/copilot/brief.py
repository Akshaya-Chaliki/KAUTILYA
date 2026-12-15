"""Read-only case snapshots and bounded, single-flight local drafting."""
import json
import re
from threading import Lock
from time import monotonic
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field

from kautilya import config
from kautilya.drafting.llm_client import generate
from kautilya.legal_rag.rag import get_legal_rag
from kautilya.llm.base import NotConfigured
from kautilya.reports.formatting import format_inr


class BriefRequest(BaseModel):
    task: Literal["summary", "trail", "risk", "supervisor", "freeze", "legal", "ask"]
    account: str = Field(default="", max_length=256)
    question: str = Field(default="", max_length=600)


_slot = Lock()
_stats_lock = Lock()
_stats = {"requests": 0, "generated": 0, "fallbacks": 0, "elapsed_ms": 0}


def metrics():
    with _stats_lock:
        return dict(_stats)


def status():
    state = "offline"
    host = config.OLLAMA_HOST.rstrip("/")
    if host in {"http://127.0.0.1:11434", "http://localhost:11434"} and config.OLLAMA_MODEL == "qwen3:4b":
        try:
            response = httpx.get(host + "/api/tags", timeout=2, trust_env=False)
            response.raise_for_status()
            models = response.json()["models"]
            state = "ready" if any(m["name"] == "qwen3:4b" for m in models) else "missing"
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            pass
    return {"state": state, "metrics": metrics()}


def sources(case, req):
    res = case["result"]
    recovery = res["recovery"]
    targets = {item.account_id: item for item in res["freeze_list"]}
    account = req.account
    rows = []

    def add(label, detail):
        rows.append({"label": label, "detail": detail})

    if req.task == "legal":
        if not req.question.strip():
            raise HTTPException(422, "Enter a legal search phrase.")
        hits = get_legal_rag().query_with_citations(
            req.question.strip(), top_k=3, threshold=0.05, verified_only=True)
        for hit in hits:
            add(f"{hit['document']} · {hit['section']} · {hit['chunk_id']}", hit["text"])
        return rows

    if req.task in ("summary", "supervisor"):
        add("Recovery estimate", f"Reported loss {format_inr(recovery.total_victim_loss)}. "
            f"Potential recovery {format_inr(recovery.total_recoverable)}. "
            "This estimate does not confirm a bank hold.")
        add("Ledger", f"{len(case['transactions'])} transfers across {len(res['features'])} accounts.")
        add("Freeze queue", f"{len(targets)} candidates for review.")
        if req.task == "supervisor":
            approved = set(case.get("approved_accounts", []))
            add("Approval review", f"{len(targets.keys() & approved)} candidates approved. "
                f"{len(targets.keys() - approved)} without approval.")
            if targets:
                lead = next(iter(targets.values()))
                add("First queue entry", f"{lead.account_id} · {format_inr(lead.balance)} estimated.")
        return rows

    if account not in res["features"]:
        raise HTTPException(404, "Select an account in this case.")
    feat = res["features"][account]
    if req.task == "trail":
        transfers = [t for t in case["transactions"] if account in (t.from_account, t.to_account)]
        add("Ledger totals", f"{account} received {format_inr(feat.inflow)} and sent "
            f"{format_inr(feat.outflow)}. Showing {min(6,len(transfers))} of {len(transfers)} transfers.")
        for t in transfers[:6]:
            add(str(t.txn_id), f"{t.from_account} → {t.to_account} · {format_inr(t.amount)}")
        return rows

    if req.task == "freeze":
        if account not in targets:
            raise HTTPException(422, "Select an account on the freeze candidate list.")
        add("Freeze review", f"Review {account} for a potential hold of "
            f"{format_inr(targets[account].balance)}. Bank availability requires confirmation.")
    score = config.round_risk_score(res["scores"].get(account, 0))
    add("Risk engine", f"{account} scored {score}. Inflow {format_inr(feat.inflow)}, "
        f"outflow {format_inr(feat.outflow)}, unrelated senders {feat.unrelated_senders}.")
    flags = res["rule_flags"].get(account, [])
    for flag in flags[:5]:
        add(flag.name, flag.reason)
    if not flags:
        add("Rules", "No rule flags recorded. Review the underlying features.")
    return rows


def question_sources(case, question, graph):
    """Use the server's graph answer and select related facts from this case only."""
    rows = []
    if graph.accepted:
        data = graph.data
        if graph.error:
            return []
        if graph.intent == "senders_to_node" and isinstance(data, list):
            hours = graph.parameters.get("window_hours")
            scope = f" over {hours} hours" if hours is not None else ""
            count = len(data)
            node = graph.parameters["node"]
            intro = (f"{count} {'account' if count == 1 else 'accounts'} sent money to {node}{scope}."
                     if count else f"No matching transfers to {node}{scope} were found in this ledger.")
            if count > 12:
                intro += " The 12 largest senders are listed here."
            rows.append({"label": "Incoming transfers", "detail": intro})
            for item in data[:12]:
                ids = ", ".join(map(str, item.get("txn_ids", [])[:5]))
                rows.append({"label": item["sender"],
                             "detail": format_inr(item["amount"]) + (f" ({ids})" if ids else "")})
            return rows
        if isinstance(data, list):
            data = data[:12]
        rows.append({"label": graph.description + " (up to 12 rows)",
                     "detail": json.dumps(data, ensure_ascii=False, default=str)})
    tokens = set(re.findall(r"[\w-]+", question.casefold()))
    accounts = [a for a in case["result"]["features"] if a.casefold() in tokens]
    if not accounts and graph.accepted:
        node = graph.parameters.get("node")
        if node in case["result"]["features"]:
            accounts = [node]
    if not graph.accepted:
        for account in accounts[:2]:
            for task in ("risk", "trail"):
                rows.extend(sources(case, BriefRequest(task=task, account=account)))
        if not accounts and tokens.intersection({"trail", "money", "transfers", "flow", "transactions"}):
            for t in case["transactions"][:14]:
                rows.append({"label": str(t.txn_id),
                             "detail": f"{t.from_account} → {t.to_account} · {format_inr(t.amount)}"})
    overview = "summary" if not tokens.intersection({"approval", "approved", "queue", "candidates"}) else "supervisor"
    rows.extend(sources(case, BriefRequest(task=overview)))
    return rows


def draft(rows, task, question=""):
    started = monotonic()
    record = "\n".join(f"{r['label']} — {r['detail']}" for r in rows)
    reason = ""
    text = ""
    if task == "ask" and rows and rows[0]["label"] == "Incoming transfers":
        # Exact sender answers need no inference or interpretation of direction.
        lines = [rows[0]["detail"]]
        lines.extend(f"{r['label']} sent {r['detail']}." for r in rows[1:])
        return dict(mode="ledger", text="\n".join(lines), sources=rows,
                    elapsed_ms=0, reason="", metrics=metrics())
    if not rows:
        reason = ("No verified passage matched. Try another search phrase." if task == "legal"
                  else "No reliable query result. Check the account and time window.")
    elif len(record.encode("utf8")) > 6500:
        reason = "Source record exceeds the local draft limit."
    elif not _slot.acquire(blocking=False):
        reason = "The laptop is generating another draft."
    else:
        try:
            instruction = (f"Answer this question using the records: {question}" if question
                           else f"Explain these records for a {task} review.")
            text = generate(config.OLLAMA_HOST, config.OLLAMA_MODEL,
                            f"Evidence from the case:\n{record}\n\n{instruction}\n"
                            "State the answer in the summary field. Explain only what was asked. "
                            "For recovery estimates explain why bank confirmation matters. "
                            "Do not repeat the question.")
            if question and text.strip().casefold() == question.strip().casefold():
                reason = "The model repeated the question. Review the matching records."
            def numbers(value):
                return set(re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", value)))
            if not numbers(text) <= numbers(record) or len(text) > 900:
                reason = "The draft failed the number or length check."
        except NotConfigured:
            reason = "Local Qwen unavailable or response incomplete."
        finally:
            _slot.release()
    elapsed = round((monotonic() - started) * 1000)
    with _stats_lock:
        _stats["requests"] += 1
        _stats["fallbacks" if reason else "generated"] += 1
        _stats["elapsed_ms"] += elapsed
    return dict(mode="template" if reason else "qwen", reason=reason, elapsed_ms=elapsed,
                text=record if reason else text, sources=rows, metrics=metrics())

