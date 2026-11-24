"""Report Section 9 mathematical formula compliance.

Provides verified, unit-tested implementations of all core formulas cited in
Section 9 of the Kautilya technical report:
  - 9.1 Logistic Risk Scoring Core
  - 9.2 Isolation Forest Path Length Anomaly Score
  - 9.3 Blended Scoring Constraints
  - 9.4 SHAP Additivity / Local Accuracy
  - 9.5 PageRank & Centrality Metrics
  - 9.6 Time-Indexed Account Balances: balance_at(a, t)
  - 9.7 Cosine Similarity for Legal RAG
  - 9.8 Planning Assumption Impact Calculators
"""

from __future__ import annotations

from datetime import datetime
import math
from typing import Any, Dict, List, Optional, Set, Tuple, Union
import networkx as nx
import numpy as np

from kautilya.config import (
    HAND_SET_LOGISTIC_BIAS,
    HAND_SET_LOGISTIC_W_FAN_IN,
    HAND_SET_LOGISTIC_W_NEW_CP,
    HAND_SET_LOGISTIC_W_PTR,
    HAND_SET_LOGISTIC_W_SPEED,
)
from kautilya.features.behaviour import AccountFeatures
from kautilya.ingestion.validator import Transaction

EULER_MASCHERONI: float = 0.5772156649


# ── Section 9.1: Logistic Core ───────────────────────────────────────────────


def logistic_z_formula(
    ptr: float,
    speed: float,
    fan_in: float,
    new_counterparty: float,
    b: float = HAND_SET_LOGISTIC_BIAS,
    w1: float = HAND_SET_LOGISTIC_W_PTR,
    w2: float = HAND_SET_LOGISTIC_W_SPEED,
    w3: float = HAND_SET_LOGISTIC_W_FAN_IN,
    w4: float = HAND_SET_LOGISTIC_W_NEW_CP,
) -> float:
    """Report Section 9.1: Linear predictor z = b + w1*ptr + w2*speed + w3*fan_in + w4*new_cp."""
    return b + w1 * ptr + w2 * speed + w3 * fan_in + w4 * new_counterparty


def logistic_risk_formula(z: float) -> float:
    """Report Section 9.1: Sigmoid probability mapped to 0-100: R = 100 / (1 + exp(-z))."""
    return 100.0 / (1.0 + math.exp(-z))


# ── Section 9.2: Isolation Forest Anomaly Score ──────────────────────────────


def harmonic_number(i: int) -> float:
    """Report Section 9.2: Harmonic number approximation H(i) = ln(i) + 0.5772156649."""
    if i <= 0:
        return 0.0
    return math.log(i) + EULER_MASCHERONI


def average_path_length_c(n: int) -> float:
    """Report Section 9.2: Average path length of unsuccessful searches in a Binary Search Tree.

    c(n) = 2*H(n - 1) - (2*(n - 1) / n) for n > 2;
    c(2) = 1; c(n <= 1) = 0.
    """
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    return 2.0 * harmonic_number(n - 1) - (2.0 * (n - 1) / float(n))


def isolation_forest_anomaly_score(avg_path_length: float, n_samples: int) -> float:
    """Report Section 9.2: Anomaly score s(x, n) = 2^(-E[h(x)] / c(n)).

    Returns value in [0, 1].
    - If E[h] -> 0 (short path length, easily isolated), s -> 1 (anomalous).
    - If E[h] -> n - 1 (deep path length), s -> 0 (normal).
    - If E[h] -> c(n), s -> 0.5 (typical).
    """
    c_n = average_path_length_c(n_samples)
    if c_n <= 0.0:
        return 0.5
    exponent = -(avg_path_length / c_n)
    return 2.0 ** exponent


def isolation_forest_risk_score(avg_path_length: float, n_samples: int) -> float:
    """Report Section 9.2: Scaled Isolation Forest risk score: R_if = 100 * s(x, n).

    Anomalous accounts (s > 0.5) map to > 50.
    Typical accounts (s <= 0.5) map to <= 50.
    """
    s = isolation_forest_anomaly_score(avg_path_length, n_samples)
    return float(np.clip(s * 100.0, 0.0, 100.0))


def map_sklearn_score_samples_to_risk(score_samples: np.ndarray) -> np.ndarray:
    """Report Section 9.2: Exact mapping from scikit-learn's score_samples to [0, 100] risk.

    scikit-learn defines score_samples(X) as the negative average path length ratio:
        score_samples(x) = - E[h(x)] / c(n)
    Therefore:
        s(x, n) = 2^(score_samples(x))
        R_if = 100 * 2^(score_samples(x))
    This preserves exact monotonic ordering without distortion.
    """
    s = 2.0 ** score_samples
    return np.clip(100.0 * s, 0.0, 100.0)


# ── Section 9.3: Blend Constraints ──────────────────────────────────────────


def blend_constraint(alpha: float, beta: float, gamma: float) -> bool:
    """Report Section 9.3: Non-negativity and unit sum constraint:

    alpha >= 0, beta >= 0, gamma >= 0 and alpha + beta + gamma = 1.
    """
    return (
        alpha >= 0.0
        and beta >= 0.0
        and gamma >= 0.0
        and abs(alpha + beta + gamma - 1.0) < 1e-5
    )


def blended_risk_score(
    r_lr: float,
    r_xgb: float,
    r_if: float,
    alpha: float,
    beta: float,
    gamma: float,
) -> float:
    """Report Section 9.3: Blended risk score S = alpha*R_lr + beta*R_xgb + gamma*R_if.

    Asserts blend_constraint(alpha, beta, gamma).
    """
    assert blend_constraint(alpha, beta, gamma), (
        f"Blend constraint violated: alpha={alpha}, beta={beta}, gamma={gamma} (sum != 1.0)"
    )
    s = alpha * r_lr + beta * r_xgb + gamma * r_if
    return float(np.clip(s, 0.0, 100.0))


# ── Section 9.4: SHAP Additivity ─────────────────────────────────────────────


def verify_shap_additivity(
    base_value: float,
    shap_values: Union[List[float], np.ndarray],
    model_output: float,
    tolerance: float = 1e-4,
) -> bool:
    """Report Section 9.4: Efficiency / Local accuracy property of Shapley values:

    phi_0 + sum_{j=1}^M phi_j(x) == f(x).
    """
    total = base_value + float(np.sum(shap_values))
    return abs(total - model_output) <= tolerance


# ── Section 9.5: PageRank & Graph Centrality ─────────────────────────────────


def graph_centrality_report(
    G: nx.DiGraph,
    damping: float = 0.85,
) -> Dict[str, Any]:
    """Report Section 9.5: Directed PageRank with amount weights and damping d=0.85.

    Returns betweenness and PageRank of control node Z alongside top collector.
    """
    pr = nx.pagerank(G, alpha=damping, weight="amount")
    bc = nx.betweenness_centrality(G)
    inflows = {
        node: sum(d.get("amount", 0) for _, _, d in G.in_edges(node, data=True))
        for node in G.nodes()
    }
    top_col = max(inflows, key=lambda k: inflows[k]) if inflows else ""

    return {
        "pagerank": pr,
        "betweenness": bc,
        "top_collector": top_col,
        "z_pagerank": pr.get("Z"),
        "z_betweenness": bc.get("Z"),
    }


# ── Section 9.6: Time-Indexed Balances ───────────────────────────────────────


def balance_at(
    account: str,
    t: Union[str, datetime],
    transactions: List[Transaction],
) -> int:
    """Report Section 9.6: balance_at(account, t) = credits(<=t) - debits(<=t).

    All values stored in integer rupees.
    """
    t_dt = datetime.fromisoformat(t) if isinstance(t, str) else t

    credits = sum(
        int(tx.amount) for tx in transactions
        if tx.to_account == account
        and (datetime.fromisoformat(tx.timestamp) if isinstance(tx.timestamp, str) else tx.timestamp) <= t_dt
    )
    debits = sum(
        int(tx.amount) for tx in transactions
        if tx.from_account == account
        and (datetime.fromisoformat(tx.timestamp) if isinstance(tx.timestamp, str) else tx.timestamp) <= t_dt
    )
    return credits - debits


# ── Section 9.7: Cosine Similarity ───────────────────────────────────────────


def cosine_similarity(
    q: Union[List[float], np.ndarray],
    d: Union[List[float], np.ndarray],
) -> float:
    """Report Section 9.7: Cosine similarity for legal RAG vector retrieval:

    sim(q, d) = (q . d) / (||q|| * ||d||).
    """
    q_arr = np.array(q, dtype=np.float64)
    d_arr = np.array(d, dtype=np.float64)
    norm_q = float(np.linalg.norm(q_arr))
    norm_d = float(np.linalg.norm(d_arr))
    if norm_q == 0.0 or norm_d == 0.0:
        return 0.0
    return float(np.dot(q_arr, d_arr) / (norm_q * norm_d))


# ── Section 9.8: Planning Assumption Impact Calculators ──────────────────────


def reduction_pct(t_manual: float, t_kautilya: float) -> float:
    """Report Section 9.8: Planning assumption — Investigation time reduction percentage:

    reduction_pct = (t_manual - t_kautilya) / t_manual * 100%.
    Worked test: (32.5 - 4) / 32.5 = 87.692% (~87.7%).
    """
    if t_manual <= 0.0:
        return 0.0
    return ((t_manual - t_kautilya) / t_manual) * 100.0


def saving(n_cases: int, delta_hours: float, cost_per_hour: float) -> int:
    """Report Section 9.8: Planning assumption — Financial cost savings:

    saving = n_cases * delta_hours * cost_per_hour.
    Worked test: 1000 cases * 30 hours * Rs 500/hr = Rs 1.5 crore (15,000,000 INR).
    """
    return int(round(n_cases * delta_hours * cost_per_hour))


def extra_recovery(delta_rate: float, total_loss: float) -> int:
    """Report Section 9.8: Planning assumption — Additional fraud money recovered:

    extra_recovery = delta_rate * total_loss.
    Worked test: 1% of Rs 22,845.73 crore (228,457,300,000 INR) ~ Rs 228 crore (2,284,573,000 INR).
    """
    return int(round(delta_rate * total_loss))
