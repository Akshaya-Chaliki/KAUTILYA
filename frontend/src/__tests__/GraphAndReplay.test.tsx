import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AccountDetailResponse, ReplayResponse } from "../api/types";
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
