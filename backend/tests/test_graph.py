"""Tests for graph construction and analytics."""

import pytest

from kautilya.features.behaviour import compute_all_features
from kautilya.graph.analysis import betweenness, top_collector, trace_paths
from kautilya.graph.builder import build_graph


@pytest.fixture()
def demo_graph(demo_transactions, account_types):
    """Build the demo-case graph with features attached."""
    feats = compute_all_features(demo_transactions, account_types)
    return build_graph(demo_transactions, account_types, feats)


class TestBuilder:
    """Graph construction tests."""

    def test_node_count(self, demo_graph):
        """13 unique accounts → 13 nodes.

        (The spec text says 12; that appears to be a minor count error —
        V1-V5 + A1-A4 + CO_X + CO_Y + Z + OFFRAMP = 13.)
        """
        assert demo_graph.number_of_nodes() == 13

    def test_edge_count(self, demo_graph):
        """14 transactions with unique (src, dst) pairs → 14 edges."""
        assert demo_graph.number_of_edges() == 14

    def test_node_attributes(self, demo_graph):
        """Every node must carry an ``account_type`` attribute."""
        for _, attrs in demo_graph.nodes(data=True):
            assert "account_type" in attrs


class TestAnalysis:
    """Graph analytics tests."""

    def test_top_collector_is_z(self, demo_graph):
        """Z should have the highest betweenness centrality."""
        assert top_collector(demo_graph) == "Z"

    def test_betweenness_z_positive(self, demo_graph):
        """Z's betweenness centrality must be positive."""
        bc = betweenness(demo_graph)
        assert bc["Z"] > 0

    def test_trace_v1_to_offramp(self, demo_graph):
        """There should be at least one path from V1 to OFFRAMP."""
        paths = trace_paths(demo_graph, "V1", "OFFRAMP")
        assert len(paths) >= 1
        # Every path must start at V1 and end at OFFRAMP
        for p in paths:
            assert p[0] == "V1"
            assert p[-1] == "OFFRAMP"

    def test_all_victims_reach_offramp(self, demo_graph):
        """Every victim must have at least one path to OFFRAMP."""
        for v in ["V1", "V2", "V3", "V4", "V5"]:
            paths = trace_paths(demo_graph, v, "OFFRAMP")
            assert len(paths) >= 1, f"No path from {v} to OFFRAMP"
