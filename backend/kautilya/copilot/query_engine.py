"""Natural-language copilot: keyword/intent matching onto read-only graph queries.

NO LLM is used. The copilot recognises a fixed set of intents via keyword
matching and maps them to parameterised, read-only queries over the case
graph and investigation state. It validates parameters, shows the query
plan before execution, and rejects everything outside the allow-list.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Set

import networkx as nx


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


# ── Intent definitions ───────────────────────────────────────────────

INTENTS = {
    "senders_to_node": {
        "keywords": ["senders to", "who sent money to", "inflow to", "incoming to", "transfers to"],
        "description": "List all accounts that sent money to a specific node, optionally in a time window.",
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
        "keywords": ["top collector", "suspected collector", "biggest collector", "highest inflow", "most money received"],
        "description": "List the top accounts by total inflow (weighted in-degree).",
        "params": [],
        "optional_params": ["top_k"],
    },
}


def _extract_node_param(query: str) -> Optional[str]:
    """Extract an account/node identifier from the query string."""
    # Look for quoted identifiers
    quoted = re.findall(r'["\']([^"\']+)["\']', query)
    if quoted:
        return quoted[0]

    # Look for multi-char identifiers that look like account IDs (uppercase, underscores, digits)
    ids = re.findall(r'\b([A-Z][A-Z0-9_]{1,30})\b', query)
    if ids:
        return ids[0]

    # Look for explicit single-letter node references (e.g. "sent money to Z", "node Z")
    targeted = re.findall(r'\b(?:to|of|from|for|node|account)\s+([A-Z])\b', query)
    if targeted:
        return targeted[0]

    # Fallback: standalone single uppercase letter (excluding English pronoun "I" and article "A")
    single = re.findall(r'\b([B-HJ-Z])\b', query)
    if single:
        return single[0]

    return None


def _extract_time_params(query: str) -> Dict[str, Any]:
    """Extract optional time window parameters."""
    params: Dict[str, Any] = {"start_time": None, "end_time": None}
    # ISO date patterns
    dates = re.findall(r'\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?', query)
    if len(dates) >= 2:
        params["start_time"] = dates[0]
        params["end_time"] = dates[1]
    elif len(dates) == 1:
        params["start_time"] = dates[0]

    hours_match = re.search(r'\b(?:in|last|past)\s+(\d+)\s+hours?\b', query.lower())
    if hours_match:
        params["window_hours"] = int(hours_match.group(1))
    return params


def _extract_top_k(query: str) -> int:
    """Extract a numeric count, defaulting to 5."""
    nums = re.findall(r'\b(\d+)\b', query)
    for n in nums:
        val = int(n)
        if 1 <= val <= 100:
            return val
    return 5


def match_intent(query: str) -> Optional[str]:
    """Match user query to a known intent, or return None."""
    q_lower = query.lower().strip()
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
            description="Query not recognised. I can answer questions about: "
                        "senders to a node, connected accounts, shared directors/devices, "
                        "and top collectors.",
            parameters={},
            accepted=False,
            rejection_reason="Intent not in allow-list. Only read-only graph queries are supported.",
        )

    intent_def = INTENTS[intent_name]
    params: Dict[str, Any] = {}

    # Extract node param if required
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

    # Extract optional node
    if "node" in intent_def.get("optional_params", []):
        node = _extract_node_param(query)
        if node:
            params["node"] = node

    # Time params
    if "start_time" in intent_def.get("optional_params", []):
        time_params = _extract_time_params(query)
        params.update(time_params)

    # Top-k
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
) -> CopilotResult:
    """Execute a validated query plan against a graph.

    Args:
        plan: A QueryPlan with accepted=True.
        G: The case's directed transaction graph.
        accounts: Optional list of Account objects for entity queries.

    Returns:
        CopilotResult with the query data or an error.
    """
    if not plan.accepted:
        return CopilotResult(plan=plan, error=plan.rejection_reason)

    try:
        if plan.intent == "senders_to_node":
            return _query_senders_to_node(plan, G)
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


def _query_senders_to_node(plan: QueryPlan, G: nx.DiGraph) -> CopilotResult:
    node = plan.parameters["node"]
    if node not in G:
        return CopilotResult(plan=plan, data=[], error=f"Node '{node}' not in graph.")

    start = plan.parameters.get("start_time")
    end = plan.parameters.get("end_time")
    window_hours = plan.parameters.get("window_hours")
    if window_hours and not start:
        all_ts = [
            d.get("timestamp", "")
            for _, _, d in G.edges(data=True)
            if d.get("timestamp")
        ]
        if all_ts:
            try:
                latest_dt = datetime.fromisoformat(max(all_ts))
                start = (latest_dt - timedelta(hours=int(window_hours))).isoformat()
            except ValueError:
                pass

    senders = []
    for pred, _, data in G.in_edges(node, data=True):
        ts = data.get("timestamp", "")
        if start and ts < start:
            continue
        if end and ts > end:
            continue
        senders.append({
            "sender": pred,
            "amount": data.get("amount", 0),
            "timestamp": ts,
        })
    senders.sort(key=lambda s: s["amount"], reverse=True)
    return CopilotResult(plan=plan, data=senders)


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

    from collections import defaultdict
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

    from collections import defaultdict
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

    sorted_nodes = sorted(inflow.items(), key=lambda x: x[1], reverse=True)[:top_k]
    data = [{"account": n, "total_inflow": amt} for n, amt in sorted_nodes]
    return CopilotResult(plan=plan, data=data)
