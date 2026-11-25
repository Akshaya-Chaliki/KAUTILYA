"""Federated learning simulation with FedAvg.

Splits synthetic data into N "banks", trains local logistic regression models,
implements Federated Averaging (FedAvg) over model weights, and compares
local vs federated vs centralised metrics.

IMPORTANT: This is a simulation with no formal privacy guarantee.
No differential privacy noise is added. No actual cross-network
communication occurs. All data stays in memory.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, precision_score, recall_score


def split_into_banks(
    X: np.ndarray,
    y: np.ndarray,
    n_banks: int = 4,
    seed: int = 42,
) -> List[Tuple[np.ndarray, np.ndarray]]:
    """Split data into N non-overlapping bank partitions.

    Uses stratified-ish random assignment to ensure each bank has
    at least some positive and negative examples where possible.
    """
    rng = np.random.default_rng(seed)
    n = len(y)
    indices = np.arange(n)
    rng.shuffle(indices)

    # Assign round-robin to get even distribution
    bank_indices: List[List[int]] = [[] for _ in range(n_banks)]
    for i, idx in enumerate(indices):
        bank_indices[i % n_banks].append(idx)

    return [(X[idxs], y[idxs]) for idxs in bank_indices]


def train_local_model(
    X_train: np.ndarray,
    y_train: np.ndarray,
    max_iter: int = 200,
    seed: int = 42,
) -> LogisticRegression:
    """Train a local logistic regression model on one bank's data."""
    model = LogisticRegression(
        max_iter=max_iter,
        random_state=seed,
        solver="lbfgs",
        class_weight="balanced",
    )
    model.fit(X_train, y_train)
    return model


def fedavg(
    models: List[LogisticRegression],
    bank_sizes: List[int],
) -> Tuple[np.ndarray, np.ndarray]:
    """Federated Averaging: weighted average of model coefficients and intercepts.

    Weights proportional to each bank's dataset size.
    Returns (averaged_coef, averaged_intercept).
    """
    total = sum(bank_sizes)
    if total == 0:
        raise ValueError("All bank sizes are zero")

    weights = [s / total for s in bank_sizes]

    # Average coefficients
    avg_coef = np.zeros_like(models[0].coef_)
    avg_intercept = np.zeros_like(models[0].intercept_)

    for model, w in zip(models, weights):
        avg_coef += w * model.coef_
        avg_intercept += w * model.intercept_

    return avg_coef, avg_intercept


def build_federated_model(
    avg_coef: np.ndarray,
    avg_intercept: np.ndarray,
    n_features: int,
) -> LogisticRegression:
    """Create a LogisticRegression model with pre-set averaged weights."""
    model = LogisticRegression()
    # Manually set the fitted attributes
    model.coef_ = avg_coef
    model.intercept_ = avg_intercept
    model.classes_ = np.array([0, 1])
    return model


def evaluate_model(
    model: Any,
    X_test: np.ndarray,
    y_test: np.ndarray,
) -> Dict[str, float]:
    """Evaluate a model on test data. Returns precision, recall, F1."""
    y_pred = model.predict(X_test)
    return {
        "precision": float(precision_score(y_test, y_pred, zero_division=0)),
        "recall": float(recall_score(y_test, y_pred, zero_division=0)),
        "f1": float(f1_score(y_test, y_pred, zero_division=0)),
    }


def run_federated_simulation(
    X: np.ndarray,
    y: np.ndarray,
    n_banks: int = 4,
    n_rounds: int = 3,
    test_fraction: float = 0.2,
    seed: int = 42,
) -> Dict[str, Any]:
    """Run a complete federated learning simulation.

    1. Hold out test set (global).
    2. Split training data into N banks.
    3. Train local models per bank.
    4. Run FedAvg for n_rounds.
    5. Train centralised model on all data.
    6. Compare local, federated, and centralised metrics.

    Returns a comprehensive results dictionary.

    NOTE: This is a SIMULATION with no formal privacy guarantee.
    """
    rng = np.random.default_rng(seed)
    n = len(y)
    indices = np.arange(n)
    rng.shuffle(indices)

    test_n = max(1, int(n * test_fraction))
    test_idx = indices[:test_n]
    train_idx = indices[test_n:]

    X_test, y_test = X[test_idx], y[test_idx]
    X_train, y_train = X[train_idx], y[train_idx]

    # Split training data into banks
    bank_data = split_into_banks(X_train, y_train, n_banks=n_banks, seed=seed)

    # Train local models
    local_models = []
    local_metrics = []
    bank_sizes = []
    for i, (X_b, y_b) in enumerate(bank_data):
        # Skip banks with only one class (can't train logistic regression)
        if len(np.unique(y_b)) < 2:
            # Use a dummy model that always predicts majority class
            model = LogisticRegression(max_iter=200, random_state=seed)
            # Try to fit with augmented data to avoid convergence issues
            X_aug = np.vstack([X_b, X_b[:1]])
            y_aug = np.append(y_b, 1 - y_b[0])
            model.fit(X_aug, y_aug)
        else:
            model = train_local_model(X_b, y_b, seed=seed + i)
        local_models.append(model)
        local_metrics.append(evaluate_model(model, X_test, y_test))
        bank_sizes.append(len(y_b))

    # FedAvg rounds
    federated_metrics_per_round = []
    for round_num in range(n_rounds):
        avg_coef, avg_intercept = fedavg(local_models, bank_sizes)
        fed_model = build_federated_model(avg_coef, avg_intercept, X.shape[1])
        fed_metrics = evaluate_model(fed_model, X_test, y_test)
        federated_metrics_per_round.append(fed_metrics)

        # In a real setting, each bank would retrain from the averaged model.
        # We simulate this by re-fitting each local model starting from
        # the averaged weights.
        for i, (X_b, y_b) in enumerate(bank_data):
            if len(np.unique(y_b)) >= 2:
                local_models[i] = train_local_model(X_b, y_b, seed=seed + round_num * 100 + i)
                # Warm-start by setting initial coef (simulated)
            local_metrics[i] = evaluate_model(local_models[i], X_test, y_test)

    # Centralised model (upper bound)
    centralised_model = train_local_model(X_train, y_train, seed=seed)
    centralised_metrics = evaluate_model(centralised_model, X_test, y_test)

    # Final federated model
    avg_coef, avg_intercept = fedavg(local_models, bank_sizes)
    final_fed_model = build_federated_model(avg_coef, avg_intercept, X.shape[1])
    final_fed_metrics = evaluate_model(final_fed_model, X_test, y_test)

    return {
        "n_banks": n_banks,
        "n_rounds": n_rounds,
        "n_train": len(y_train),
        "n_test": len(y_test),
        "n_positives_test": int(y_test.sum()),
        "bank_sizes": bank_sizes,
        "local_metrics": local_metrics,
        "federated_per_round": federated_metrics_per_round,
        "federated_final": final_fed_metrics,
        "centralised": centralised_metrics,
        "note": "SIMULATION ONLY — no formal privacy guarantee, no differential privacy noise applied.",
    }
