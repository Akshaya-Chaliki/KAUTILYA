"""Build nodes and weighted edges from transactions (NetworkX).

Each unique ``(from, to)`` pair becomes one edge.  If multiple
transactions share the same pair, their ``txn_id``s are collected into a
list and their amounts are summed (merge-on-parallel-edges rule).
"""

from __future__ import annotations

from typing import Dict, List, Optional

import networkx as nx

from kautilya.features.behaviour import AccountFeatures
from kautilya.ingestion.validator import Transaction


def build_graph(
    transactions: List[Transaction],
    account_types: Dict[str, str],
    features: Optional[Dict[str, AccountFeatures]] = None,
) -> nx.DiGraph:
    """Return a directed graph with node and edge attributes.

    Nodes carry ``account_type`` and (optionally) feature values.
    Edges carry ``txn_ids`` (list), summed ``amount``, and ``timestamp``.
    """
    G = nx.DiGraph()

    # ── Nodes ────────────────────────────────────────────────────────
    all_ids: set[str] = set()
    for t in transactions:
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

    # ── Edges (merge parallel) ───────────────────────────────────────
    for t in transactions:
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
