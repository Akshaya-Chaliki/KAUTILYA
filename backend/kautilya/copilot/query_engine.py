"""Natural-language copilot: keyword/intent matching onto read-only graph queries.

NO LLM is used. The copilot recognises a fixed set of intents via keyword
matching and maps them to parameterised, read-only queries over the case
ledger, graph, and investigation state. It validates parameters, shows the
query plan (including explicit timezone and resolved time window) before and
after execution, filters individual raw transfers prior to aggregation, and
rejects everything outside the allow-list.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone, tzinfo
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import networkx as nx

DEFAULT_TIMEZONE_NAME = "Asia/Kolkata"
DEFAULT_TIMEZONE = timezone(timedelta(hours=5, minutes=30))

_DATE_ONLY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_MIDNIGHT_24_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2})[T ]24:00(?::00(?:\.0{1,6})?)?([Zz]|[+-]\d{2}:?\d{2})?$"
)
_COMPACT_OFFSET_RE = re.compile(r"([+-]\d{2})(\d{2})$")
_OFFSET_SPEC_RE = re.compile(r"^(?:UTC)?([+-])(\d{2}):?(\d{2})$", re.IGNORECASE)
_ISO_TOKEN_RE = re.compile(
    r"(?<!\d)(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:[Zz]|[+-]\d{2}:?\d{2})?)?)(?!\d)"
)
_MONTHS: Dict[str, int] = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}
_MONTH_PATTERN = (
    r"jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
)
_DMY_DATE_RE = re.compile(
    rf"\b(\d{{1,2}})\s+({_MONTH_PATTERN}),?\s+(\d{{4}})\b",
    re.IGNORECASE,
)
_MDY_DATE_RE = re.compile(
    rf"\b({_MONTH_PATTERN})\s+(\d{{1,2}}),?\s+(\d{{4}})\b",
    re.IGNORECASE,
)
_WRITE_VERB_RE = re.compile(
    r"\b(?:freeze|unfreeze|approve|reject|delete|drop|update|insert|modify|"
    r"dispatch|reverse|refund)\b",
    re.IGNORECASE,
)
_NON_NODE_TOKENS = frozenset(
    {
        "UTC", "GMT", "IST", "WHO", "WHAT", "WHICH", "SHOW", "LIST", "FIND",
        "GET", "ALL", "THE", "AND", "FOR", "FROM", "INTO", "ONTO", "WITH",
        "BETWEEN", "BEFORE", "AFTER", "SINCE", "UNTIL", "TILL", "LAST", "PAST",
        "ONLY", "HOUR", "HOURS", "DAY", "DAYS", "INR", "RS", "UPI", "NEFT",
        "RTGS", "IMPS", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL",
        "AUG", "SEP", "OCT", "NOV", "DEC",
    }
)
_MAX_UTC = datetime.max.replace(tzinfo=timezone.utc)


@dataclass
class QueryPlan:
    """A validated, human-readable description of the query before execution."""

    intent: str
    description: str
    parameters: Dict[str, Any]
    accepted: bool
    rejection_reason: Optional[str] = None


@dataclass
class CopilotResult:
    """Result of a copilot query execution."""

    plan: QueryPlan
    data: Any = None
    error: Optional[str] = None


# ── Timestamp & timezone helpers ─────────────────────────────────────

def _normalize_offset(raw: str) -> str:
    s = raw.strip()
    if s.endswith(("Z", "z")):
        s = s[:-1] + "+00:00"
    return _COMPACT_OFFSET_RE.sub(r"\1:\2", s)


def _is_explicit_utc(raw: Optional[str]) -> bool:
    if not raw:
        return False
    return raw.strip().endswith(("Z", "z", "+00:00", "-00:00", "+0000", "-0000"))


def resolve_timezone(
    tz_spec: Optional[str],
    fallback_tz: tzinfo = DEFAULT_TIMEZONE,
    fallback_name: str = DEFAULT_TIMEZONE_NAME,
) -> Tuple[tzinfo, str]:
    """Resolve a timezone name or fixed UTC offset to (tzinfo, canonical_label)."""
    if not tz_spec or not str(tz_spec).strip():
        return fallback_tz, fallback_name

    clean = str(tz_spec).strip()
    upper = clean.upper()
    if upper in {"UTC", "GMT", "Z"}:
        return timezone.utc, "UTC"
    if upper in {"IST", "ASIA/KOLKATA", "ASIA/CALCUTTA"}:
        return DEFAULT_TIMEZONE, DEFAULT_TIMEZONE_NAME

    m = _OFFSET_SPEC_RE.match(clean)
    if m:
        sign = 1 if m.group(1) == "+" else -1
        hours, minutes = int(m.group(2)), int(m.group(3))
        if hours > 23 or minutes > 59:
            raise ValueError(f"Invalid UTC offset timezone: '{tz_spec}'.")
        delta = timedelta(hours=hours, minutes=minutes) * sign
        if delta == timedelta(0):
            return timezone.utc, "UTC"
        return timezone(delta), f"UTC{m.group(1)}{hours:02d}:{minutes:02d}"

    try:
        return ZoneInfo(clean), clean
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError(f"Unsupported timezone: '{tz_spec}'.") from exc


def parse_timestamp(
    raw: str,
    default_tz: tzinfo = DEFAULT_TIMEZONE,
    *,
    is_end_bound: bool = False,
) -> datetime:
    """Parse an ISO-8601 date or datetime into a UTC-aware datetime.

    Naive values inherit ``default_tz``. Date-only values (``YYYY-MM-DD``)
    expand to ``00:00:00`` for lower bounds and ``23:59:59.999999`` for upper
    bounds in ``default_tz``.
    """
    s = (raw or "").strip()
    if not s:
        raise ValueError("Empty timestamp.")

    m24 = _MIDNIGHT_24_RE.match(s)
    if m24:
        tz_part = _normalize_offset(m24.group(2) or "")
        dt = datetime.fromisoformat(f"{m24.group(1)}T00:00:00{tz_part}") + timedelta(days=1)
    elif _DATE_ONLY_RE.match(s):
        suffix = "T23:59:59.999999" if is_end_bound else "T00:00:00"
        dt = datetime.fromisoformat(f"{s}{suffix}")
    else:
        dt = datetime.fromisoformat(_normalize_offset(s))

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=default_tz)
    return dt.astimezone(timezone.utc)


def _try_parse_timestamp(
    raw: str,
    default_tz: tzinfo = DEFAULT_TIMEZONE,
) -> Optional[datetime]:
    try:
        return parse_timestamp(raw, default_tz=default_tz, is_end_bound=False)
    except ValueError:
        return None


def _read_field(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _normalize_record(item: Any) -> Dict[str, Any]:
    raw_ids = _read_field(item, "txn_ids")
    if isinstance(raw_ids, list):
        txn_ids = [str(x) for x in raw_ids if x]
    else:
        tid = _read_field(item, "txn_id")
        txn_ids = [str(tid)] if tid else []

    return {
        "from_account": str(_read_field(item, "from_account", "")),
        "to_account": str(_read_field(item, "to_account", "")),
        "amount": _read_field(item, "amount", 0),
        "timestamp": str(_read_field(item, "timestamp", "") or ""),
        "txn_ids": txn_ids,
    }


def _resolve_ledger_records(
    G: nx.DiGraph,
    transactions: Optional[Sequence[Any]] = None,
) -> List[Dict[str, Any]]:
    """Return raw individual transfer records for exact ledger filtering.

    Precedence:
      1. Explicit ``transactions`` sequence supplied by the caller.
      2. Graph-level ``G.graph["transactions"]`` recorded by ``build_graph()``.
      3. Edge-level records (for hand-built ``nx.DiGraph`` instances in tests).
    """
    if transactions is not None:
        return [_normalize_record(item) for item in transactions]

    graph_txns = G.graph.get("transactions")
    if graph_txns is not None:
        return [_normalize_record(item) for item in graph_txns]

    records: List[Dict[str, Any]] = []
    for pred, succ, data in G.edges(data=True):
        edge_txns = data.get("transactions")
        if isinstance(edge_txns, list):
            records.extend(_normalize_record(item) for item in edge_txns)
        else:
            raw_ids = data.get("txn_ids")
            if isinstance(raw_ids, list):
                txn_ids = [str(x) for x in raw_ids if x]
            elif data.get("txn_id"):
                txn_ids = [str(data["txn_id"])]
            else:
                txn_ids = []
            records.append(
                {
                    "from_account": str(pred),
                    "to_account": str(succ),
                    "amount": data.get("amount", 0),
                    "timestamp": str(data.get("timestamp", "") or ""),
                    "txn_ids": txn_ids,
                }
            )
    return records


# ── Intent definitions ───────────────────────────────────────────────

INTENTS = {
    "senders_to_node": {
        "keywords": [
            "senders to",
            "who sent money to",
            "sent money to",
            "inflow to",
            "incoming to",
            "transfers to",
        ],
        "description": (
            "List all accounts that sent money to a specific node, "
            "optionally filtered on individual transfer timestamps in a time window."
        ),
        "params": ["node"],
        "optional_params": ["start_time", "end_time"],
    },
    "accounts_connected_to": {
        "keywords": ["connected to", "linked to", "neighbours of", "neighbors of", "related to"],
        "description": "List all accounts directly connected (in or out) to a specific node.",
        "params": ["node"],
        "optional_params": [],
    },
    "shared_directors": {
        "keywords": ["shared director", "same director", "common director"],
        "description": "Find accounts sharing the same director or beneficial owner.",
        "params": [],
        "optional_params": ["node"],
    },
    "shared_devices": {
        "keywords": ["shared device", "same device", "common device", "device controlling"],
        "description": "Find accounts sharing the same device_id or hardware hash.",
        "params": [],
        "optional_params": ["node"],
    },
    "top_collectors": {
        "keywords": [
            "top collector",
            "suspected collector",
            "biggest collector",
            "highest inflow",
            "most money received",
        ],
        "description": "List the top accounts by total inflow (weighted in-degree).",
        "params": [],
        "optional_params": ["top_k"],
    },
}


def _extract_node_param(query: str) -> Optional[str]:
    """Extract an account/node identifier from the query string."""
    quoted = re.findall(r'["\']([^"\']+)["\']', query)
    if quoted:
        return quoted[0]

    # Prefer explicit target prepositions so "transfers from AA to ZZ" picks "ZZ"
    targeted = re.findall(
        r"\b(?:to|of|for|node|account)\s+([A-Z][A-Z0-9_]{0,30})\b",
        query,
    )
    for tok in targeted:
        if tok not in _NON_NODE_TOKENS:
            return tok

    ids = re.findall(r"\b([A-Z][A-Z0-9_]{1,30})\b", query)
    for tok in ids:
        if tok not in _NON_NODE_TOKENS:
            return tok

    from_targeted = re.findall(r"\bfrom\s+([A-Z][A-Z0-9_]{0,30})\b", query)
    for tok in from_targeted:
        if tok not in _NON_NODE_TOKENS:
            return tok

    # Fallback: standalone single uppercase letter (excluding "I" and "A")
    single = re.findall(r"\b([B-HJ-Z])\b", query)
    if single:
        return single[0]

    return None


def _find_date_tokens(query: str) -> List[Tuple[int, int, str]]:
    """Locate ISO-8601 timestamps/dates (or explicit-year month dates) with spans."""
    iso_hits = [(m.start(), m.end(), m.group(1)) for m in _ISO_TOKEN_RE.finditer(query)]
    if iso_hits:
        return iso_hits

    hits: List[Tuple[int, int, str]] = []
    for m in _DMY_DATE_RE.finditer(query):
        day_val, month_str, year_val = int(m.group(1)), m.group(2), int(m.group(3))
        month_val = _MONTHS[month_str.lower()[:3]]
        try:
            iso_day = date(year_val, month_val, day_val).isoformat()
            hits.append((m.start(), m.end(), iso_day))
        except ValueError:
            continue

    for m in _MDY_DATE_RE.finditer(query):
        if any(not (m.end() <= s or m.start() >= e) for s, e, _ in hits):
            continue
        month_str, day_val, year_val = m.group(1), int(m.group(2)), int(m.group(3))
        month_val = _MONTHS[month_str.lower()[:3]]
        try:
            iso_day = date(year_val, month_val, day_val).isoformat()
            hits.append((m.start(), m.end(), iso_day))
        except ValueError:
            continue

    hits.sort(key=lambda h: h[0])
    return hits


def _extract_timezone_hint(query: str) -> Optional[str]:
    if re.search(r"\b(?:UTC|GMT)\b", query) or re.search(r"\bin\s+(?:utc|gmt)\b", query.lower()):
        return "UTC"
    if re.search(r"\bIST\b", query) or "asia/kolkata" in query.lower():
        return DEFAULT_TIMEZONE_NAME
    return None


def _extract_time_params(query: str) -> Dict[str, Any]:
    """Extract optional time window parameters and explicit timezone hint."""
    params: Dict[str, Any] = {"start_time": None, "end_time": None}
    matches = _find_date_tokens(query)

    if len(matches) >= 2:
        params["start_time"] = matches[0][2]
        params["end_time"] = matches[1][2]
    elif len(matches) == 1:
        m_start, m_end, token = matches[0]
        prefix = query[:m_start].lower()
        suffix = query[m_end:].lower()
        if re.search(r"\b(?:before|until|till|up\s+to|by)\s+$", prefix):
            params["end_time"] = token
        elif _DATE_ONLY_RE.match(token) and (
            re.search(r"\b(?:on|for|during)\s+$", prefix)
            or re.match(r"^\s+only\b", suffix)
        ):
            params["start_time"] = token
            params["end_time"] = token
        elif not _DATE_ONLY_RE.match(token) and re.search(r"\bat\s+$", prefix):
            params["start_time"] = token
            params["end_time"] = token
        else:
            params["start_time"] = token

    q_lower = query.lower()
    hours_match = re.search(r"\b(?:in|last|past|within)(?:\s+the)?\s+(\d+)\s+hours?\b", q_lower)
    if hours_match:
        params["window_hours"] = int(hours_match.group(1))
    else:
        days_match = re.search(r"\b(?:in|last|past|within)(?:\s+the)?\s+(\d+)\s+days?\b", q_lower)
        if days_match:
            params["window_hours"] = int(days_match.group(1)) * 24

    tz_hint = _extract_timezone_hint(query)
    if tz_hint:
        params["timezone"] = tz_hint
    elif (
        params["start_time"] is not None
        or params["end_time"] is not None
        or "window_hours" in params
    ):
        explicit_bounds = [b for b in (params["start_time"], params["end_time"]) if b]
        if explicit_bounds and all(_is_explicit_utc(b) for b in explicit_bounds):
            params["timezone"] = "UTC"
        else:
            params["timezone"] = DEFAULT_TIMEZONE_NAME

    return params


def _extract_top_k(query: str) -> int:
    """Extract a numeric count, defaulting to 5."""
    nums = re.findall(r"\b(\d+)\b", query)
    for n in nums:
        val = int(n)
        if 1 <= val <= 100:
            return val
    return 5


def contains_write_verb(query: str) -> bool:
    return bool(_WRITE_VERB_RE.search(query))


def match_intent(query: str) -> Optional[str]:
    """Match user query to a known read-only intent, or return None."""
    q_lower = query.lower().strip()
    if contains_write_verb(q_lower):
        return None
    for intent_name, intent_def in INTENTS.items():
        for kw in intent_def["keywords"]:
            if kw in q_lower:
                return intent_name
    return None


def build_query_plan(query: str) -> QueryPlan:
    """Parse user query into a validated QueryPlan.

    Returns a plan with accepted=False if the intent is not recognised
    or required parameters are missing.
    """
    intent_name = match_intent(query)

    if intent_name is None:
        return QueryPlan(
            intent="unknown",
            description=(
                "Query not recognised. I can answer questions about: "
                "senders to a node, connected accounts, shared directors/devices, "
                "and top collectors."
            ),
            parameters={},
            accepted=False,
            rejection_reason="Intent not in allow-list. Only read-only graph queries are supported.",
        )

    intent_def = INTENTS[intent_name]
    params: Dict[str, Any] = {}

    if "node" in intent_def["params"]:
        node = _extract_node_param(query)
        if node is None:
            return QueryPlan(
                intent=intent_name,
                description=intent_def["description"],
                parameters={},
                accepted=False,
                rejection_reason="Required parameter 'node' (account ID) not found in query.",
            )
        params["node"] = node

    if "node" in intent_def.get("optional_params", []):
        node = _extract_node_param(query)
        if node:
            params["node"] = node

    if "start_time" in intent_def.get("optional_params", []):
        params.update(_extract_time_params(query))

    if "top_k" in intent_def.get("optional_params", []):
        params["top_k"] = _extract_top_k(query)

    return QueryPlan(
        intent=intent_name,
        description=intent_def["description"],
        parameters=params,
        accepted=True,
    )


def execute_query(
    plan: QueryPlan,
    G: nx.DiGraph,
    accounts: Optional[List[Any]] = None,
    transactions: Optional[Sequence[Any]] = None,
    default_tz: tzinfo = DEFAULT_TIMEZONE,
    timezone_name: str = DEFAULT_TIMEZONE_NAME,
) -> CopilotResult:
    """Execute a validated query plan against the case ledger and graph.

    Args:
        plan: A QueryPlan with accepted=True.
        G: The case's directed transaction graph.
        accounts: Optional list of Account objects for entity queries.
        transactions: Optional raw transaction ledger. When omitted, time-window
            queries use ``G.graph["transactions"]`` recorded by ``build_graph()``.
        default_tz: Timezone applied to naive timestamps and query bounds.
        timezone_name: Explicit display label for ``default_tz``.

    Returns:
        CopilotResult with the query data (and resolved plan copy) or an error.
    """
    if not plan.accepted:
        return CopilotResult(plan=plan, error=plan.rejection_reason)

    try:
        if plan.intent == "senders_to_node":
            return _query_senders_to_node(
                plan,
                G,
                transactions=transactions,
                default_tz=default_tz,
                timezone_name=timezone_name,
            )
        elif plan.intent == "accounts_connected_to":
            return _query_connected_to(plan, G)
        elif plan.intent == "shared_directors":
            return _query_shared_directors(plan, accounts)
        elif plan.intent == "shared_devices":
            return _query_shared_devices(plan, accounts)
        elif plan.intent == "top_collectors":
            return _query_top_collectors(plan, G)
        else:
            return CopilotResult(plan=plan, error=f"Unknown intent: {plan.intent}")
    except Exception as e:
        return CopilotResult(plan=plan, error=str(e))


def _query_senders_to_node(
    plan: QueryPlan,
    G: nx.DiGraph,
    transactions: Optional[Sequence[Any]] = None,
    default_tz: tzinfo = DEFAULT_TIMEZONE,
    timezone_name: str = DEFAULT_TIMEZONE_NAME,
) -> CopilotResult:
    resolved_params = dict(plan.parameters)

    def _result(data: Any = None, error: Optional[str] = None) -> CopilotResult:
        resolved_plan = QueryPlan(
            intent=plan.intent,
            description=plan.description,
            parameters=resolved_params,
            accepted=plan.accepted,
            rejection_reason=plan.rejection_reason,
        )
        return CopilotResult(plan=resolved_plan, data=data, error=error)

    node = resolved_params["node"]
    ledger = _resolve_ledger_records(G, transactions=transactions)
    in_graph = node in G
    in_ledger = any(r["from_account"] == node or r["to_account"] == node for r in ledger)
    if not in_graph and not (transactions is not None and in_ledger):
        return _result(data=[], error=f"Node '{node}' not in graph.")

    start_raw = resolved_params.get("start_time")
    end_raw = resolved_params.get("end_time")
    window_hours_raw = resolved_params.get("window_hours")
    tz_param = resolved_params.get("timezone")

    try:
        if tz_param:
            active_tz, active_tz_name = resolve_timezone(tz_param, default_tz, timezone_name)
        else:
            explicit_bounds = [b for b in (start_raw, end_raw) if b]
            if explicit_bounds and all(_is_explicit_utc(b) for b in explicit_bounds):
                active_tz, active_tz_name = timezone.utc, "UTC"
            else:
                active_tz, active_tz_name = default_tz, timezone_name
    except ValueError as exc:
        return _result(data=[], error=str(exc))

    try:
        start_dt = (
            parse_timestamp(str(start_raw), default_tz=active_tz, is_end_bound=False)
            if start_raw is not None and str(start_raw).strip()
            else None
        )
    except ValueError:
        return _result(
            data=[],
            error=f"Invalid start_time timestamp: '{start_raw}'. Use ISO-8601 format.",
        )

    try:
        end_dt = (
            parse_timestamp(str(end_raw), default_tz=active_tz, is_end_bound=True)
            if end_raw is not None and str(end_raw).strip()
            else None
        )
    except ValueError:
        return _result(
            data=[],
            error=f"Invalid end_time timestamp: '{end_raw}'. Use ISO-8601 format.",
        )

    if window_hours_raw is not None:
        if isinstance(window_hours_raw, bool):
            return _result(data=[], error="Invalid time window: window_hours must be an integer.")
        try:
            window_hours = int(window_hours_raw)
        except (TypeError, ValueError):
            return _result(data=[], error="Invalid time window: window_hours must be an integer.")
        if window_hours < 0:
            return _result(data=[], error="Invalid time window: window_hours must be non-negative.")

        delta = timedelta(hours=window_hours)
        if start_dt is None:
            if end_dt is not None:
                anchor_dt: Optional[datetime] = end_dt
            else:
                parsed_all = [
                    dt
                    for r in ledger
                    if (dt := _try_parse_timestamp(r["timestamp"], default_tz=active_tz)) is not None
                ]
                anchor_dt = max(parsed_all) if parsed_all else None
            if anchor_dt is not None:
                end_dt = anchor_dt
                start_dt = anchor_dt - delta
        elif end_dt is None:
            end_dt = start_dt + delta

    if start_dt is not None and end_dt is not None and start_dt > end_dt:
        return _result(data=[], error="Invalid time window: start_time must not be after end_time.")

    has_window = start_dt is not None or end_dt is not None or window_hours_raw is not None
    if has_window:
        resolved_params["timezone"] = active_tz_name
        if start_dt is not None:
            resolved_params["window_start"] = start_dt.astimezone(active_tz).isoformat()
        if end_dt is not None:
            resolved_params["window_end"] = end_dt.astimezone(active_tz).isoformat()

    matched: List[Tuple[Optional[datetime], Dict[str, Any]]] = []
    for rec in ledger:
        if rec["to_account"] != node:
            continue
        rec_dt = _try_parse_timestamp(rec["timestamp"], default_tz=active_tz)
        if has_window:
            if rec_dt is None:
                continue
            if start_dt is not None and rec_dt < start_dt:
                continue
            if end_dt is not None and rec_dt > end_dt:
                continue
        matched.append((rec_dt, rec))

    matched.sort(
        key=lambda pair: (
            0 if pair[0] is not None else 1,
            pair[0] if pair[0] is not None else _MAX_UTC,
            pair[1]["timestamp"],
            tuple(pair[1]["txn_ids"]),
            pair[1]["from_account"],
            pair[1]["amount"],
        )
    )

    aggregated: Dict[str, Dict[str, Any]] = {}
    for _, rec in matched:
        sender = rec["from_account"]
        bucket = aggregated.get(sender)
        if bucket is None:
            bucket = {
                "sender": sender,
                "amount": rec["amount"],
                "timestamp": rec["timestamp"],
                "txn_ids": list(rec["txn_ids"]),
                "_rows": 1,
            }
            aggregated[sender] = bucket
        else:
            bucket["amount"] += rec["amount"]
            bucket["txn_ids"].extend(rec["txn_ids"])
            bucket["_rows"] += 1

    senders = [
        {
            "sender": b["sender"],
            "amount": b["amount"],
            "timestamp": b["timestamp"],
            "txn_ids": b["txn_ids"],
            "txn_count": len(b["txn_ids"]) if b["txn_ids"] else b["_rows"],
        }
        for b in aggregated.values()
    ]
    senders.sort(key=lambda s: (-s["amount"], s["sender"]))
    return _result(data=senders)


def _query_connected_to(plan: QueryPlan, G: nx.DiGraph) -> CopilotResult:
    node = plan.parameters["node"]
    if node not in G:
        return CopilotResult(plan=plan, data=[], error=f"Node '{node}' not in graph.")

    connected: Set[str] = set()
    for _, succ, _ in G.out_edges(node, data=True):
        connected.add(succ)
    for pred, _, _ in G.in_edges(node, data=True):
        connected.add(pred)

    return CopilotResult(plan=plan, data=sorted(connected))


def _query_shared_directors(plan: QueryPlan, accounts: Optional[List] = None) -> CopilotResult:
    if not accounts:
        return CopilotResult(plan=plan, data=[], error="No account data available.")

    director_map: Dict[str, List[str]] = defaultdict(list)
    for a in accounts:
        d = getattr(a, "director", None)
        if d and d.strip():
            director_map[d.strip().lower()].append(a.account_id)

    shared = {k: v for k, v in director_map.items() if len(v) > 1}

    target_node = plan.parameters.get("node")
    if target_node:
        shared = {k: v for k, v in shared.items() if target_node in v}

    return CopilotResult(plan=plan, data=shared)


def _query_shared_devices(plan: QueryPlan, accounts: Optional[List] = None) -> CopilotResult:
    if not accounts:
        return CopilotResult(plan=plan, data=[], error="No account data available.")

    device_map: Dict[str, List[str]] = defaultdict(list)
    for a in accounts:
        d = getattr(a, "device_id", None)
        if d and d.strip():
            device_map[d.strip().lower()].append(a.account_id)

    shared = {k: v for k, v in device_map.items() if len(v) > 1}

    target_node = plan.parameters.get("node")
    if target_node:
        shared = {k: v for k, v in shared.items() if target_node in v}

    return CopilotResult(plan=plan, data=shared)


def _query_top_collectors(plan: QueryPlan, G: nx.DiGraph) -> CopilotResult:
    top_k = plan.parameters.get("top_k", 5)
    inflow: Dict[str, int] = {}
    for node in G.nodes():
        total = sum(d.get("amount", 0) for _, _, d in G.in_edges(node, data=True))
        inflow[node] = total

    sorted_nodes = sorted(inflow.items(), key=lambda x: (-x[1], x[0]))[:top_k]
    data = [{"account": n, "total_inflow": amt} for n, amt in sorted_nodes]
    return CopilotResult(plan=plan, data=data)
