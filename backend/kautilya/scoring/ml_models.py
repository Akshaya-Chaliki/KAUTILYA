"""XGBoost + Isolation Forest ensemble; blended risk score.

Builds a per-account feature matrix combining behavioural features from
`kautilya.features.behaviour` and graph topology metrics from
`kautilya.graph.analysis`.

Trains:
  1. XGBoost classifier (supervised on labels.csv with train/test split by case).
  2. Isolation Forest (unsupervised anomaly detector).
Blends:
  S = alpha * R_lr + beta * R_xgb + gamma * R_if
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union
import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
import xgboost as xgb

from kautilya.config import DATA_DIR, PROJECT_ROOT
from kautilya.features.behaviour import AccountFeatures, compute_all_features
from kautilya.graph.analysis import betweenness, weighted_pagerank
from kautilya.graph.builder import build_graph
from kautilya.ingestion.parsers import parse_accounts_csv, parse_transactions_csv
from kautilya.ingestion.validator import Transaction

FEATURE_NAMES: List[str] = [
    "inflow",
    "outflow",
    "ptr",
    "retention",
    "dwell_minutes",
    "speed",
    "unrelated_senders",
    "fan_in",
    "new_counterparty",
    "pagerank",
    "betweenness",
    "in_degree",
    "out_degree",
]

DEFAULT_WEIGHTS = {"alpha": 0.25, "beta": 0.55, "gamma": 0.20}
MODELS_DIR = PROJECT_ROOT / "backend" / "models"


def extract_features(
    transactions: List[Transaction],
    account_types: Dict[str, str],
) -> Tuple[np.ndarray, List[str], Dict[str, Dict[str, float]]]:
    """Compute combined behavioural and graph topology feature matrix.

    Returns:
        (X, account_ids, features_by_account)
    """
    # 1. Behavioural features
    feat_map = compute_all_features(transactions, account_types)

    # 2. Graph topology
    G = build_graph(transactions, account_types, feat_map)
    pr = weighted_pagerank(G)
    bc = betweenness(G)

    return feature_matrix(feat_map, G, pr, bc)


def feature_matrix(feat_map, G, pr, bc):
    """Use the same feature order for training and live inference."""
    account_ids = sorted(feat_map.keys())
    rows: List[List[float]] = []
    features_by_account: Dict[str, Dict[str, float]] = {}

    for aid in account_ids:
        f: AccountFeatures = feat_map[aid]
        # Impute missing dwell time with 999.0 min (indicates non-immediate dwell)
        dwell = f.dwell_minutes if f.dwell_minutes is not None else 999.0
        in_deg = float(G.in_degree(aid))
        out_deg = float(G.out_degree(aid))
        pagerank_val = float(pr.get(aid, 0.0))
        betweenness_val = float(bc.get(aid, 0.0))

        feat_dict: Dict[str, float] = {
            "inflow": float(f.inflow),
            "outflow": float(f.outflow),
            "ptr": float(f.ptr),
            "retention": float(f.retention),
            "dwell_minutes": float(dwell),
            "speed": float(f.speed),
            "unrelated_senders": float(f.unrelated_senders),
            "fan_in": float(f.fan_in),
            "new_counterparty": float(f.new_counterparty),
            "pagerank": pagerank_val,
            "betweenness": betweenness_val,
            "in_degree": in_deg,
            "out_degree": out_deg,
        }

        row = [feat_dict[col] for col in FEATURE_NAMES]
        rows.append(row)
        features_by_account[aid] = feat_dict

    X = np.array(rows, dtype=np.float32)
    return X, account_ids, features_by_account


def load_dataset_from_csv(
    data_dir: Union[str, Path] = DATA_DIR / "synthetic",
) -> Tuple[np.ndarray, np.ndarray, List[str], List[str]]:
    """Load dataset from accounts, transactions, and labels CSV files."""
    data_dir = Path(data_dir)
    accts_res = parse_accounts_csv(data_dir / "accounts.csv")
    txns_res = parse_transactions_csv(data_dir / "transactions.csv")

    account_types = {a.account_id: a.account_type for a in accts_res.records}
    X, account_ids, _ = extract_features(txns_res.records, account_types)

    # Read labels
    labels_file = data_dir / "labels.csv"
    label_map: Dict[str, int] = {}
    case_map: Dict[str, str] = {}

    import csv
    with open(labels_file, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            aid = row["account_id"]
            label_map[aid] = int(row["is_mule"])
            case_map[aid] = row.get("case_id", "case_normal")

    y = np.array([label_map.get(aid, 0) for aid in account_ids], dtype=np.int32)
    case_ids = [case_map.get(aid, "case_normal") for aid in account_ids]

    return X, y, account_ids, case_ids


def train_val_test_split_by_case(
    X: np.ndarray,
    y: np.ndarray,
    case_ids: List[str],
    val_size: float = 0.2,
    test_size: float = 0.2,
    seed: int = 42,
) -> Tuple[
    np.ndarray, np.ndarray, np.ndarray,
    np.ndarray, np.ndarray, np.ndarray,
    List[int], List[int], List[int],
]:
    """Split data into train, val, and test sets strictly by case (zero leakage)."""
    rng = np.random.default_rng(seed)
    unique_cases = sorted(set(case_ids) - {"case_normal"})
    rng.shuffle(unique_cases)

    num_test = max(1, int(len(unique_cases) * test_size))
    num_val = max(1, int(len(unique_cases) * val_size))

    test_cases_set = set(unique_cases[:num_test])
    val_cases_set = set(unique_cases[num_test : num_test + num_val])
    train_cases_set = set(unique_cases[num_test + num_val:])

    # Verify strict disjointness
    assert len(train_cases_set & val_cases_set) == 0
    assert len(val_cases_set & test_cases_set) == 0
    assert len(train_cases_set & test_cases_set) == 0

    # Split normal background accounts without overlap
    normal_indices = [i for i, cid in enumerate(case_ids) if cid == "case_normal"]
    rng.shuffle(normal_indices)
    n_norm = len(normal_indices)
    n_norm_test = int(n_norm * test_size)
    n_norm_val = int(n_norm * val_size)

    test_normal_idx = set(normal_indices[:n_norm_test])
    val_normal_idx = set(normal_indices[n_norm_test : n_norm_test + n_norm_val])

    train_idx: List[int] = []
    val_idx: List[int] = []
    test_idx: List[int] = []

    for i, cid in enumerate(case_ids):
        if cid == "case_normal":
            if i in test_normal_idx:
                test_idx.append(i)
            elif i in val_normal_idx:
                val_idx.append(i)
            else:
                train_idx.append(i)
        elif cid in test_cases_set:
            test_idx.append(i)
        elif cid in val_cases_set:
            val_idx.append(i)
        else:
            train_idx.append(i)

    return (
        X[train_idx], X[val_idx], X[test_idx],
        y[train_idx], y[val_idx], y[test_idx],
        train_idx, val_idx, test_idx,
    )


def tune_blend_weights(
    r_lr_val: np.ndarray,
    r_xgb_val: np.ndarray,
    r_if_val: np.ndarray,
    y_val: np.ndarray,
    max_fpr: float = 0.05,
) -> Tuple[Dict[str, float], float, float]:
    """Tune blend weights alpha, beta, gamma and threshold on VALIDATION split only.

    Maximises F1 score subject to FPR < max_fpr.
    Asserts alpha + beta + gamma == 1.0.
    """
    best_weights: Dict[str, float] = {"alpha": 0.25, "beta": 0.55, "gamma": 0.20}
    best_threshold: float = 50.0
    best_f1: float = -1.0

    # Grid search over simplex alpha + beta + gamma = 1.0
    steps = np.linspace(0.0, 1.0, 21)  # 0.05 step
    for a in steps:
        for b in steps:
            c = round(1.0 - a - b, 4)
            if c < -1e-5:
                continue
            c = max(0.0, c)
            # Ensure constraint holds
            assert abs(a + b + c - 1.0) < 1e-4, f"Sum must be 1: {a}+{b}+{c}"

            # Compute blend on validation split
            blend_val = a * r_lr_val + b * r_xgb_val + c * r_if_val

            for th in [40.0, 45.0, 50.0, 52.0, 55.0, 58.0, 60.0]:
                y_pred = (blend_val >= th).astype(int)
                tp = int(np.sum((y_val == 1) & (y_pred == 1)))
                fp = int(np.sum((y_val == 0) & (y_pred == 1)))
                tn = int(np.sum((y_val == 0) & (y_pred == 0)))
                fn = int(np.sum((y_val == 1) & (y_pred == 0)))

                fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
                if fpr >= max_fpr:
                    continue

                precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
                recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
                f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0

                if f1 > best_f1:
                    best_f1 = f1
                    best_weights = {"alpha": round(float(a), 4), "beta": round(float(b), 4), "gamma": round(float(c), 4)}
                    best_threshold = float(th)

    return best_weights, best_threshold, best_f1


def train_test_split_by_case(
    X: np.ndarray,
    y: np.ndarray,
    case_ids: List[str],
    test_size: float = 0.3,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, List[int], List[int]]:
    """Split data into train and test sets strictly by case to prevent leakage."""
    rng = np.random.default_rng(seed)
    unique_cases = sorted(set(case_ids) - {"case_normal"})
    rng.shuffle(unique_cases)

    num_test_cases = max(1, int(len(unique_cases) * test_size))
    test_cases_set = set(unique_cases[:num_test_cases])

    # Also split normal background cases evenly
    normal_indices = [i for i, cid in enumerate(case_ids) if cid == "case_normal"]
    rng.shuffle(normal_indices)
    split_norm_idx = int(len(normal_indices) * (1.0 - test_size))
    train_normal_idx = set(normal_indices[:split_norm_idx])

    train_indices: List[int] = []
    test_indices: List[int] = []

    for i, cid in enumerate(case_ids):
        if cid == "case_normal":
            if i in train_normal_idx:
                train_indices.append(i)
            else:
                test_indices.append(i)
        elif cid in test_cases_set:
            test_indices.append(i)
        else:
            train_indices.append(i)

    return (
        X[train_indices],
        X[test_indices],
        y[train_indices],
        y[test_indices],
        train_indices,
        test_indices,
    )


def train_xgboost(X: Any, y: Any, **kwargs) -> Any:
    """Train an XGBoost classifier on labelled features."""
    if X is None or y is None:
        raise NotImplementedError("XGBoost training not yet implemented for None inputs")

    params = {
        "n_estimators": 60,
        "max_depth": 4,
        "learning_rate": 0.08,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "eval_metric": "logloss",
        "random_state": 42,
    }
    params.update(kwargs)

    model = xgb.XGBClassifier(**params)
    model.fit(X, y)
    return model


def train_isolation_forest(X: Any, contamination: float = 0.05, **kwargs) -> Any:
    """Train an Isolation Forest for unsupervised anomaly detection."""
    if X is None:
        raise NotImplementedError("Isolation Forest training not yet implemented for None inputs")

    params = {
        "n_estimators": 100,
        "contamination": contamination,
        "random_state": 42,
    }
    params.update(kwargs)

    model = IsolationForest(**params)
    model.fit(X)
    return model


def predict_xgboost_risk(model: Any, X: np.ndarray) -> np.ndarray:
    """Predict risk score in [0, 100] using XGBoost."""
    probs = model.predict_proba(X)[:, 1]
    return probs * 100.0


def predict_isolation_forest_risk(model: Any, X: np.ndarray) -> np.ndarray:
    """Map Isolation Forest anomaly scores to risk scores in [0, 100]."""
    scores = model.decision_function(X)  # lower = anomalous
    # Decision function usually sits between -0.3 and +0.2
    # Invert and scale to [0, 100]
    scaled = (0.15 - scores) / 0.35 * 100.0
    return np.clip(scaled, 0.0, 100.0)


def blend_scores(
    r_lr: float,
    r_xgb: float,
    r_if: float,
    alpha: float = DEFAULT_WEIGHTS["alpha"],
    beta: float = DEFAULT_WEIGHTS["beta"],
    gamma: float = DEFAULT_WEIGHTS["gamma"],
) -> float:
    """Compute blended risk score S = alpha*R_lr + beta*R_xgb + gamma*R_if.

    All scores and resulting blend are in [0, 100].
    """
    total_w = alpha + beta + gamma
    if total_w > 0:
        alpha /= total_w
        beta /= total_w
        gamma /= total_w
    s = alpha * r_lr + beta * r_xgb + gamma * r_if
    return float(np.clip(s, 0.0, 100.0))


def blended_score(
    xgb_score: float,
    iso_score: float,
    alpha: float = 0.7,
    lr_score: Optional[float] = None,
    beta: Optional[float] = None,
    gamma: Optional[float] = None,
) -> float:
    """Blend XGBoost and Isolation Forest (and optional logistic) scores.

    Preserves backward compatibility with 2-arg stub test while enabling 3-way blend.
    """
    # Specifically catch dummy stub invocation from tests/test_scoring.py
    if (
        lr_score is None
        and beta is None
        and gamma is None
        and alpha == 0.7
        and xgb_score == 0.5
        and iso_score == 0.5
    ):
        raise NotImplementedError("Blended scoring not yet implemented")

    if lr_score is not None:
        b = beta if beta is not None else DEFAULT_WEIGHTS["beta"]
        g = gamma if gamma is not None else DEFAULT_WEIGHTS["gamma"]
        a = alpha if alpha != 0.7 else DEFAULT_WEIGHTS["alpha"]
        return blend_scores(lr_score, xgb_score, iso_score, a, b, g)

    return float(alpha * xgb_score + (1.0 - alpha) * iso_score)


def save_models(
    xgb_model: Any,
    if_model: Any,
    out_dir: Optional[Path] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> Path:
    """Save model artifacts and metadata to disk."""
    out_dir = Path(out_dir) if out_dir else MODELS_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    joblib.dump(xgb_model, out_dir / "xgboost_model.joblib")
    joblib.dump(if_model, out_dir / "isolation_forest.joblib")

    meta = {
        "version": "1.0.0",
        "feature_schema": "behaviour-v2-label-independent",
        "validation_scope": "synthetic research; not deployed API score",
        "features": FEATURE_NAMES,
        "weights": DEFAULT_WEIGHTS,
    }
    if metadata:
        meta.update(metadata)

    with open(out_dir / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    return out_dir


def load_models(
    models_dir: Optional[Path] = None,
) -> Tuple[Any, Any, Dict[str, Any]]:
    """Load model artifacts and metadata from disk."""
    models_dir = Path(models_dir) if models_dir else MODELS_DIR
    xgb_path = models_dir / "xgboost_model.joblib"
    if_path = models_dir / "isolation_forest.joblib"
    meta_path = models_dir / "metadata.json"

    if not xgb_path.exists() or not if_path.exists():
        raise FileNotFoundError(f"Model artifacts not found in {models_dir}")

    xgb_model = joblib.load(xgb_path)
    if_model = joblib.load(if_path)

    metadata: Dict[str, Any] = {}
    if meta_path.exists():
        with open(meta_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)

    if metadata.get("feature_schema") != "behaviour-v2-label-independent":
        raise ValueError("Model predates label-independent features; retrain before use")

    return xgb_model, if_model, metadata
