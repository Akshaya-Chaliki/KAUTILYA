import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  AttributionReportResponse,
  AttributionResponse,
  ReplayResponse,
} from "../api/types";
import { VictimRefundsPanel } from "../components/recovery/VictimRefundsPanel";

const MOCK_TRACED: AttributionResponse = {
  case_id: "case-demo-1",
  method: "traced",
  total_victim_loss: 1400000,
  total_held: 524397,
  unattributed_amount: 0,
  masked: false,
  evidence_hash: "a".repeat(64),
  label: "Proposed share, for investigating officer review",
  warnings: [],
  victims: [
    {
      victim_id: "V1",
      loss: 800000,
      proposed_share: 324397,
      share_pct: 61.86,
      label: "Proposed share, for investigating officer review",
      holding_accounts: [
        { account_id: "CO_X", amount: 103226 },
        { account_id: "Z", amount: 221171 },
      ],
      paths: [["V1", "A1", "CO_X", "Z"]],
    },
    {
      victim_id: "V3",
      loss: 600000,
      proposed_share: 200000,
      share_pct: 38.14,
      label: "Proposed share, for investigating officer review",
      holding_accounts: [{ account_id: "CO_X", amount: 200000 }],
      paths: [["V3", "A2", "CO_X"]],
    },
  ],
};

const MOCK_LOSS: AttributionResponse = {
  ...MOCK_TRACED,
  method: "loss_pro_rata",
  victims: [
    { ...MOCK_TRACED.victims[0], proposed_share: 300000 },
    { ...MOCK_TRACED.victims[1], proposed_share: 224397 },
  ],
};

const MOCK_REPLAY: ReplayResponse = {
  case_id: "case-demo-1",
  total_steps: 2,
  steps: [
    {
      step: 1,
      txn_id: "T01",
      from_account: "V1",
      to_account: "A1",
      amount: 800000,
      timestamp: "2024-01-15T10:05:00",
      channel: "UPI",
      cumulative_balances: { V1: -800000, A1: 800000 },
      active_accounts: ["A1", "V1"],
    },
    {
      step: 2,
      txn_id: "T03",
      from_account: "V3",
      to_account: "A2",
      amount: 600000,
      timestamp: "2024-01-15T10:05:00",
      channel: "UPI",
      cumulative_balances: { V3: -600000, A2: 600000 },
      active_accounts: ["A2", "V3"],
    },
  ],
};

describe("Screen A — VictimRefundsPanel Redesign", () => {
  it("renders summary strip, 3-column selection, method diff, hop amounts, and officer report", async () => {
    const user = userEvent.setup();
    const onMethodChange = vi.fn();
    const reportResp: AttributionReportResponse = {
      case_id: "case-demo-1",
      method: "traced",
      victim_id: "V1",
      generated_at: "2026-11-26T06:40:00Z",
      actor: "Inspector Rao",
      evidence_hash: "b".repeat(64),
      attribution: MOCK_TRACED,
    };
    const onGenerateReport = vi.fn().mockResolvedValue(reportResp);

    render(
      <VictimRefundsPanel
        attribution={MOCK_TRACED}
        comparisonAttribution={MOCK_LOSS}
        replay={MOCK_REPLAY}
        method="traced"
        role="supervisor"
        onMethodChange={onMethodChange}
        onGenerateReport={onGenerateReport}
        actorName="Inspector Rao"
      />
    );

    expect(screen.getByTestId("attribution-total-held")).toHaveTextContent(
      "₹5,24,397"
    );
    expect(screen.getByTestId("attribution-held-share")).toHaveTextContent(
      "37.5%"
    );
    expect(screen.getByTestId("attribution-victim-count")).toHaveTextContent(
      "2"
    );
    expect(screen.getByTestId("victim-share-V1")).toHaveTextContent("₹3,24,397");
    expect(screen.getByTestId("victim-row-V1")).toHaveTextContent(/share of held pool/i);
    expect(screen.getByTestId("victim-row-V1")).toHaveTextContent(/share of victim's loss/i);
    expect(screen.getByTestId("victim-diff-V1")).toHaveTextContent("+₹24,397");
    expect(screen.getByTestId("victim-trail-panel")).toHaveTextContent(
      "₹8,00,000"
    );
    expect(screen.getByTestId("attribution-totals-row")).toHaveTextContent(
      "₹5,24,397"
    );

    await user.click(screen.getByTestId("victim-row-V3"));
    expect(screen.getByTestId("victim-trail-panel")).toHaveTextContent(
      "₹6,00,000"
    );
    expect(screen.getByTestId("victim-report-summary-panel")).toHaveTextContent(
      "₹2,00,000"
    );

    await user.click(screen.getByTestId("method-btn-loss"));
    expect(onMethodChange).toHaveBeenCalledWith("loss_pro_rata");

    await user.click(screen.getByTestId("victim-report-btn-V3"));
    expect(onGenerateReport).toHaveBeenCalledWith("V3", "Inspector Rao");
    expect(screen.getByTestId("victim-officer-report-modal")).toHaveTextContent(
      "case-demo-1"
    );
  });

  it("handles zero held balance, single victim, unattributed warnings, and viewer masking", () => {
    const zeroHeldSingle: AttributionResponse = {
      case_id: "c-zero",
      method: "traced",
      total_victim_loss: 500000,
      total_held: 0,
      unattributed_amount: 0,
      masked: true,
      evidence_hash: "e".repeat(64),
      label: "Proposed share, for investigating officer review",
      warnings: ["Account M1 shortfall treated as unattributed."],
      victims: [
        {
          victim_id: "V1",
          loss: 500000,
          proposed_share: 0,
          share_pct: 0,
          label: "Proposed share, for investigating officer review",
          holding_accounts: [],
          paths: [],
        },
      ],
    };

    render(
      <VictimRefundsPanel
        attribution={zeroHeldSingle}
        method="traced"
        role="viewer"
        onMethodChange={vi.fn()}
        onGenerateReport={vi.fn().mockResolvedValue(null)}
      />
    );

    expect(screen.getByTestId("attribution-zero-held")).toBeInTheDocument();
    expect(screen.getByTestId("attribution-warnings")).toHaveTextContent(
      /unattributed/i
    );
    expect(screen.getByTestId("victim-refunds-table")).toHaveTextContent(
      "Victim #1"
    );
    expect(screen.getByTestId("victim-refunds-table")).toHaveTextContent("**");
    expect(
      screen.getByTestId("officer-summary-evidence-hash")
    ).toHaveTextContent(/Copy restricted for Viewer/i);
  });

  it("handles API error state with retry action", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <VictimRefundsPanel
        attribution={null}
        method="traced"
        role="supervisor"
        error="500: Attribution service unavailable"
        onRetry={onRetry}
        onMethodChange={vi.fn()}
        onGenerateReport={vi.fn().mockResolvedValue(null)}
      />
    );

    expect(screen.getByTestId("attribution-error-banner")).toHaveTextContent(
      /Attribution service unavailable/i
    );
    await user.click(screen.getByRole("button", { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalled();
  });
});
