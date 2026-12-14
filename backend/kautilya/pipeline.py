"""Run the full Kautilya investigation pipeline on a set of transactions.

``run_case`` orchestrates validation → features → rules → scoring →
graph → recovery → freeze-list and returns everything in a single dict.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from kautilya.features.behaviour import compute_all_features
from kautilya.graph.analysis import betweenness, top_collector, weighted_pagerank
from kautilya.graph.builder import build_graph
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.ingestion.validator import (
    Transaction,
    money_conservation,
    reject_non_positive,
    remove_duplicates,
)
from kautilya.recovery.balances import recovery_summary
from kautilya.recovery.freeze_list import compute_freeze_list
from kautilya.scoring.logistic_core import logistic_risk
from kautilya.scoring.ml_models import (
    blend_scores,
    extract_features,
    load_models,
    predict_isolation_forest_risk,
    predict_xgboost_risk,
)
from kautilya.scoring.rules import RuleFlag, apply_rules


def run_case(
    transactions: List[Transaction],
    account_types: Optional[Dict[str, str]] = None,
    victims: Optional[Set[str]] = None,
    offramps: Optional[Set[str]] = None,
    use_ml: bool = False,
    models: Optional[Tuple[Any, Any, Dict[str, Any]]] = None,
    models_dir: Optional[Path] = None,
    *, include_graph: bool = False,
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

    # 4. Scoring (all accounts)
    all_scores: Dict[str, float] = {}

    if use_ml:
        try:
            if models is None:
                xgb_m, if_m, meta = load_models(models_dir)
            else:
                xgb_m, if_m, meta = models

            X, aids, _ = extract_features(clean, account_types)
            xgb_risks = predict_xgboost_risk(xgb_m, X)
            if_risks = predict_isolation_forest_risk(if_m, X)
            weights = meta.get("weights", {"alpha": 0.3, "beta": 0.5, "gamma": 0.2})

            for i, aid in enumerate(aids):
                feat = features[aid]
                r_lr = logistic_risk(feat)
                r_xgb = float(xgb_risks[i])
                r_if = float(if_risks[i])
                all_scores[aid] = blend_scores(
                    r_lr, r_xgb, r_if,
                    alpha=weights.get("alpha", 0.3),
                    beta=weights.get("beta", 0.5),
                    gamma=weights.get("gamma", 0.2),
                )
        except Exception:
            # Fallback to transparent logistic core if models are not loaded/found
            for aid, feat in features.items():
                all_scores[aid] = logistic_risk(feat)
    else:
        for aid, feat in features.items():
            all_scores[aid] = logistic_risk(feat)

    # 5. Graph
    graph = build_graph(clean, account_types, features)
    crypto_watchlist.enrich_graph(graph)
    pr = weighted_pagerank(graph)
    bc = betweenness(graph)
    collector = top_collector(graph)
    crypto_matches = crypto_watchlist.match_accounts(list(graph.nodes()))

    # 6. Recovery & freeze list (intermediary scores only)
    recovery = recovery_summary(clean, victims, offramps)
    intermediary_scores = {
        aid: sc
        for aid, sc in all_scores.items()
        if aid not in victims and aid not in offramps
    }
    freeze_list = compute_freeze_list(recovery.attributed_balances, intermediary_scores)

    return {
        **({"nx_graph": graph} if include_graph else {}),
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
        "crypto_matches": crypto_matches,
    }
