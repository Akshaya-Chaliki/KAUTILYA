"""Device/SIM bipartite graph for entity resolution.

Builds a bipartite graph of Account ↔ Device and Account ↔ SIM.
Flags devices or SIMs controlling ≥ N accounts as suspicious clusters.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Optional, Set, Tuple

from kautilya.ingestion.validator import Account


def build_device_sim_graph(
    accounts: List[Account],
) -> Tuple[Dict[str, Set[str]], Dict[str, Set[str]]]:
    """Build bipartite mappings from device/SIM to sets of account_ids.

    Returns:
        (device_to_accounts, sim_to_accounts)
    """
    device_map: Dict[str, Set[str]] = defaultdict(set)
    sim_map: Dict[str, Set[str]] = defaultdict(set)

    for a in accounts:
        if a.device_id:
            device_map[a.device_id].add(a.account_id)
        if a.sim_id:
            sim_map[a.sim_id].add(a.account_id)

    return dict(device_map), dict(sim_map)


def flag_suspicious_devices(
    accounts: List[Account],
    min_accounts: int = 3,
) -> List[Dict[str, any]]:
    """Flag devices controlling >= min_accounts accounts.

    Returns list of dicts with device_id, account_ids, count.
    """
    device_map, _ = build_device_sim_graph(accounts)
    flags = []
    for dev_id, acct_ids in sorted(device_map.items()):
        if len(acct_ids) >= min_accounts:
            flags.append({
                "device_id": dev_id,
                "account_ids": sorted(acct_ids),
                "count": len(acct_ids),
                "reason": f"Device controls {len(acct_ids)} accounts (threshold: {min_accounts})",
            })
    return flags


def flag_suspicious_sims(
    accounts: List[Account],
    min_accounts: int = 3,
) -> List[Dict[str, any]]:
    """Flag SIMs controlling >= min_accounts accounts.

    Returns list of dicts with sim_id, account_ids, count.
    """
    _, sim_map = build_device_sim_graph(accounts)
    flags = []
    for sim_id, acct_ids in sorted(sim_map.items()):
        if len(acct_ids) >= min_accounts:
            flags.append({
                "sim_id": sim_id,
                "account_ids": sorted(acct_ids),
                "count": len(acct_ids),
                "reason": f"SIM controls {len(acct_ids)} accounts (threshold: {min_accounts})",
            })
    return flags


def get_device_clusters(
    accounts: List[Account],
    min_accounts: int = 2,
) -> List[Set[str]]:
    """Return clusters of accounts sharing a device_id.

    Only returns clusters with >= min_accounts members.
    """
    device_map, _ = build_device_sim_graph(accounts)
    clusters = []
    for acct_ids in device_map.values():
        if len(acct_ids) >= min_accounts:
            clusters.append(acct_ids)
    clusters.sort(key=lambda s: (-len(s), sorted(s)[0]))
    return clusters


def get_sim_clusters(
    accounts: List[Account],
    min_accounts: int = 2,
) -> List[Set[str]]:
    """Return clusters of accounts sharing a sim_id.

    Only returns clusters with >= min_accounts members.
    """
    _, sim_map = build_device_sim_graph(accounts)
    clusters = []
    for acct_ids in sim_map.values():
        if len(acct_ids) >= min_accounts:
            clusters.append(acct_ids)
    clusters.sort(key=lambda s: (-len(s), sorted(s)[0]))
    return clusters


def combined_entity_links(
    accounts: List[Account],
    min_accounts: int = 2,
) -> List[Dict[str, any]]:
    """Return all device + SIM entity links above threshold.

    Each entry has link_type (device/sim), identifier, and linked account_ids.
    """
    device_map, sim_map = build_device_sim_graph(accounts)
    links = []

    for dev_id, acct_ids in sorted(device_map.items()):
        if len(acct_ids) >= min_accounts:
            links.append({
                "link_type": "device",
                "identifier": dev_id,
                "account_ids": sorted(acct_ids),
                "count": len(acct_ids),
            })

    for sim_id, acct_ids in sorted(sim_map.items()):
        if len(acct_ids) >= min_accounts:
            links.append({
                "link_type": "sim",
                "identifier": sim_id,
                "account_ids": sorted(acct_ids),
                "count": len(acct_ids),
            })

    return links
