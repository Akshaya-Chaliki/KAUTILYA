"""Regression tests for ledger-backed Copilot time-window queries."""

from __future__ import annotations

from dataclasses import dataclass

from kautilya.copilot.query_engine import QueryPlan, build_query_plan, execute_query
from kautilya.graph.builder import build_graph


@dataclass
class _Txn:
    txn_id: str
    from_account: str
    to_account: str
    amount: int
    timestamp: str
    channel: str = "UPI"


def test_same_pair_transfers_on_different_days_returns_target_day_only() -> None:
    txns = [
        _Txn("TX_1", "AA", "ZZ", 100, "2026-12-09T10:00:00"),
        _Txn("TX_2", "AA", "ZZ", 900, "2026-12-10T10:00:00"),
    ]
    G = build_graph(txns, {"AA": "victim", "ZZ": "control"})

    # Graph visualization remains aggregated into one edge
    assert G.edges["AA", "ZZ"]["amount"] == 1000
    assert G.edges["AA", "ZZ"]["txn_ids"] == ["TX_1", "TX_2"]

    for query in (
        "Who sent money to ZZ on 2026-12-10?",
        "Who sent money to ZZ on 10 December 2026?",
        "Who sent money to ZZ between 2026-12-10 and 2026-12-10",
    ):
        plan = build_query_plan(query)
        assert plan.accepted
        res = execute_query(plan, G)
        assert res.error is None
        assert res.data == [
            {
                "sender": "AA",
                "amount": 900,
                "timestamp": "2026-12-10T10:00:00",
                "txn_ids": ["TX_2"],
                "txn_count": 1,
            }
        ]
        assert res.plan.parameters["timezone"] == "Asia/Kolkata"
        assert "window_start" in res.plan.parameters
        assert "window_end" in res.plan.parameters


def test_same_pair_multiple_transfers_inside_window_sum_and_list_txn_ids() -> None:
    txns = [
        _Txn("TX_1", "AA", "ZZ", 100, "2026-12-09T23:59:59"),
        _Txn("TX_2", "AA", "ZZ", 400, "2026-12-10T00:00:00"),
        _Txn("TX_3", "AA", "ZZ", 500, "2026-12-10T23:59:59"),
        _Txn("TX_4", "AA", "ZZ", 700, "2026-12-11T00:00:00"),
    ]
    G = build_graph(txns, {"AA": "victim", "ZZ": "control"})
    plan = build_query_plan("Who sent money to ZZ on 2026-12-10?")
    res = execute_query(plan, G)

    assert res.error is None
    assert res.data == [
        {
            "sender": "AA",
            "amount": 900,
            "timestamp": "2026-12-10T00:00:00",
            "txn_ids": ["TX_2", "TX_3"],
            "txn_count": 2,
        }
    ]


def test_timezone_offsets_are_normalized_accurately() -> None:
    txns = [
        # 2026-12-09T23:59:59+05:30 -> outside 2026-12-10 IST
        _Txn("TX_EARLY", "AA", "ZZ", 111, "2026-12-09T18:29:59Z"),
        # 2026-12-10T00:00:00+05:30 -> inside 2026-12-10 IST, outside 2026-12-10 UTC
        _Txn("TX_IST_START", "AA", "ZZ", 200, "2026-12-09T18:30:00Z"),
        # 2026-12-10T10:00:00+05:30 (04:30:00Z) -> inside both
        _Txn("TX_IST_COMPACT", "AA", "ZZ", 300, "2026-12-10T10:00:00+0530"),
        # 2026-12-10T15:30:00+05:30 (10:00:00Z) -> inside both
        _Txn("TX_US", "BB", "ZZ", 450, "2026-12-10T05:00:00-05:00"),
    ]
    G = build_graph(txns, {"AA": "victim", "BB": "victim", "ZZ": "control"})

    res_ist = execute_query(build_query_plan("Who sent money to ZZ on 2026-12-10 IST?"), G)
    assert res_ist.error is None
    assert res_ist.plan.parameters["timezone"] == "Asia/Kolkata"
    assert [(r["sender"], r["amount"], r["txn_ids"]) for r in res_ist.data] == [
        ("AA", 500, ["TX_IST_START", "TX_IST_COMPACT"]),
        ("BB", 450, ["TX_US"]),
    ]

    res_utc = execute_query(build_query_plan("Who sent money to ZZ on 2026-12-10 UTC?"), G)
    assert res_utc.error is None
    assert res_utc.plan.parameters["timezone"] == "UTC"
    assert [(r["sender"], r["amount"], r["txn_ids"]) for r in res_utc.data] == [
        ("BB", 450, ["TX_US"]),
        ("AA", 300, ["TX_IST_COMPACT"]),
    ]


def test_reversed_input_ordering_produces_identical_graph_and_results() -> None:
    forward = [
        _Txn("TX_1", "AA", "ZZ", 100, "2026-12-09T10:00:00"),
        _Txn("TX_2", "AA", "ZZ", 400, "2026-12-10T09:00:00"),
        _Txn("TX_3", "AA", "ZZ", 500, "2026-12-10T14:00:00"),
    ]
    reversed_txns = list(reversed(forward))
    types = {"AA": "victim", "ZZ": "control"}

    g_fwd = build_graph(forward, types)
    g_rev = build_graph(reversed_txns, types)

    assert g_fwd.edges["AA", "ZZ"] == g_rev.edges["AA", "ZZ"]

    plan = build_query_plan("Who sent money to ZZ on 2026-12-10?")
    assert execute_query(plan, g_fwd).data == execute_query(plan, g_rev).data
    assert (
        execute_query(plan, g_fwd, transactions=forward).data
        == execute_query(plan, g_fwd, transactions=reversed_txns).data
    )


def test_rolling_window_hours_anchors_to_latest_raw_transfer() -> None:
    txns = [
        _Txn("TX_1", "AA", "ZZ", 100, "2026-12-09T08:00:00+05:30"),
        _Txn("TX_2", "AA", "ZZ", 900, "2026-12-10T10:00:00+05:30"),
    ]
    G = build_graph(txns, {"AA": "victim", "ZZ": "control"})
    plan = build_query_plan("Who sent money to ZZ in the last 12 hours?")
    res = execute_query(plan, G)

    assert res.error is None
    assert res.data[0]["amount"] == 900
    assert res.data[0]["txn_ids"] == ["TX_2"]
    # Original QueryPlan parameters remain unmutated for safe reuse
    assert "window_start" not in plan.parameters


def test_inverted_window_and_write_commands_are_rejected() -> None:
    txns = [_Txn("TX_1", "AA", "ZZ", 100, "2026-12-10T10:00:00")]
    G = build_graph(txns, {"AA": "victim", "ZZ": "control"})

    bad_plan = QueryPlan(
        intent="senders_to_node",
        description="test",
        parameters={
            "node": "ZZ",
            "start_time": "2026-12-11T00:00:00",
            "end_time": "2026-12-10T00:00:00",
        },
        accepted=True,
    )
    res = execute_query(bad_plan, G)
    assert res.data == []
    assert res.error is not None and "after end_time" in res.error

    write_plan = build_query_plan("freeze senders to ZZ immediately")
    assert write_plan.accepted is False