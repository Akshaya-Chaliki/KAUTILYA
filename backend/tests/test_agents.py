"""Tests for multi-agent pipeline: 7 agents, supervisor controller, human gate, and hash chain."""

import pytest

from kautilya.agents.base import CaseStatus
from kautilya.agents.supervisor import Supervisor
from kautilya.config import SAMPLE_DIR
from kautilya.ingestion.parsers import parse_accounts_csv, parse_transactions_csv


@pytest.fixture
def demo_data():
    accts_res = parse_accounts_csv(SAMPLE_DIR / "accounts.csv")
    txns_res, _ = parse_transactions_csv(SAMPLE_DIR / "transactions.csv")
    return accts_res.records, txns_res


def test_supervisor_initialization(demo_data):
    """Supervisor initializes with case_id in INTAKE status."""
    accounts, txns = demo_data
    sup = Supervisor.create_case("case_test_001", accounts, txns)

    assert sup.state.case_id == "case_test_001"
    assert sup.state.status == CaseStatus.INTAKE
    assert len(sup.state.transactions) == 14
    assert len(sup.state.accounts) == 13


def test_all_seven_agents_run_in_order_on_demo_case(demo_data):
    """All 7 agents run in order on demo case, stopping at human approval gate."""
    accounts, txns = demo_data
    sup = Supervisor.create_case("case_demo_agents", accounts, txns)

    # 1. Run up to human gate (Agents 1-5: Triage, Tracer, Analyst, EntityResolver, Recovery)
    pre_gate_results = sup.run_until_gate()
    assert len(pre_gate_results) == 5

    # Check state after RecoveryAgent
    assert sup.state.status == CaseStatus.AWAITING_APPROVAL
    assert sup.state.approval_granted is False
    assert sup.state.validation_result.conserved is True
    assert sup.state.graph_data["top_collector"] == "Z"
    assert "A1" in sup.state.scores
    from kautilya.pipeline import run_case
    expected = run_case(txns, sup.state.account_types)
    assert expected["scoring_mode"] == "hybrid"
    assert sup.state.scores == expected["scores"]
    assert len(sup.state.freeze_recommendations) == 6

    # 2. Verify nothing executes past gate without approval
    with pytest.raises(PermissionError) as exc_info:
        sup.resume()
    assert "Human approval has not been granted" in str(exc_info.value)

    # 3. Grant Human Approval
    sup.approve(approver="Inspector_Sharma")
    assert sup.state.status == CaseStatus.APPROVED
    assert sup.state.approval_granted is True
    assert sup.state.approved_by == "Inspector_Sharma"

    # 4. Resume past gate (Agents 6-7: Legal, Report)
    post_gate_results = sup.resume()
    assert len(post_gate_results) == 2
    assert sup.state.status == CaseStatus.CLOSED

    # Check Legal & Report outputs
    assert len(sup.state.legal_packet["statutory_notices"]) == 6
    assert sup.state.final_report["top_collector"] == "Z"
    assert sup.state.final_report["total_victim_loss"] == 3_100_000


def test_every_agent_step_logged_and_hash_chain_verifies(demo_data):
    """Every agent step and tool call must be recorded in audit log and hash chain must verify."""
    accounts, txns = demo_data
    sup = Supervisor.create_case("case_audit_trace", accounts, txns)

    # Full execution
    sup.run_full(auto_approve=True, approver="Officer_Verma")

    # Verify agent trace
    trace = sup.state.agent_trace
    assert len(trace) >= 12  # At least start + complete for 7 agents + approval

    agent_names = [e["agent"] for e in trace]
    assert "TriageAgent" in agent_names
    assert "TracerAgent" in agent_names
    assert "AnalystAgent" in agent_names
    assert "EntityResolverAgent" in agent_names
    assert "RecoveryAgent" in agent_names
    assert "HumanInvestigator" in agent_names
    assert "LegalAgent" in agent_names
    assert "ReportAgent" in agent_names

    # Cryptographic verification of SHA-256 chain
    chain_check = sup.verify_audit_chain()
    assert chain_check is None  # None indicates unbroken cryptographic integrity


def test_human_gate_blocks_unauthorized_execution(demo_data):
    """Direct execution of post-gate agents without approval must raise PermissionError."""
    accounts, txns = demo_data
    sup = Supervisor.create_case("case_gate_violation", accounts, txns)
    sup.run_until_gate()

    # Attempt to directly invoke LegalAgent
    from kautilya.agents.agents import LegalAgent, ReportAgent
    with pytest.raises(PermissionError):
        LegalAgent().execute(sup.state)

    with pytest.raises(PermissionError):
        ReportAgent().execute(sup.state)
