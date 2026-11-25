import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  AgentsTraceResponse,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  EvidenceAuditResponse,
  LegalRagResponse,
  ReplayResponse,
} from "../api/types";
import { AgentPipelinePanel } from "../components/agents/AgentPipelinePanel";
import { CopilotPanel } from "../components/copilot/CopilotPanel";
import { CryptoWatchlistPanel } from "../components/crypto/CryptoWatchlistPanel";
import { EvidenceAuditPanel } from "../components/evidence/EvidenceAuditPanel";
import { LegalRagPanel } from "../components/legal/LegalRagPanel";
import { NetworkTimelinePanel } from "../components/timeline/NetworkTimelinePanel";

const MOCK_AGENTS: AgentsTraceResponse = {
  case_id: "c1",
  case_status: "AWAITING_APPROVAL",
  approval_granted: false,
  approved_by: null,
  approval_timestamp: null,
  approved_accounts: [],
  agents: [
    { order: 1, name: "TriageAgent", role: "Validation", status: "COMPLETED", summary: "Conserved", output_data: {} },
    { order: 2, name: "TracerAgent", role: "Graph", status: "COMPLETED", summary: "Top Z", output_data: {} },
    { order: 3, name: "AnalystAgent", role: "Scoring", status: "COMPLETED", summary: "A1 96.1", output_data: {} },
    { order: 4, name: "EntityResolverAgent", role: "Entities", status: "COMPLETED", summary: "Clusters", output_data: {} },
    { order: 5, name: "RecoveryAgent", role: "Freeze", status: "AWAITING_APPROVAL", summary: "Staged", output_data: {} },
    { order: 6, name: "LegalAgent", role: "Legal", status: "BLOCKED_AT_GATE", summary: "Locked", output_data: {} },
    { order: 7, name: "ReportAgent", role: "Report", status: "BLOCKED_AT_GATE", summary: "Locked", output_data: {} },
  ],
  step_logs: [
    {
      agent: "TriageAgent",
      role: "Validation",
      action: "triage_complete",
      status: "TRIAGED",
      timestamp: "2026-11-25T10:00:00Z",
      details: { conserved: true },
    },
  ],
  legal_notices: [],
  final_report: null,
};

const MOCK_EVIDENCE: EvidenceAuditResponse = {
  case_id: "c1",
  chain_valid: true,
  tampered_index: null,
  total_blocks: 3,
  blocks: [
    {
      index: 0,
      prev_hash: "0".repeat(64),
      data_digest: "a".repeat(64),
      timestamp: "2026-11-25T10:00:00Z",
      block_hash: "b".repeat(64),
      payload: { action: "triage_start", actor: "TriageAgent" },
    },
  ],
  merkle_root: "c".repeat(64),
  merkle_leaf_count: 5,
  merkle_leaves: [{ index: 0, item_id: "conservation_summary", data_hash: "d".repeat(64) }],
  qr_data: '{"case_id":"c1","root_hash":"cccc"}',
  bundle_valid: true,
  tamper_check_summary: "Live bundle intact (5 leaves); tamper self-check caught mutation at leaf #0.",
};

const MOCK_CRYPTO: CryptoWatchlistResponse = {
  case_id: "c1",
  is_synthetic: true,
  matched_count: 1,
  matches: [
    {
      account_id: "OFFRAMP",
      matched: true,
      in_case: true,
      inflow_amount: 1_800_000,
      exchange_name: "CoinDCX / P2P Settlement Escrow",
      wallet_address: "0x71C...38f98A4",
      asset: "USDT (TRC-20)",
      risk_level: "CRITICAL",
      notes: "Synthetic exit node",
      str_snippet: "Terminal fund dissipation detected: Outbound transfer of INR 1,800,000...",
    },
  ],
};

describe("Screens 6–11 Components", () => {
  it("renders Screen 6 — 7 agents in order and Human Approval Gate card", () => {
    render(
      <AgentPipelinePanel
        agentsTrace={MOCK_AGENTS}
        role="supervisor"
        onGoToFreezeGate={vi.fn()}
      />
    );
    expect(screen.getByTestId("agent-pipeline-grid").children.length).toBe(8); // 7 agents + gate card
    expect(screen.getByTestId("human-approval-gate-card")).toHaveTextContent(
      "Human Approval Gate"
    );
    expect(screen.getByTestId("agent-card-LegalAgent")).toHaveTextContent(
      "BLOCKED_AT_GATE"
    );
  });

  it("renders Screen 7 — hash chain, truncated Merkle root with copy, tamper simulation, and restore", async () => {
    const user = userEvent.setup();
    render(<EvidenceAuditPanel evidence={MOCK_EVIDENCE} />);
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent(
      "INTACT (1 blocks)"
    );
    expect(screen.getByTestId("evidence-bundle-status")).toHaveTextContent(
      "VALID (5 leaves)"
    );
    const rootEl = screen.getByTestId("merkle-root-hash");
    expect(rootEl).toHaveTextContent("cccccccc...cccccc");
    expect(rootEl).toHaveAttribute("title", "c".repeat(64));
    expect(screen.getByRole("button", { name: /Verify chain/i })).toBeInTheDocument();

    // Simulate client-side tampering without mutating original evidence prop
    await user.click(screen.getByTestId("simulate-tampering-btn"));
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent(
      "TAMPERED at #0"
    );
    expect(screen.getByTestId("tampered-block-row")).toHaveTextContent("BROKEN");
    expect(MOCK_EVIDENCE.chain_valid).toBe(true);

    // Restore cleans simulated tamper state
    await user.click(screen.getByTestId("restore-chain-btn"));
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent(
      "INTACT (1 blocks)"
    );
  });

  it("renders Screen 8 — crypto watchlist matches in INR and STR preview", () => {
    render(<CryptoWatchlistPanel crypto={MOCK_CRYPTO} role="supervisor" />);
    expect(screen.getByTestId("crypto-match-OFFRAMP")).toHaveTextContent(
      "₹18,00,000"
    );
    expect(
      screen.getByText(/Terminal fund dissipation detected/i)
    ).toBeInTheDocument();
  });

  it("renders Screen 9 — Copilot accepted query results and write rejection message", async () => {
    const user = userEvent.setup();
    const rejected: CopilotQueryResponse = {
      case_id: "c1",
      query: "freeze account Z immediately",
      accepted: false,
      intent: "unknown",
      description: "Query not recognised.",
      parameters: {},
      rejection_reason:
        "Unrecognised or write request rejected: Intent not in allow-list.",
      data: null,
      highlight_nodes: [],
      error: "Intent not in allow-list.",
    };
    const onRunQuery = vi.fn().mockResolvedValue(rejected);

    render(
      <CopilotPanel
        result={rejected}
        loading={false}
        role="supervisor"
        onRunQuery={onRunQuery}
        onHighlightInGraph={vi.fn()}
      />
    );

    expect(screen.getByTestId("copilot-rejection-banner")).toHaveTextContent(
      /Unrecognised or write request rejected/i
    );
    await user.click(screen.getByRole("button", { name: /Run Query/i }));
    expect(onRunQuery).toHaveBeenCalled();
  });

  it("renders Screen 10 — Legal RAG retrieved statute cards", () => {
    const rag: LegalRagResponse = {
      case_id: "c1",
      account_id: "A1",
      query_used: "money laundering layering",
      total_chunks_indexed: 47,
      citations: [
        {
          rank: 1,
          document: "pmla_2002",
          section: "Section 4. Punishment for money-laundering.",
          chunk_id: "pmla_2002::s4",
          score: 0.3344,
          text: "Punishable with rigorous imprisonment...",
        },
      ],
    };

    render(
      <LegalRagPanel
        legalRag={rag}
        alerts={[]}
        loading={false}
        role="supervisor"
        onFetchForAccount={vi.fn()}
        onSearchQuery={vi.fn()}
      />
    );
    expect(screen.getByTestId("legal-rag-citations")).toHaveTextContent(
      "pmla_2002.txt"
    );
    expect(screen.getByTestId("legal-rag-citations")).toHaveTextContent(
      "0.3344"
    );
  });

  it("renders Screen 11 — Network Timeline slider and active accounts", () => {
    const replay: ReplayResponse = {
      case_id: "c1",
      total_steps: 2,
      steps: [
        {
          step: 1,
          txn_id: "T01",
          from_account: "V1",
          to_account: "A1",
          amount: 800_000,
          timestamp: "2024-01-15T10:05:00",
          channel: "UPI",
          cumulative_balances: { V1: -800_000, A1: 800_000 },
          active_accounts: ["A1", "V1"],
        },
        {
          step: 2,
          txn_id: "T06",
          from_account: "A1",
          to_account: "CO_X",
          amount: 1_000_000,
          timestamp: "2024-01-15T10:40:00",
          channel: "NEFT",
          cumulative_balances: { V1: -800_000, A1: -200_000, CO_X: 1_000_000 },
          active_accounts: ["A1", "CO_X", "V1"],
        },
      ],
    };
    render(
      <NetworkTimelinePanel
        replay={replay}
        accountTypes={{ V1: "victim", A1: "mule", CO_X: "company" }}
        role="supervisor"
      />
    );
    expect(screen.getByTestId("timeline-active-accounts")).toHaveTextContent(
      "3"
    );
    expect(screen.getByTestId("timeline-counter")).toHaveTextContent(
      "2 / 2 txns"
    );
  });
});
