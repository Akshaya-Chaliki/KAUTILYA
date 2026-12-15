"""Tests for Block A: Legal RAG, Copilot Query Engine, and Narrative Drafter.

Tests:
  Legal RAG (10 retrieval tests + 1 out-of-scope):
    - Correct retrieval for key statutory findings
    - Empty result for out-of-scope queries
  Copilot:
    - Accepted intent matching and parameter extraction
    - Rejection of unrecognised queries
  Drafter:
    - TemplateDrafter produces valid output
    - OutputValidator rejects hallucinated numbers
    - Local Ollama draft validation
"""

from __future__ import annotations

import sys
from pathlib import Path

import networkx as nx
import pytest

# Ensure backend is on path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kautilya.legal_rag.rag import LegalRAG, LegalChunk
from kautilya.copilot.query_engine import (
    QueryPlan,
    build_query_plan,
    execute_query,
    match_intent,
)
from kautilya.llm.base import (
    Drafter,
    NotConfigured,
    NumericViolation,
    OllamaDrafter,
    TemplateDrafter,
    validate_output,
)
from kautilya.config import DATA_DIR


# ═══════════════════════════════════════════════════════════════════════
# Legal RAG Tests
# ═══════════════════════════════════════════════════════════════════════

@pytest.fixture(scope="module")
def rag():
    """Build a RAG index over the legal texts in data/legal/."""
    legal_dir = DATA_DIR / "legal"
    r = LegalRAG(legal_dir)
    count = r.load_texts()
    assert count > 0, "No legal texts found in data/legal/"
    r.build_index()
    return r


class TestLegalRAGRetrieval:
    """10 sample retrieval tests for correctness + 1 out-of-scope."""

    def test_pmla_money_laundering_offence(self, rag):
        """PMLA Section 3 defines the offence of money-laundering."""
        results = rag.query("offence of money laundering", top_k=3)
        assert len(results) > 0
        top = results[0]
        assert top.chunk.document == "pmla_2002"
        assert "money-laundering" in top.chunk.text.lower() or "money laundering" in top.chunk.text.lower()

    def test_pmla_punishment(self, rag):
        """PMLA Section 4 specifies punishment."""
        results = rag.query("punishment for money laundering imprisonment", top_k=3)
        assert len(results) > 0
        assert any("punishable" in r.chunk.text.lower() for r in results)

    def test_pmla_attachment(self, rag):
        """PMLA Section 5 covers provisional attachment."""
        results = rag.query("provisional attachment of property money laundering", top_k=3)
        assert len(results) > 0
        assert any("attach" in r.chunk.text.lower() for r in results)

    def test_pmla_reporting_obligation(self, rag):
        """PMLA Section 12A — suspicious transaction reporting."""
        results = rag.query("suspicious transaction reporting obligation", top_k=3)
        assert len(results) > 0
        texts = " ".join(r.chunk.text.lower() for r in results)
        assert "suspicious" in texts or "report" in texts

    def test_bns_cheating(self, rag):
        """BNS Section 318 defines cheating."""
        results = rag.query("cheating deceiving induces deliver property", top_k=3)
        assert len(results) > 0
        assert any("bns_2023" == r.chunk.document for r in results)

    def test_bns_criminal_conspiracy(self, rag):
        """BNS Section 61 on criminal conspiracy."""
        results = rag.query("criminal conspiracy two or more persons illegal act", top_k=3)
        assert len(results) > 0
        assert any("conspiracy" in r.chunk.text.lower() for r in results)

    def test_it_act_identity_theft(self, rag):
        """IT Act Section 66C on identity theft."""
        results = rag.query("identity theft electronic signature punishment", top_k=3)
        assert len(results) > 0
        assert any("it_act_2000" == r.chunk.document for r in results)

    def test_bnss_search_warrant(self, rag):
        """BNSS Section 106 on search warrants."""
        results = rag.query("search warrant issued court investigation", top_k=3)
        assert len(results) > 0
        assert any("bnss_2023" == r.chunk.document for r in results)

    def test_fiu_str_filing(self, rag):
        """FIU-IND guidance on STR filing within 7 days."""
        results = rag.query("STR filing seven days suspicious transaction FIU", top_k=3)
        assert len(results) > 0
        texts = " ".join(r.chunk.text for r in results)
        assert "7 days" in texts or "STR" in texts or "suspicious" in texts.lower()

    def test_fiu_cash_reporting(self, rag):
        """FIU-IND cash transaction reporting threshold."""
        results = rag.query("cash transaction report ten lakhs threshold", top_k=3)
        assert len(results) > 0
        texts = " ".join(r.chunk.text for r in results)
        assert "cash" in texts.lower() or "10,00,000" in texts

    def test_out_of_scope_returns_empty(self, rag):
        """Query about completely unrelated topic returns no results above threshold."""
        results = rag.query("quantum physics black holes spacetime curvature", top_k=5, threshold=0.2)
        assert len(results) == 0, f"Expected empty, got {len(results)} results for out-of-scope query"


# ═══════════════════════════════════════════════════════════════════════
# Copilot Query Engine Tests
# ═══════════════════════════════════════════════════════════════════════

@pytest.fixture
def sample_graph():
    """Build a small directed graph for copilot testing."""
    G = nx.DiGraph()
    G.add_edge("V1", "A1", amount=500000, timestamp="2024-01-01T10:00:00")
    G.add_edge("V1", "A2", amount=300000, timestamp="2024-01-01T11:00:00")
    G.add_edge("A1", "Z", amount=400000, timestamp="2024-01-01T12:00:00")
    G.add_edge("A2", "Z", amount=250000, timestamp="2024-01-01T13:00:00")
    G.add_edge("Z", "C1", amount=600000, timestamp="2024-01-01T14:00:00")
    return G


class TestCopilotIntentMatching:
    def test_senders_to_intent(self):
        assert match_intent("who sent money to A1") == "senders_to_node"

    def test_connected_to_intent(self):
        assert match_intent("accounts connected to Z") == "accounts_connected_to"

    def test_shared_devices_intent(self):
        assert match_intent("shared device accounts") == "shared_devices"

    def test_top_collectors_intent(self):
        assert match_intent("top collector nodes by inflow") == "top_collectors"

    def test_unknown_intent_rejected(self):
        assert match_intent("delete all data from the system") is None

    def test_write_operation_rejected(self):
        """Write/delete/update queries must be rejected."""
        assert match_intent("freeze account A1 immediately") is None

    def test_plan_rejection_for_unknown(self):
        plan = build_query_plan("launch nuclear missiles")
        assert not plan.accepted
        assert plan.rejection_reason is not None


class TestCopilotQueryExecution:
    def test_senders_to_node(self, sample_graph):
        plan = build_query_plan('who sent money to "Z"')
        assert plan.accepted
        result = execute_query(plan, sample_graph)
        assert result.data is not None
        senders = [s["sender"] for s in result.data]
        assert "A1" in senders
        assert "A2" in senders

    def test_connected_to_node(self, sample_graph):
        plan = build_query_plan('accounts connected to "Z"')
        assert plan.accepted
        result = execute_query(plan, sample_graph)
        assert "A1" in result.data
        assert "C1" in result.data

    def test_top_collectors(self, sample_graph):
        plan = build_query_plan("top collector nodes")
        assert plan.accepted
        result = execute_query(plan, sample_graph)
        assert result.data[0]["account"] == "Z"

    def test_missing_node_in_graph(self, sample_graph):
        plan = build_query_plan('senders to "NONEXISTENT"')
        assert plan.accepted
        result = execute_query(plan, sample_graph)
        assert result.error is not None or result.data == []

    def test_time_window_filtering(self, sample_graph):
        plan = build_query_plan(
            'who sent money to "Z" between 2024-01-01T12:00:00 and 2024-01-01T12:30:00'
        )
        assert plan.accepted
        result = execute_query(plan, sample_graph)
        # Only A1 sent at 12:00, A2 sent at 13:00 (outside window)
        senders = [s["sender"] for s in result.data]
        assert "A1" in senders
        assert "A2" not in senders


# ═══════════════════════════════════════════════════════════════════════
# Drafter & Validator Tests
# ═══════════════════════════════════════════════════════════════════════

class TestOutputValidator:
    def test_valid_output_passes(self):
        text = "Account A1 has balance Rs 500000 with risk score 96.1"
        allowed = {"500000", "96.1"}
        result = validate_output(text, allowed)
        assert result is None

    def test_hallucinated_number_rejected(self):
        text = "The suspect transferred Rs 999999 to an offshore account"
        allowed = {"500000"}
        result = validate_output(text, allowed)
        assert result is not None
        assert isinstance(result, NumericViolation)
        assert "999999" in result.offending

    def test_multiple_violations(self):
        text = "Loss of Rs 1000000, recovered Rs 750000, penalty Rs 250000"
        allowed = {"1000000"}
        result = validate_output(text, allowed)
        assert result is not None
        assert len(result.offending) >= 2


class TestTemplateDrafter:
    def test_freeze_notice(self):
        drafter = TemplateDrafter()
        context = {
            "section": "5",
            "act": "PMLA 2002",
            "case_id": "CASE_001",
            "account_id": "A1",
            "bank_name": "State Bank",
            "amount": "500000",
            "risk_score": "96.1",
            "reason": "High pass-through ratio and rapid forwarding",
        }
        allowed = {"5", "500000", "96.1", "001", "2002"}
        text = drafter.draft("freeze_notice", context, allowed)
        assert "A1" in text
        assert "500000" in text
        assert "PMLA" in text

    def test_drafter_rejects_hallucinated_numbers(self):
        """A fake drafter that injects rogue numbers must be caught."""

        class FakeLLMDrafter(Drafter):
            def draft(self, template_name, context, allowed_numbers):
                # Simulate LLM inventing a number not in context
                return f"The account holds Rs 9999999 which is suspicious"

        drafter = FakeLLMDrafter()
        with pytest.raises(NumericViolation):
            text = drafter.draft("any", {}, {"500000"})
            # If the drafter doesn't validate internally, we validate here
            violation = validate_output(text, {"500000"})
            if violation:
                raise violation

    def test_unknown_template_raises(self):
        drafter = TemplateDrafter()
        with pytest.raises(ValueError, match="Unknown template"):
            drafter.draft("nonexistent_template", {}, set())


class TestOllamaDrafter:
    context = dict(case_id="demo", victim_loss=500, recoverable=200, recovery_share="40%",
                   top_collector="Z", flagged_count=2, freeze_count=0, additional_notes="")
    allowed = {"500", "200", "40", "2", "0"}

    def test_remote_blocked(self):
        with pytest.raises(NotConfigured):
            OllamaDrafter(host="https://example.com").draft("case_summary", self.context, self.allowed)

    @pytest.mark.parametrize("reply", ["Loss 500", "Loss 900", ""])
    def test_local_response(self, monkeypatch, reply):
        import json
        import httpx

        def fake_post(url, **kwargs):
            assert url == "http://127.0.0.1:11434/api/generate"
            assert kwargs["json"]["model"] == "qwen3:4b"
            return httpx.Response(200, request=httpx.Request("POST", url),
                                  json={"response": json.dumps({"summary": reply}), "done_reason": "stop"})

        monkeypatch.setattr(httpx, "post", fake_post)
        drafter = OllamaDrafter("http://127.0.0.1:11434", "qwen3:4b")
        if reply == "Loss 500":
            assert drafter.draft("case_summary", self.context, self.allowed) == reply
        else:
            with pytest.raises(NumericViolation if reply else NotConfigured):
                drafter.draft("case_summary", self.context, self.allowed)
