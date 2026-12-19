"""Build nodes and weighted edges from transactions (NetworkX).

Each unique ``(from, to)`` pair becomes one aggregated edge for visualization.
If multiple transactions share the same pair, their ``txn_id``s are collected
in chronological order, their amounts are summed, and ``timestamp`` holds the
earliest transfer timestamp deterministically regardless of input ordering.

The unaggregated raw ledger records are also preserved in ``G.graph["transactions"]``
(graph-level metadata rather than edge attributes, keeping edge serialization
lightweight) so read-only time-window queries always filter individual transfers
before aggregating.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone, tzinfo
from typing import Any, Dict, List, Optional, Tuple

import networkx as nx

from kautilya.features.behaviour import AccountFeatures
from kautilya.ingestion.validator import Transaction

DEFAULT_TIMEZONE_NAME = "Asia/Kolkata"
DEFAULT_TIMEZONE = timezone(timedelta(hours=5, minutes=30))

_DATE_ONLY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_MIDNIGHT_24_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2})[T ]24:00(?::00(?:\.0{1,6})?)?([Zz]|[+-]\d{2}:?\d{2})?$"
)
_COMPACT_OFFSET_RE = re.compile(r"([+-]\d{2})(\d{2})$")
_MAX_UTC = datetime.max.replace(tzinfo=timezone.utc)


def _normalize_offset(raw: str) -> str:
    s = raw.strip()
    if s.endswith(("Z", "z")):
        s = s[:-1] + "+00:00"
    return _COMPACT_OFFSET_RE.sub(r"\1:\2", s)


def _parse_timestamp_utc(
    raw: str,
    default_tz: tzinfo = DEFAULT_TIMEZONE,
) -> Optional[datetime]:
    """Parse an ISO-8601 date/timestamp string into a UTC-aware datetime."""
    s = (raw or "").strip()
    if not s:
        return None
    try:
        m24 = _MIDNIGHT_24_RE.match(s)
        if m24:
            tz_part = _normalize_offset(m24.group(2) or "")
            dt = datetime.fromisoformat(f"{m24.group(1)}T00:00:00{tz_part}") + timedelta(days=1)
        elif _DATE_ONLY_RE.match(s):
            dt = datetime.fromisoformat(f"{s}T00:00:00")
        else:
            dt = datetime.fromisoformat(_normalize_offset(s))
    except ValueError:
        return None

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=default_tz)
    return dt.astimezone(timezone.utc)


def _txn_sort_key(
    t: Transaction,
) -> Tuple[int, datetime, str, str, str, str, Any]:
    raw_ts = t.timestamp or ""
    parsed = _parse_timestamp_utc(raw_ts)
    if parsed is not None:
        return (0, parsed, raw_ts, t.txn_id, t.from_account, t.to_account, t.amount)
    return (1, _MAX_UTC, raw_ts, t.txn_id, t.from_account, t.to_account, t.amount)


def build_graph(
    transactions: List[Transaction],
    account_types: Dict[str, str],
    features: Optional[Dict[str, AccountFeatures]] = None,
) -> nx.DiGraph:
    """Return a directed graph with node and edge attributes.

    Nodes carry ``account_type`` and (optionally) feature values.
    Edges carry ``txn_ids`` (chronological list), summed ``amount``, and
    earliest ``timestamp``.
    Graph metadata ``G.graph["transactions"]`` preserves individual raw transfers
    sorted chronologically for accurate time-window queries.
    """
    G = nx.DiGraph()
    ordered = sorted(transactions, key=_txn_sort_key)

    # ── Graph-level raw ledger snapshot ──────────────────────────────
    G.graph["timezone"] = DEFAULT_TIMEZONE_NAME
    G.graph["transactions"] = [
        {
            "txn_id": t.txn_id,
            "from_account": t.from_account,
            "to_account": t.to_account,
            "amount": t.amount,
            "timestamp": t.timestamp,
            "channel": getattr(t, "channel", None),
        }
        for t in ordered
    ]

    # ── Nodes ────────────────────────────────────────────────────────
    all_ids: set[str] = set()
    for t in ordered:
        all_ids.add(t.from_account)
        all_ids.add(t.to_account)

    for aid in sorted(all_ids):
        attrs: dict = {"account_type": account_types.get(aid, "unknown")}
        if features and aid in features:
            f = features[aid]
            attrs.update(
                inflow=f.inflow,
                outflow=f.outflow,
                ptr=f.ptr,
                speed=f.speed,
                fan_in=f.fan_in,
            )
        G.add_node(aid, **attrs)

    # ── Edges (merge parallel in deterministic chronological order) ──
    for t in ordered:
        key = (t.from_account, t.to_account)
        if G.has_edge(*key):
            data = G.edges[key]
            data["txn_ids"].append(t.txn_id)
            data["amount"] += t.amount
        else:
            G.add_edge(
                t.from_account,
                t.to_account,
                txn_ids=[t.txn_id],
                amount=t.amount,
                timestamp=t.timestamp,
            )

    return G
