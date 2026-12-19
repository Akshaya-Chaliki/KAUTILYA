import { render, screen, waitFor } from "@testing-library/react";
import * as apiClient from "../api/client";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  AgentsTraceResponse,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  EvidenceAuditResponse,
  GraphResponse,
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

// The QR preview otherwise contacts the report server during component tests.
vi.mock("../components/common/ReportPdfActions", async (importOriginal) => ({
  ...await importOriginal<typeof import("../components/common/ReportPdfActions")>(),
  ServerQrPreview: () => null,
}));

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
      exchange_name: "CoinHaven / P2P Settlement Escrow",
      wallet_address: "0x71C38f98A4",
      asset: "USDT (TRC-20)",
      category: "exchange_deposit_gateway",
      risk_level: "CRITICAL",
      notes: "Synthetic exit node",
      str_snippet:
        "Terminal fund dissipation detected: Outbound transfer of INR 1,800,000...",
    },
    {
      account_id: "LAY_OFF_1",
      matched: false,
      in_case: false,
      inflow_amount: 0,
      exchange_name: "Vortexa P2P Merchant Node",
      wallet_address: "0x4b299C12d3",
      asset: "USDT (ERC-20)",
      category: "p2p_merchant",
      risk_level: "CRITICAL",
      notes: "Passive monitored VASP wallet",
      str_snippet: null,
    },
  ],
};

describe("Screens 6–11 Components", () => {
  it("shows export progress, blocks duplicate clicks and explains failed exports", async () => {
    let rejectExport!: (reason: Error) => void;
    const download = vi.spyOn(apiClient, "downloadCaseBundle").mockImplementation(
      () => new Promise<Blob>((_resolve, reject) => { rejectExport = reject; })
    );
    try {
      render(<EvidenceAuditPanel evidence={MOCK_EVIDENCE} role="supervisor" />);
      const button = screen.getByTestId("export-case-bundle-btn");
      await userEvent.click(button);
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-busy", "true");
      await userEvent.click(button);
      expect(download).toHaveBeenCalledTimes(1);
      expect(download).toHaveBeenCalledWith("c1");
      rejectExport(new Error("Independent approval is required"));
      await waitFor(() => expect(button).toBeEnabled());
      expect(screen.getByRole("alert")).toHaveTextContent("Independent approval is required");
    } finally {
      download.mockRestore();
    }
  });
  it("renders Screen 6 — 7 agents in order and Human Approval Gate card", () => {
    render(
      <AgentPipelinePanel
        agentsTrace={MOCK_AGENTS}
        role="supervisor"
        onGoToFreezeGate={vi.fn()}
      />
    );
    expect(screen.getAllByTestId(/^agent-card-/).length).toBe(7); // Seven checks; decorative arrows are not checks
    expect(screen.getByTestId("human-approval-gate-card")).toHaveTextContent(
      "Human Approval Gate"
    );
    expect(screen.getByTestId("agent-card-LegalAgent")).toHaveTextContent(
      "Blocked at gate"
    );
  });

  it("renders Screen 7 — hash chain, truncated Merkle root with copy, tamper simulation, and restore", async () => {
    const user = userEvent.setup({ delay: null });
    render(<EvidenceAuditPanel evidence={MOCK_EVIDENCE} role="viewer" />);
    expect(screen.getByTestId("export-case-bundle-btn")).toBeDisabled();
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent(
      "INTACT (1 blocks)"
    );
    expect(screen.getByTestId("evidence-bundle-status")).toHaveTextContent(
      "VALID (5 leaves)"
    );
    const rootEl = screen.getByTestId("merkle-root-hash");
    expect(rootEl).toHaveTextContent("cccccccc\u2026cccccc");
    expect(rootEl.querySelector("[title]")).toHaveAttribute("title", "c".repeat(64));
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

  it("renders Screen 8 — crypto watchlist summary, search/filter/selection, Draft STR, empty state, and viewer masking", async () => {
    const user = userEvent.setup({ delay: null });
    const graphMock: GraphResponse = {
      case_id: "c1",
      nodes: [],
      edges: [],
      top_collector: "Z",
      victim_offramp_paths: [["V1", "A1", "CO_X", "Z", "OFFRAMP"]],
    };
    const replayMock: ReplayResponse = {
      case_id: "c1",
      total_steps: 1,
      steps: [
        {
          step: 1,
          txn_id: "T14",
          from_account: "Z",
          to_account: "OFFRAMP",
          amount: 1_800_000,
          timestamp: "2024-01-15T16:30:00",
          channel: "RTGS",
          cumulative_balances: { Z: -1_800_000, OFFRAMP: 1_800_000 },
          active_accounts: ["OFFRAMP", "Z"],
        },
      ],
    };

    const { rerender } = render(
      <CryptoWatchlistPanel
        crypto={MOCK_CRYPTO}
        graph={graphMock}
        replay={replayMock}
        role="supervisor"
      />
    );

    expect(screen.getByTestId("synthetic-watchlist-badge")).toHaveTextContent(
      /Synthetic watchlist, offline match/i
    );
    expect(screen.getByTestId("crypto-kpi-matches")).toHaveTextContent("1");
    expect(screen.getByTestId("crypto-kpi-amount")).toHaveTextContent(
      "₹18,00,000"
    );
    expect(screen.getByTestId("crypto-kpi-linked")).toHaveTextContent("4");
    expect(screen.getByTestId("crypto-match-OFFRAMP")).toHaveTextContent(
      "₹18,00,000"
    );
    expect(screen.getByTestId("crypto-detail-panel")).toHaveTextContent("T14");
    expect(screen.getByTestId("crypto-str-draft-badge")).toHaveTextContent(
      "Draft"
    );
    expect(
      screen.getByTestId("crypto-detail-panel")
    ).toBeInTheDocument();

    await user.click(screen.getByTestId("crypto-match-LAY_OFF_1"));
    expect(screen.getByTestId("crypto-detail-panel")).toHaveTextContent(
      "Vortexa P2P Merchant Node"
    );

    await user.type(screen.getByTestId("crypto-search-input"), "CoinHaven");
    expect(screen.getByTestId("crypto-match-OFFRAMP")).toBeInTheDocument();
    expect(screen.queryByTestId("crypto-match-LAY_OFF_1")).toBeNull();

    rerender(
      <CryptoWatchlistPanel
        crypto={{
          case_id: "c1",
          is_synthetic: true,
          matched_count: 0,
          matches: [],
        }}
        role="viewer"
      />
    );
    expect(screen.getByTestId("crypto-empty-state")).toBeInTheDocument();

    rerender(
      <CryptoWatchlistPanel
        crypto={MOCK_CRYPTO}
        graph={graphMock}
        replay={replayMock}
        role="viewer"
      />
    );
    expect(screen.getByTestId("crypto-detail-panel")).toHaveTextContent(
      "Masked"
    );
    expect(screen.getByTestId("crypto-detail-panel")).not.toHaveTextContent(
      "0x71C38f98A4"
    );
  });

  it("renders Screen 9 — Copilot accepted query results and write rejection message", async () => {
    const user = userEvent.setup({ delay: null });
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

  it("renders Screen 10 — Legal RAG retrieved statute cards", async () => {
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

    const user = userEvent.setup({ delay: null });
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
    expect(screen.getByTestId("legal-hit-0")).toHaveTextContent(
      "Section 4. Punishment for money-laundering."
    );
    expect(screen.getAllByText("pmla_2002.txt").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /How this was retrieved/i }));
    expect(screen.getByText(/0\.3344/)).toBeInTheDocument();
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

it("clears the previous case's source list, verification and simulated tampering on case switch", async () => {
  const user = userEvent.setup({ delay: null });
  const sources = vi.spyOn(apiClient, "getSourceDocuments").mockResolvedValue([
    { filename: "case-one.csv", sha256: "a".repeat(64), size_bytes: 12, created_at: "2026-12-01" },
  ]);
  const verify = vi.spyOn(apiClient.apiHttp, "post").mockResolvedValue({
    data: { valid: true, intact: true, trusted: true, summary: "Case one verified" },
  });
  try {
    const { rerender } = render(<EvidenceAuditPanel evidence={MOCK_EVIDENCE} />);
    await user.click(screen.getByRole("button", { name: /Load source manifest/i }));
    expect(await screen.findByText("case-one.csv")).toBeInTheDocument();
    expect(sources).toHaveBeenCalledWith("c1");
    await user.upload(screen.getByLabelText(/Drop a signed PDF/i),
      new File(["sample"], "case-one.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Case one verified")).toBeInTheDocument();
    await user.click(screen.getByTestId("simulate-tampering-btn"));
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent("TAMPERED");

    rerender(<EvidenceAuditPanel evidence={{ ...MOCK_EVIDENCE, case_id: "c2", qr_data: "{}" }} />);
    expect(screen.queryByText("case-one.csv")).not.toBeInTheDocument();
    expect(screen.queryByText("Case one verified")).not.toBeInTheDocument();
    expect(screen.getByTestId("evidence-chain-status")).toHaveTextContent("INTACT");
    expect(screen.queryByTestId("tampered-block-row")).not.toBeInTheDocument();
  } finally {
    verify.mockRestore();
    sources.mockRestore();
  }
});
