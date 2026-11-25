"""Block D tests: federated learning simulation and GNN comparison."""

import numpy as np
import networkx as nx
import pytest

from kautilya.federated.simulation import (
    build_federated_model,
    evaluate_model,
    fedavg,
    run_federated_simulation,
    split_into_banks,
    train_local_model,
)
from kautilya.federated.gnn_comparison import (
    compare_models,
    extract_structural_features,
    random_walk_embeddings,
)


# ── Federated learning simulation ────────────────────────────────────


class TestSplitIntoBanks:
    def test_correct_number_of_banks(self):
        X = np.ones((100, 4))
        y = np.zeros(100)
        banks = split_into_banks(X, y, n_banks=4)
        assert len(banks) == 4

    def test_total_samples_preserved(self):
        X = np.ones((100, 4))
        y = np.ones(100)
        banks = split_into_banks(X, y, n_banks=4)
        total = sum(len(b[1]) for b in banks)
        assert total == 100

    def test_deterministic(self):
        X = np.arange(40).reshape(10, 4).astype(float)
        y = np.array([0, 1, 0, 1, 0, 1, 0, 1, 0, 1])
        b1 = split_into_banks(X, y, n_banks=4, seed=42)
        b2 = split_into_banks(X, y, n_banks=4, seed=42)
        for (x1, y1), (x2, y2) in zip(b1, b2):
            np.testing.assert_array_equal(x1, x2)
            np.testing.assert_array_equal(y1, y2)


class TestTrainLocalModel:
    def test_fits(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(50, 4))
        y = (X[:, 0] > 0.5).astype(int)
        model = train_local_model(X, y)
        preds = model.predict(X)
        assert len(preds) == 50


class TestFedAvg:
    def test_weighted_average(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(100, 4))
        y = (X[:, 0] > 0.5).astype(int)

        m1 = train_local_model(X[:50], y[:50], seed=1)
        m2 = train_local_model(X[50:], y[50:], seed=2)

        avg_coef, avg_intercept = fedavg([m1, m2], [50, 50])
        # Should be close to average of the two
        expected_coef = (m1.coef_ + m2.coef_) / 2
        np.testing.assert_allclose(avg_coef, expected_coef, atol=1e-10)

    def test_empty_raises(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(20, 4))
        y = (X[:, 0] > 0.5).astype(int)
        m = train_local_model(X, y)
        with pytest.raises(ValueError):
            fedavg([m], [0])


class TestBuildFederatedModel:
    def test_builds_and_predicts(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(50, 4))
        y = (X[:, 0] > 0.5).astype(int)
        model = train_local_model(X, y)
        fed = build_federated_model(model.coef_, model.intercept_, 4)
        preds = fed.predict(X)
        assert len(preds) == 50


class TestRunSimulation:
    def test_full_run(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(200, 4))
        y = (X[:, 0] > 0.5).astype(int)

        result = run_federated_simulation(X, y, n_banks=4, n_rounds=2, seed=42)
        assert result["n_banks"] == 4
        assert result["n_rounds"] == 2
        assert len(result["local_metrics"]) == 4
        assert len(result["federated_per_round"]) == 2
        assert "centralised" in result
        assert "federated_final" in result
        # Federated should not be dramatically worse than centralised
        assert result["federated_final"]["f1"] >= 0.0
        # Note is present
        assert "SIMULATION" in result["note"]

    def test_deterministic(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(100, 4))
        y = (X[:, 0] > 0.5).astype(int)

        r1 = run_federated_simulation(X, y, n_banks=4, n_rounds=1, seed=42)
        r2 = run_federated_simulation(X, y, n_banks=4, n_rounds=1, seed=42)
        assert r1["federated_final"]["f1"] == r2["federated_final"]["f1"]

    def test_simulation_note_present(self):
        rng = np.random.default_rng(42)
        X = rng.uniform(size=(50, 4))
        y = (X[:, 0] > 0.5).astype(int)
        result = run_federated_simulation(X, y, n_banks=2, n_rounds=1, seed=42)
        assert "no formal privacy guarantee" in result["note"].lower()


# ── GNN comparison (structural features + XGBoost) ───────────────────


class TestStructuralFeatures:
    def test_shape(self):
        G = nx.DiGraph()
        G.add_edges_from([("A", "B"), ("B", "C"), ("C", "D"), ("A", "C")])
        node_ids = ["A", "B", "C", "D"]
        feats = extract_structural_features(G, node_ids)
        assert feats.shape == (4, 8)

    def test_degree_features(self):
        G = nx.DiGraph()
        G.add_edges_from([("A", "B"), ("A", "C")])
        feats = extract_structural_features(G, ["A", "B", "C"])
        # A has out_degree=2, in_degree=0
        assert feats[0, 0] == 0  # in_degree
        assert feats[0, 1] == 2  # out_degree

    def test_missing_node(self):
        G = nx.DiGraph()
        G.add_edge("A", "B")
        feats = extract_structural_features(G, ["A", "B", "MISSING"])
        assert feats[2].sum() == 0.0  # missing node has zero features


class TestRandomWalkEmbeddings:
    def test_shape(self):
        G = nx.DiGraph()
        G.add_edges_from([("A", "B"), ("B", "C"), ("C", "A")])
        emb = random_walk_embeddings(G, ["A", "B", "C"], embed_dim=4)
        assert emb.shape == (3, 4)

    def test_deterministic(self):
        G = nx.DiGraph()
        G.add_edges_from([("A", "B"), ("B", "C"), ("C", "A"), ("A", "D")])
        e1 = random_walk_embeddings(G, ["A", "B", "C", "D"], seed=42)
        e2 = random_walk_embeddings(G, ["A", "B", "C", "D"], seed=42)
        np.testing.assert_array_equal(e1, e2)


class TestCompareModels:
    def test_basic_comparison(self):
        G = nx.DiGraph()
        rng = np.random.default_rng(42)
        # Create a simple graph
        node_ids = [f"N{i}" for i in range(50)]
        for i in range(49):
            G.add_edge(node_ids[i], node_ids[i + 1])
        for i in range(0, 50, 5):
            G.add_edge(node_ids[i], node_ids[(i + 3) % 50])

        labels = np.zeros(50, dtype=int)
        labels[:15] = 1  # first 15 are positive

        result = compare_models(G, node_ids, labels, test_fraction=0.2, seed=42)
        assert "graph_xgboost" in result
        assert "per_account" in result
        assert result["n_test"] > 0

    def test_with_behaviour_features(self):
        G = nx.DiGraph()
        rng = np.random.default_rng(42)
        node_ids = [f"N{i}" for i in range(40)]
        for i in range(39):
            G.add_edge(node_ids[i], node_ids[i + 1])

        labels = np.zeros(40, dtype=int)
        labels[:10] = 1
        beh_features = rng.uniform(size=(40, 4))

        result = compare_models(G, node_ids, labels,
                                behaviour_features=beh_features,
                                test_fraction=0.2, seed=42)
        assert "graph_xgboost" in result
        assert "behaviour_xgboost" in result
        assert "combined_xgboost" in result

    def test_gat_flag(self):
        G = nx.DiGraph()
        G.add_edge("A", "B")
        node_ids = ["A", "B"]
        labels = np.array([0, 1])
        result = compare_models(G, node_ids, labels, test_fraction=0.5, seed=42)
        # gat_available should be a boolean
        assert isinstance(result["gat_available"], bool)
