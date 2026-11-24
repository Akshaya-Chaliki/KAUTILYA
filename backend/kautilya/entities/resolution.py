"""Entity resolution across accounts.

Clusters accounts sharing exact identifiers (phone, device_id, IP, address, director)
or fuzzy-matched names / addresses into single underlying entities.
"""

from __future__ import annotations

import difflib
from collections import defaultdict
from typing import Dict, List, Optional, Set, Tuple

from kautilya.ingestion.validator import Account


def _normalize(val: Optional[str]) -> Optional[str]:
    """Normalize string for exact matching."""
    if val is None:
        return None
    cleaned = val.strip().lower()
    return cleaned if cleaned else None


def _fuzzy_match(s1: str, s2: str, threshold: float = 0.85) -> bool:
    """Return True if string similarity >= threshold."""
    if s1 == s2:
        return True
    return difflib.SequenceMatcher(None, s1, s2).ratio() >= threshold


def find_shared_identifiers(
    accounts: List[Account],
    fuzzy_threshold: float = 0.85,
) -> List[Dict[str, any]]:
    """Identify all shared exact and fuzzy attributes among accounts."""
    shared: List[Dict[str, any]] = []

    # 1. Exact match fields
    exact_fields = ["phone", "device_id", "ip"]
    for field in exact_fields:
        val_map: Dict[str, List[str]] = defaultdict(list)
        for a in accounts:
            v = _normalize(getattr(a, field, None))
            if v:
                val_map[v].append(a.account_id)
        for val, aids in val_map.items():
            if len(aids) > 1:
                shared.append({
                    "field": field,
                    "match_type": "exact",
                    "value": val,
                    "accounts": aids,
                })

    # 2. Exact & Fuzzy matching for director and address
    fuzzy_fields = ["director", "address"]
    for field in fuzzy_fields:
        items: List[Tuple[str, str]] = []  # (account_id, normalized_value)
        for a in accounts:
            v = _normalize(getattr(a, field, None))
            if v:
                items.append((a.account_id, v))

        # Check exact and fuzzy pairs
        matched_pairs: Set[Tuple[str, str]] = set()
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                id1, val1 = items[i]
                id2, val2 = items[j]
                if id1 == id2:
                    continue
                pair_key = tuple(sorted([id1, id2]))
                if pair_key in matched_pairs:
                    continue

                if val1 == val2:
                    matched_pairs.add(pair_key)
                    shared.append({
                        "field": field,
                        "match_type": "exact",
                        "value": val1,
                        "accounts": [id1, id2],
                    })
                elif _fuzzy_match(val1, val2, fuzzy_threshold):
                    matched_pairs.add(pair_key)
                    shared.append({
                        "field": field,
                        "match_type": "fuzzy",
                        "value": f"{val1} ~ {val2}",
                        "accounts": [id1, id2],
                    })

    return shared


def cluster_entities(
    accounts: List[Account],
    fuzzy_threshold: float = 0.85,
    include_singletons: bool = False,
) -> List[Set[str]]:
    """Cluster accounts into underlying entities based on shared attributes.

    Returns:
        List of sets of account_ids. If include_singletons is False,
        returns only clusters with >= 2 accounts (resolved linked entities).
    """
    account_ids = [a.account_id for a in accounts]
    parent: Dict[str, str] = {aid: aid for aid in account_ids}

    def find(i: str) -> str:
        if parent[i] == i:
            return i
        parent[i] = find(parent[i])
        return parent[i]

    def union(i: str, j: str) -> None:
        root_i = find(i)
        root_j = find(j)
        if root_i != root_j:
            parent[root_i] = root_j

    # Link accounts based on shared attributes
    matches = find_shared_identifiers(accounts, fuzzy_threshold=fuzzy_threshold)
    for m in matches:
        aids = m["accounts"]
        first = aids[0]
        for other in aids[1:]:
            union(first, other)

    # Group into clusters
    clusters_dict: Dict[str, Set[str]] = defaultdict(set)
    for aid in account_ids:
        root = find(aid)
        clusters_dict[root].add(aid)

    clusters: List[Set[str]] = []
    for c in clusters_dict.values():
        if include_singletons or len(c) > 1:
            clusters.append(c)

    # Sort clusters deterministically
    clusters.sort(key=lambda s: (-len(s), sorted(list(s))[0]))
    return clusters


def get_entity_clusters_map(
    accounts: List[Account],
    fuzzy_threshold: float = 0.85,
) -> Dict[str, Set[str]]:
    """Return a mapping from each account_id to its full entity cluster (including itself)."""
    clusters = cluster_entities(accounts, fuzzy_threshold=fuzzy_threshold, include_singletons=True)
    cluster_map: Dict[str, Set[str]] = {}
    for c in clusters:
        for aid in c:
            cluster_map[aid] = c
    return cluster_map
