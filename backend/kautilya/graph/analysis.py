"""Graph analytics — PageRank, betweenness, communities, cycles, path tracing."""

from __future__ import annotations

from typing import Dict, List

import networkx as nx


def weighted_pagerank(
    G: nx.DiGraph, alpha: float = 0.85
) -> Dict[str, float]:
    """Compute PageRank using ``amount`` as the edge weight."""
    return nx.pagerank(G, alpha=alpha, weight="amount")


def betweenness(G: nx.DiGraph) -> Dict[str, float]:
    """Compute (unweighted) betweenness centrality for every node."""
    return nx.betweenness_centrality(G)


def trace_paths(
    G: nx.DiGraph, source: str, target: str
) -> List[List[str]]:
    """Return every simple path from *source* to *target*."""
    return list(nx.all_simple_paths(G, source, target))


def top_collector(G: nx.DiGraph) -> str:
    """Return the node with the highest weighted in-degree (total inflow).

    In AML, the *collector* is the account that aggregates the most
    money — total inflow is a more reliable signal than unweighted
    betweenness, which can favour fan-out intermediaries.
    """
    inflow: Dict[str, int] = {
        node: sum(d.get("amount", 0) for _, _, d in G.in_edges(node, data=True))
        for node in G.nodes()
    }
    return max(inflow, key=lambda k: inflow[k])
