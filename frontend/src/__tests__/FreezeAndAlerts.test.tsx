import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  AlertItem,
  FreezeListResponse,
  WhatIfResponse,
} from "../api/types";
import { AlertQueue } from "../components/alerts/AlertQueue";
import { FreezeListPanel } from "../components/freeze/FreezeListPanel";

const MOCK_ALERTS: AlertItem[] = [
  {
    account_id: "A1",
    risk_score: 96.1,
    rules: [
      {
        name: "high_pass_through",
        reason: "A1 pass-through ratio 96.77% exceeds 85%",
      },
    ],
    role: "mule",
    inflow: 1_550_000,
    outflow: 1_500_000,
    ptr: 0.968,
    dwell_minutes: 35,
    risk_level: "HIGH",
    alert_text:
      "HIGH RISK — Account A1 (mule) scored 96.10/100: A1 pass-through ratio 96.77% exceeds 85%.",
    shap_reasons: [
      {
        feature: "retention",
        value: 0.032,
        shap_value: 2.8694,
        contribution_pct: 41.04,
      },
      {
        feature: "ptr",
        value: 0.968,
        shap_value: 0.9436,
        contribution_pct: 13.49,
      },
    ],
  },
];

const MOCK_FREEZE: FreezeListResponse = {
  case_id: "case-123",
  total_recoverable: 1_300_000,
  recovery_share: 0.4194,
  freeze_list: [
    { account_id: "ACCOUNT_99001122", balance: 450_000, risk: 94.0, priority: 423_000 },
    { account_id: "CO_Y", balance: 400_000, risk: 82.0, priority: 328_000 },
  ],
  approved_accounts: [],
};

const MOCK_WHATIF: WhatIfResponse = {
  case_id: "case-123",
  delay_hours: 6,
  delay_minutes: 360,
  freeze_accounts: ["ACCOUNT_99001122", "CO_Y"],
  immediate_recoverable: 3_100_000,
  delayed_recoverable: 1_300_000,
  leakage: 1_800_000,
  leakage_pct: 58.1,
};

const MOCK_CURVE: WhatIfResponse[] = [
  { ...MOCK_WHATIF, delay_hours: 0, delayed_recoverable: 3_100_000, leakage: 0, leakage_pct: 0 },
  { ...MOCK_WHATIF, delay_hours: 2, delayed_recoverable: 3_100_000, leakage: 0, leakage_pct: 0 },
  { ...MOCK_WHATIF, delay_hours: 4, delayed_recoverable: 2_200_000, leakage: 900_000, leakage_pct: 29.0 },
  MOCK_WHATIF,
  { ...MOCK_WHATIF, delay_hours: 8, delayed_recoverable: 1_300_000, leakage: 1_800_000, leakage_pct: 58.1 },
];

describe("Screen 2 — AlertQueue", () => {
  it("renders ranked alert cards, SHAP contribution %, and HIGH RISK alert text", () => {
    render(
      <AlertQueue
        alerts={MOCK_ALERTS}
        topCollector="Z"
        role="supervisor"
        selectedAccountId={null}
        onInspectAccount={vi.fn()}
      />
    );

    expect(screen.getByTestId("alert-score-A1")).toHaveTextContent("96.1");
    expect(screen.getByTestId("alert-text-A1")).toHaveTextContent("HIGH RISK");
    expect(screen.getByText("41.0%")).toBeInTheDocument();
    expect(screen.getByText("0.968")).toBeInTheDocument();
  });
});

describe("Screen 5 — FreezeListPanel, Role Gating & Simulator Cap Fix", () => {
  it("masks accounts and disables Approve All Freezes with lock notice for viewer role", () => {
    render(
      <FreezeListPanel
        freezeList={MOCK_FREEZE}
        whatIf={MOCK_WHATIF}
        whatIfCurve={MOCK_CURVE}
        delayHours={6}
        onDelayChange={vi.fn()}
        role="viewer"
        approving={false}
        lastApproval={null}
        onApproveFreeze={vi.fn()}
      />
    );

    expect(screen.getByTestId("freeze-total-recoverable")).toHaveTextContent(
      "₹13,00,000"
    );
    expect(screen.getByTestId("freeze-recovery-share")).toHaveTextContent(
      "41.9%"
    );
    expect(screen.getByText("************1122")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve All Freezes/i })
    ).toBeDisabled();
    expect(
      screen.getByText(/Supervisor role required/i)
    ).toBeInTheDocument();
  });

  it("caps What-If baseline at Total Recoverable (₹13,00,000) and keeps retained share consistent", () => {
    render(
      <FreezeListPanel
        freezeList={MOCK_FREEZE}
        whatIf={MOCK_WHATIF}
        whatIfCurve={MOCK_CURVE}
        delayHours={6}
        onDelayChange={vi.fn()}
        role="investigator"
        approving={false}
        lastApproval={null}
        onApproveFreeze={vi.fn()}
      />
    );

    expect(
      screen.getByRole("button", { name: /Approve All Freezes/i })
    ).toBeDisabled();

    // Baseline never exceeds Total Recoverable ₹13,00,000
    expect(screen.getByTestId("whatif-immediate")).toHaveTextContent(
      "₹13,00,000"
    );
    expect(screen.getByTestId("whatif-delayed")).toHaveTextContent("₹5,45,161");
    expect(screen.getByTestId("whatif-leakage")).toHaveTextContent(
      "₹7,54,839 (58.1%)"
    );
    expect(screen.getByTestId("whatif-retained-pct")).toHaveTextContent("42%");
    expect(screen.getByTestId("whatif-decay-chart")).toBeInTheDocument();
  });

  it("allows supervisor to open confirmation dialog and call onApproveFreeze", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue({
      case_id: "case-123",
      account_id: "ACCOUNT_99001122",
      investigator: "Inspector_Sharma",
      approved_at: "2026-11-25T10:00:00Z",
    });

    render(
      <FreezeListPanel
        freezeList={MOCK_FREEZE}
        whatIf={MOCK_WHATIF}
        whatIfCurve={MOCK_CURVE}
        delayHours={6}
        onDelayChange={vi.fn()}
        role="supervisor"
        approving={false}
        lastApproval={null}
        onApproveFreeze={onApprove}
      />
    );

    const approveBtn = screen.getByRole("button", {
      name: /Approve All Freezes/i,
    });
    expect(approveBtn).toBeEnabled();
    await user.click(approveBtn);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Confirm & Record Approval/i })
    );

    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith(
        "ACCOUNT_99001122",
        "Inspector_Sharma"
      );
    });
  });
});
