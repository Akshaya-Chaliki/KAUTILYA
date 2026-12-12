import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CasePresetSummary,
  FreezeListResponse,
  GraphResponse,
  ReplayResponse,
} from "../api/types";
import { GeoFlowMap } from "../components/geomap/GeoFlowMap";

const MOCK_GRAPH: GraphResponse = {
  case_id: "case-geo-1",
  top_collector: "Z",
  victim_offramp_paths: [["V1", "A1", "Z", "OFFRAMP"]],
  nodes: [
    { data: { id: "V1", type: "victim", balance: 0, inflow: 0, outflow: 800_000, risk_score: 5 } },
    { data: { id: "A1", type: "mule", balance: 50_000, inflow: 800_000, outflow: 750_000, risk_score: 96.1 } },
    { data: { id: "Z", type: "control", balance: 500_000, inflow: 750_000, outflow: 250_000, risk_score: 91.2 } },
    { data: { id: "OFFRAMP", type: "offramp", balance: 1_000_000, inflow: 250_000, outflow: 0, risk_score: 95 } },
  ],
  edges: [
    {
      data: {
        id: "T01",
        source: "V1",
        target: "A1",
        amount: 800_000,
        timestamp: "2026-01-15T10:00:00Z",
        channel: "UPI",
      },
    },
    {
      data: {
        id: "T02",
        source: "A1",
        target: "Z",
        amount: 750_000,
        timestamp: "2026-01-15T10:35:00Z",
        channel: "IMPS",
      },
    },
    {
      data: {
        id: "T03",
        source: "Z",
        target: "OFFRAMP",
        amount: 250_000,
        timestamp: "2026-01-15T11:00:00Z",
        channel: "CRYPTO",
      },
    },
  ],
};

const MOCK_FREEZE: FreezeListResponse = {
  case_id: "case-geo-1",
  total_recoverable: 550_000,
  recovery_share: 0.68,
  freeze_list: [
    { account_id: "Z", balance: 500_000, risk: 91.2, priority: 456_000 },
    { account_id: "A1", balance: 50_000, risk: 96.1, priority: 48_050 },
  ],
  approved_accounts: [],
};

const MOCK_REPLAY: ReplayResponse = {
  case_id: "case-geo-1",
  total_steps: 3,
  steps: [
    {
      step: 1,
      txn_id: "T01",
      from_account: "V1",
      to_account: "A1",
      amount: 800_000,
      timestamp: "2026-01-15T10:00:00Z",
      channel: "UPI",
      cumulative_balances: { V1: -800_000, A1: 800_000 },
      active_accounts: ["V1", "A1"],
    },
    {
      step: 2,
      txn_id: "T02",
      from_account: "A1",
      to_account: "Z",
      amount: 750_000,
      timestamp: "2026-01-15T10:35:00Z",
      channel: "IMPS",
      cumulative_balances: { A1: 50_000, Z: 750_000 },
      active_accounts: ["A1", "Z"],
    },
    {
      step: 3,
      txn_id: "T03",
      from_account: "Z",
      to_account: "OFFRAMP",
      amount: 250_000,
      timestamp: "2026-01-15T11:00:00Z",
      channel: "CRYPTO",
      cumulative_balances: { Z: 500_000, OFFRAMP: 250_000 },
      active_accounts: ["Z", "OFFRAMP"],
    },
  ],
};

const MOCK_PRESETS: CasePresetSummary[] = [
  {
    preset_id: "demo_case",
    title: "Canonical Multi-Mule Layering Ring",
    description: "5 victims across 5 states.",
    typology: "layering",
    source_kind: "synthetic",
    num_accounts: 13,
    num_transactions: 14,
    total_volume: 3_100_000,
    recoverable_amount: 1_300_000,
    share_pct: 41.9,
    top_collector: "Z",
    has_complaint: true,
    has_pdf: true,
  },
];

describe("Screen 2B — GeoFlowMap (India Inter-State + Global Exit Corridors)", () => {
  it("renders India vector map, switches to Global TopoJSON map, and triggers callbacks", async () => {
    const user = userEvent.setup({ delay: null });
    const onInspectAccount = vi.fn();
    const onGoToFreeze = vi.fn();
    const onLoadPreset = vi.fn();

    render(
      <GeoFlowMap
        graph={MOCK_GRAPH}
        role="supervisor"
        freezeList={MOCK_FREEZE}
        replay={MOCK_REPLAY}
        presets={MOCK_PRESETS}
        onInspectAccount={onInspectAccount}
        onGoToFreeze={onGoToFreeze}
        onLoadPreset={onLoadPreset}
      />
    );

    expect(screen.getByTestId("geo-flow-page")).toBeInTheDocument();
    expect(screen.getByText(/Location unknown: this ledger/)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Show illustrative geography" }));
    expect(screen.getByTestId("india-geo-svg")).toBeInTheDocument();
    expect(screen.getByTestId("geo-jurisdiction-card")).toHaveTextContent(
      "Maharashtra"
    );
    expect(screen.getByTestId("registered-cases-panel")).toHaveTextContent(
      "Canonical Multi-Mule Layering Ring"
    );

    // Clicking Open on registered case fires onLoadPreset
    await user.click(screen.getByRole("button", { name: /^Open$/i }));
    expect(onLoadPreset).toHaveBeenCalledWith("demo_case");

    // Clicking an account in the jurisdiction card inspects it on graph
    await user.click(screen.getByText(/Bluepeak Enterprises/i));
    expect(onInspectAccount).toHaveBeenCalledWith("Z");

    // Clicking Freeze navigates to Freeze panel
    await user.click(screen.getByRole("button", { name: /^Freeze$/i }));
    expect(onGoToFreeze).toHaveBeenCalled();

    // Switching to Global Exit Corridors renders Natural Earth world SVG
    await user.click(screen.getByTestId("geo-scope-global"));
    expect(screen.getByTestId("global-geo-svg")).toBeInTheDocument();
  });

  it("masks exact city PII at state level for viewer role", () => {
    render(
      <GeoFlowMap
        graph={MOCK_GRAPH}
        role="viewer"
        freezeList={MOCK_FREEZE}
        onInspectAccount={vi.fn()}
      />
    );

    expect(screen.getByText(/City PII Masked · State Level/i)).toBeInTheDocument();
    expect(screen.getByTestId("geo-jurisdiction-card")).not.toHaveTextContent(
      "Bluepeak Enterprises"
    );
  });
});
