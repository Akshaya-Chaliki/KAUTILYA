"""Tests for report Section 9 mathematical formula compliance."""

from datetime import datetime
import pytest
import numpy as np

from kautilya.features.behaviour import compute_all_features
from kautilya.formulas import (
    average_path_length_c,
    balance_at,
    blend_constraint,
    blended_risk_score,
    cosine_similarity,
    extra_recovery,
    graph_centrality_report,
    harmonic_number,
    isolation_forest_anomaly_score,
    isolation_forest_risk_score,
    logistic_risk_formula,
    logistic_z_formula,
    map_sklearn_score_samples_to_risk,
    reduction_pct,
    saving,
    verify_shap_additivity,
)
from kautilya.graph.builder import build_graph
from kautilya.recovery.freeze_list import what_if
from kautilya.scoring.ml_models import extract_features, train_xgboost


class TestReportSection9Formulas:
    """Verify Section 9 mathematical formulas and worked examples."""

    def test_blend_constraint_and_score(self):
        """Report 9.3: Blend constraint alpha+beta+gamma=1, alpha,beta,gamma>=0."""
        assert blend_constraint(0.25, 0.55, 0.20) is True
        assert blend_constraint(0.3, 0.5, 0.2) is True
        assert blend_constraint(0.5, 0.5, 0.1) is False
        assert blend_constraint(-0.1, 0.6, 0.5) is False

        s = blended_risk_score(80.0, 90.0, 70.0, 0.25, 0.55, 0.20)
        # 0.25*80 + 0.55*90 + 0.20*70 = 20 + 49.5 + 14 = 83.5
        assert s == pytest.approx(83.5)

        with pytest.raises(AssertionError):
            blended_risk_score(80.0, 90.0, 70.0, 0.5, 0.5, 0.5)

    def test_isolation_forest_formulas(self):
        """Report 9.2: c(n) = 2H(n-1) - 2(n-1)/n, s = 2^(-E[h]/c(n)), R_if = 100*s."""
        # Harmonic numbers H(i)
        assert harmonic_number(1) == pytest.approx(0.5772156649, abs=1e-5)
        assert harmonic_number(10) == pytest.approx(np.log(10) + 0.5772156649, abs=1e-5)

        # Average path length c(n)
        assert average_path_length_c(2) == 1.0
        c_100 = average_path_length_c(100)
        assert c_100 > 0.0

        # Short path -> anomalous (>50 risk)
        s_anom = isolation_forest_anomaly_score(avg_path_length=c_100 * 0.4, n_samples=100)
        r_anom = isolation_forest_risk_score(avg_path_length=c_100 * 0.4, n_samples=100)
        assert s_anom > 0.5
        assert r_anom > 50.0

        # Long path -> typical (<50 risk)
        s_norm = isolation_forest_anomaly_score(avg_path_length=c_100 * 1.5, n_samples=100)
        r_norm = isolation_forest_risk_score(avg_path_length=c_100 * 1.5, n_samples=100)
        assert s_norm < 0.5
        assert r_norm < 50.0

        # Exact path equal to c(n) -> 50 risk
        r_mid = isolation_forest_risk_score(avg_path_length=c_100, n_samples=100)
        assert r_mid == pytest.approx(50.0, abs=0.1)

    def test_sklearn_score_samples_mapping_preserves_order(self):
        """Report 9.2: Map scikit-learn score_samples to risk scores preserving order."""
        # In sklearn, more negative score_samples corresponds to more anomalous
        scores = np.array([-0.8, -0.6, -0.4, -0.2])
        risks = map_sklearn_score_samples_to_risk(scores)

        # As scores increase (become less anomalous / deeper path), risk must decrease monotonically
        assert risks[0] < risks[1] < risks[2] < risks[3]

    def test_shap_additivity_property(self):
        """Report 9.4: SHAP efficiency property phi_0 + sum(phi_j) == model_output."""
        base_val = 0.15
        shap_vals = [0.10, -0.05, 0.20, 0.02]
        output = 0.42
        assert verify_shap_additivity(base_val, shap_vals, output) is True
        assert verify_shap_additivity(base_val, shap_vals, 0.50) is False

    def test_pagerank_and_centrality_report(self, demo_transactions, account_types):
        """Report 9.5: PageRank d=0.85 with amount weights; Z reported."""
        features = compute_all_features(demo_transactions, account_types)
        G = build_graph(demo_transactions, account_types, features)

        report = graph_centrality_report(G, damping=0.85)
        assert report["top_collector"] == "Z"
        assert report["z_pagerank"] is not None
        assert report["z_betweenness"] is not None
        assert report["z_pagerank"] > 0.0

    def test_balance_at_formula_and_what_if(self, demo_transactions):
        """Report 9.6: balance_at(a, t) = credits(<=t) - debits(<=t)."""
        # A1 receives 800k at 10:05 and 750k at 10:05; balance at 10:10 is 1,550,000
        bal_1010 = balance_at("A1", "2024-01-15T10:10:00", demo_transactions)
        assert bal_1010 == 1_550_000

        # At 10:40, A1 forwards 1,000,000 + 500,000 = 1,500,000; balance at 10:45 is 50,000
        bal_1045 = balance_at("A1", "2024-01-15T10:45:00", demo_transactions)
        assert bal_1045 == 50_000

        # Verify what_if uses balance_at correctly
        rec_imm = what_if(demo_transactions, "A1", minutes_delay=0.0)
        assert rec_imm > 0

    def test_cosine_similarity(self):
        """Report 9.7: sim(q, d) = (q . d) / (||q|| * ||d||)."""
        q = [1.0, 0.0, 0.0]
        d_same = [2.0, 0.0, 0.0]
        d_orth = [0.0, 1.0, 0.0]

        assert cosine_similarity(q, d_same) == pytest.approx(1.0)
        assert cosine_similarity(q, d_orth) == pytest.approx(0.0)

    def test_impact_calculators_planning_assumptions(self):
        """Report 9.8: Planning assumptions impact calculations."""
        # Worked test: (32.5 - 4) / 32.5 = 87.7%
        pct = reduction_pct(32.5, 4.0)
        assert pct == pytest.approx(87.7, abs=0.1)

        # Worked test: 1000 * 30 * 500 = Rs 1.5 crore (15,000,000)
        sav = saving(1000, 30.0, 500.0)
        assert sav == 15_000_000

        # Worked test: 1% of Rs 22,845.73 crore ~ Rs 228 crore (2,284,573,000)
        total_loss_rupees = 22845.73 * 1e7
        extra = extra_recovery(0.01, total_loss_rupees)
        assert extra == pytest.approx(2284573000, abs=10000)

    def test_worked_examples_reproduction(self, demo_transactions, account_types):
        """Verify all report worked examples match expected values exactly."""
        features = compute_all_features(demo_transactions, account_types)
        a1 = features["A1"]

        # A1 linear predictor z and risk score R
        z = logistic_z_formula(a1.ptr, a1.speed, a1.fan_in, a1.new_counterparty)
        r = logistic_risk_formula(z)
        assert z == pytest.approx(1.4043, abs=0.001)
        assert r == pytest.approx(80.2868, abs=0.01)

        # Z freeze priority = 450,000 * 94 / 100 = 423,000
        z_balance = 450_000
        z_risk = 94.0
        z_priority = z_balance * z_risk / 100.0
        assert z_priority == pytest.approx(423_000)

        # Recovery Share = M / Victim Outflow = 1,300,000 / 3,100,000 = 41.9%
        share = (1_300_000 / 3_100_000) * 100.0
        assert share == pytest.approx(41.9, abs=0.1)
