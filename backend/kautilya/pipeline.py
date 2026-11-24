"""Run the full Kautilya investigation pipeline on a set of transactions.

``run_case`` orchestrates validation → features → rules → scoring →
graph → recovery → freeze-list and returns everything in a single dict.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Set

from kautilya.features.behaviour import AccountFeatures, compute_all_features
from kautilya.graph.analysis import betweenness, top_collector, weighted_pagerank
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import (
    ConservationResult,
    Transaction,
    money_conservation,
    reject_non_positive,
    remove_duplicates,
)
from kautilya.recovery.balances import RecoveryResult, recovery_summary
from kautilya.recovery.freeze_list import FreezeEntry, compute_freeze_list
from kautilya.scoring.logistic_core import logistic_risk
from kautilya.scoring.rules import RuleFlag, apply_rules


def run_case(
    transactions: List[Transaction],
    account_types: Optional[Dict[str, str]] = None,
    victims: Optional[Set[str]] = None,
    offramps: Optional[Set[str]] = None,
) -> Dict[str, Any]:
    """Execute the full pipeline and return all intermediate results."""
    account_types = account_types or {}
    if victims is None:
        victims = {a for a, t in account_types.items() if t == "victim"}
    if offramps is None:
        offramps = {a for a, t in account_types.items() if t == "offramp"}

    # 1. Validate
    clean = remove_duplicates(transactions)
    clean = reject_non_positive(clean)
    conservation = money_conservation(clean, victims, offramps)

    # 2. Features
    features = compute_all_features(clean, account_types)

    # 3. Rule flags
    rule_flags: Dict[str, List[RuleFlag]] = {}
    for aid, feat in features.items():
        flags = apply_rules(feat)
        if flags:
            rule_flags[aid] = flags

    # 4. Logistic scores (all accounts)
    all_scores: Dict[str, float] = {
        aid: logistic_risk(feat) for aid, feat in features.items()
    }

    # 5. Graph
    graph = build_graph(clean, account_types, features)
    pr = weighted_pagerank(graph)
    bc = betweenness(graph)
    collector = top_collector(graph)

    # 6. Recovery & freeze list (intermediary scores only)
    recovery = recovery_summary(clean, victims, offramps)
    intermediary_scores = {
        aid: sc
        for aid, sc in all_scores.items()
        if aid not in victims and aid not in offramps
    }
    freeze_list = compute_freeze_list(recovery.balances, intermediary_scores)

    return {
        "validation": conservation,
        "features": features,
        "rule_flags": rule_flags,
        "scores": all_scores,
        "graph": {
            "num_nodes": graph.number_of_nodes(),
            "num_edges": graph.number_of_edges(),
            "pagerank": pr,
            "betweenness": bc,
            "top_collector": collector,
        },
        "recovery": recovery,
        "freeze_list": freeze_list,
    }
