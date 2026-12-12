"""Graph analytics — PageRank, betweenness, communities, cycles, path tracing."""

from __future__ import annotations

from typing import Dict, List, Set
from itertools import islice

import networkx as nx


def weighted_pagerank(
    G: nx.DiGraph, alpha: float = 0.85
) -> Dict[str, float]:
    """Compute PageRank using ``amount`` as the edge weight."""
    return nx.pagerank(G, alpha=alpha, weight="amount")


def betweenness(G: nx.DiGraph) -> Dict[str, float]:
    """Compute (unweighted) betweenness centrality for every node."""
    return nx.betweenness_centrality(G, k=128 if len(G) > 500 else None, seed=42)


def trace_paths(
    G: nx.DiGraph, source: str, target: str, max_paths: int = 100, cutoff: int = 8
) -> List[List[str]]:
    """Return a bounded sample of simple paths; never enumerate a whole graph."""
    if source not in G or target not in G or not nx.has_path(G, source, target):
        return []
    found: List[List[str]] = []
    stack = [[source]]
    expanded = 0
    while stack and len(found) < max_paths and expanded < 10000:
        path = stack.pop()
        expanded += 1
        if path[-1] == target:
            found.append(path)
            continue
        if len(path) > cutoff:
            continue
        for node in G.successors(path[-1]):
            if node not in path and len(stack) < 10000:
                stack.append(path + [node])
    return found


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
    return max(inflow, key=lambda k: inflow[k]) if inflow else ""


def detect_cycles(
    G: nx.DiGraph, min_length: int = 2
) -> List[List[str]]:
    """Detect circular trading loops in the transaction graph.

    Uses `nx.simple_cycles` to find all elementary directed cycles
    with length >= `min_length`.
    """
    cycles = [c for c in islice(nx.simple_cycles(G, length_bound=8), 100) if len(c) >= min_length]
    # Sort cycles for deterministic output
    return sorted(cycles, key=lambda c: (len(c), c[0] if c else ""))


def detect_communities(
    G: nx.DiGraph, method: str = "greedy_modularity"
) -> List[Set[str]]:
    """Partition the transaction graph into densely connected communities.

    Operates on the undirected projection using greedy modularity
    maximization (Clauset-Newman-Moore).
    """
    undirected = G.to_undirected()
    if undirected.number_of_nodes() == 0:
        return []
    communities = nx.community.greedy_modularity_communities(undirected)
    # Sort communities by size descending, then by first node name
    sorted_comms = [set(c) for c in communities]
    sorted_comms.sort(key=lambda s: (-len(s), sorted(list(s))[0] if s else ""))
    return sorted_comms

