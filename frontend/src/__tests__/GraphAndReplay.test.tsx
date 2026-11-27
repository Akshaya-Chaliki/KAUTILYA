import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AccountDetailResponse, GraphNodeData, ReplayResponse } from "../api/types";
import {
  buildNodeCardDataUri,
  computeLayeredPositions,
  getStageSummary,
} from "../components/graph/graphCardBuilder";
import { NodeInspector } from "../components/graph/NodeInspector";
import { FundTrailReplay } from "../components/replay/FundTrailReplay";

const MOCK_DETAIL: AccountDetailResponse = {
  case_id: "case-123",
  account_id: "A1",
  role: "mule",
  balance: 50_000,
  inflow: 1_550_000,
  outflow: 1_500_000,
  ptr: 0.968,
  retention: 0.032,
  dwell_minutes: 35,
  speed: 0.747,
  unrelated_senders: 2,
  fan_in: 0.4,
  risk_score: 96.1,
  risk_level: "HIGH",
  rules: [
    {
      name: "high_pass_through",
      reason: "A1 pass-through ratio 96.77% exceeds 85%",
    },
  ],
  shap_reasons: [
    {
      feature: "retention",
      value: 0.032,
      shap_value: 2.8694,
      contribution_pct: 41.04,
    },
  ],
  legal_citations: [
    {
      rank: 1,
      document: "pmla_2002",
      section: "Section 4. Punishment for money-laundering.",
      chunk_id: "pmla_2002::Section 4::18",
      score: 0.3344,
      text: "Whoever commits the offence of money-laundering shall be punishable...",
    },
  ],
  crypto_match: null,
};

const MOCK_REPLAY: ReplayResponse = {
  case_id: "case-123",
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
      txn_id: "T02",
      from_account: "V2",
      to_account: "A1",
      amount: 750_000,
      timestamp: "2024-01-15T10:05:00",
      channel: "UPI",
      cumulative_balances: { V1: -800_000, V2: -750_000, A1: 1_550_000 },
      active_accounts: ["A1", "V1", "V2"],
    },
  ],
};

describe("Screen 3 — NodeInspector", () => {
  it("renders balances, PTR, dwell, SHAP reasons, and LegalRAG citations", () => {
    render(
      <NodeInspector
        detail={MOCK_DETAIL}
        loading={false}
        role="supervisor"
        isTopCollector={false}
        onClose={vi.fn()}
      />
    );

    const panel = screen.getByTestId("node-inspector-panel");
    expect(panel).toHaveTextContent("₹50,000");
    expect(panel).toHaveTextContent("0.968");
    expect(panel).toHaveTextContent("35 min");
    expect(panel).toHaveTextContent("41.0%");
    expect(panel).toHaveTextContent("pmla_2002");
  });
});

describe("Screen 4 — FundTrailReplay", () => {
  it("renders active step, cumulative balances, and responds to step/speed controls", async () => {
    const user = userEvent.setup();
    render(
      <FundTrailReplay
        replay={MOCK_REPLAY}
        accountTypes={{ V1: "victim", V2: "victim", A1: "mule" }}
        role="supervisor"
      />
    );

    expect(screen.getByTestId("replay-step-counter")).toHaveTextContent(
      "Step 2 / 2"
    );
    expect(screen.getByTestId("replay-active-txn")).toHaveTextContent(
      "₹7,50,000"
    );

    await user.click(screen.getByRole("button", { name: /Previous step/i }));
    expect(screen.getByTestId("replay-step-counter")).toHaveTextContent(
      "Step 1 / 2"
    );
    expect(screen.getByTestId("replay-active-txn")).toHaveTextContent(
      "₹8,00,000"
    );

    const speed2x = screen.getByRole("button", { name: "2x" });
    await user.click(speed2x);
    expect(speed2x).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Screen 3 — Forensic Graph Card & Layered Positions", () => {
  it("builds SVG card URI with Indian rupee formatting and viewer masking", () => {
    const collectorNode: GraphNodeData = {
      id: "COLLECTOR_998877",
      type: "control",
      risk_score: 48.41,
      inflow: 2_250_000,
      outflow: 1_800_000,
      balance: 450_000,
      ptr: 0.8,
      is_top_collector: true,
    };

    const supervisorUri = buildNodeCardDataUri(
      collectorNode,
      "supervisor",
      true,
      false
    );
    const decodedSup = decodeURIComponent(supervisorUri);
    expect(decodedSup).toContain("SUSPECTED COLLECTOR");
    expect(decodedSup).toContain("COLLECTOR_998877");
    expect(decodedSup).toContain("₹4,50,000");

    const viewerUri = buildNodeCardDataUri(
      collectorNode,
      "viewer",
      true,
      false
    );
    const decodedViewer = decodeURIComponent(viewerUri);
    expect(decodedViewer).not.toContain("COLLECTOR_998877");
    expect(decodedViewer).toContain("************8877");
  });

  it("places victims -> mules -> companies -> collector -> offramp left to right", () => {
    const nodes: { data: GraphNodeData }[] = [
      { data: { id: "V1", type: "victim", risk_score: 0, inflow: 0, outflow: 800_000 } },
      { data: { id: "A1", type: "mule", risk_score: 96.1, inflow: 1_550_000, outflow: 1_500_000 } },
      { data: { id: "CO_X", type: "company", risk_score: 80.7, inflow: 1_500_000, outflow: 1_200_000 } },
      { data: { id: "Z", type: "control", risk_score: 48.4, inflow: 2_250_000, outflow: 1_800_000, is_top_collector: true } },
      { data: { id: "OFFRAMP", type: "offramp", risk_score: 0, inflow: 1_800_000, outflow: 0 } },
    ];
    const pos = computeLayeredPositions(
      nodes,
      [
        { data: { id: "T1", source: "V1", target: "A1", amount: 800_000, timestamp: "2024-01-15T10:05:00" } },
        { data: { id: "T2", source: "A1", target: "CO_X", amount: 800_000, timestamp: "2024-01-15T10:40:00" } },
        { data: { id: "T3", source: "CO_X", target: "Z", amount: 800_000, timestamp: "2024-01-15T14:00:00" } },
        { data: { id: "T4", source: "Z", target: "OFFRAMP", amount: 800_000, timestamp: "2024-01-15T16:30:00" } },
      ],
      "Z"
    );
    expect(pos.V1.x).toBeLessThan(pos.A1.x);
    expect(pos.A1.x).toBeLessThan(pos.CO_X.x);
    expect(pos.CO_X.x).toBeLessThan(pos.Z.x);
    expect(pos.Z.x).toBeLessThan(pos.OFFRAMP.x);
    expect(pos.V1.y).toBe(pos.A1.y);
    expect(pos.Z.y).toBe(pos.OFFRAMP.y);

    const stages = getStageSummary(nodes, "Z");
    expect(stages.map((s) => s.label)).toEqual([
      "Stage 1 · Victims",
      "Stage 2 · Layer-1 Mules",
      "Stage 3 · Shell Entities",
      "Stage 4 · Suspected Collector",
      "Stage 5 · Off-Ramp",
    ]);
  });
});
