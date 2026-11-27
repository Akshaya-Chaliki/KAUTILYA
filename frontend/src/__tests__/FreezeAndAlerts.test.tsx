import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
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

  it("translates XAI rules and SHAP features into plain English and toggles Technical ML mode", async () => {
    const user = userEvent.setup();
    render(
      <AlertQueue
        alerts={[
          {
            ...MOCK_ALERTS[0],
            shap_reasons: [
              ...MOCK_ALERTS[0].shap_reasons,
              {
                feature: "outflow",
                value: 1_500_000,
                shap_value: 0.44,
                contribution_pct: 6.4,
              },
            ],
          },
        ]}
        topCollector="Z"
        role="supervisor"
        selectedAccountId={null}
        onInspectAccount={vi.fn()}
      />
    );

    const spotlight = screen.getByTestId("xai-spotlight-card");
    expect(screen.getByTestId("xai-plain-verdict")).toHaveTextContent(
      "In plain words:"
    );
    expect(spotlight).toHaveTextContent("Near-Zero Balance Retention");
    expect(spotlight).toHaveTextContent("Funds Left in Account");
    expect(spotlight).toHaveTextContent("3.2% kept");
    expect(spotlight).toHaveTextContent("₹15,00,000");
    expect(spotlight).not.toHaveTextContent("1500000.000");
    expect(spotlight).not.toHaveTextContent("SHAP +2.869");

    await user.click(screen.getByTestId("xai-mode-technical"));
    expect(spotlight).toHaveTextContent("high_pass_through");
    expect(spotlight).toHaveTextContent("retention=0.032");
    expect(spotlight).toHaveTextContent("SHAP +2.869");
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

    expect(
      screen.getByText(/Next to freeze/i)
    ).toBeInTheDocument();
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
    expect(screen.getByTestId("whatif-peak-chart")).toHaveTextContent(
      "Retained at 6.0h"
    );

    // Hero comparison card: Manual response vs Kautilya
    const hero = screen.getByTestId("manual-vs-kautilya-card");
    expect(hero).toHaveTextContent("Manual response (6.0h delay)");
    expect(hero).toHaveTextContent("₹5,45,161");
    expect(hero).toHaveTextContent("Kautilya (0h immediate freeze)");
    expect(hero).toHaveTextContent("₹13,00,000");
  });

  it("groups freeze table by bank and opens printable freeze request letter modal", async () => {
    const user = userEvent.setup();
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
        onApproveFreeze={vi.fn()}
      />
    );

    await user.click(screen.getByRole("switch", { name: /Group by bank/i }));
    const bankRow = screen.getByTestId("bank-row-Kaveri Co-operative Bank");
    expect(bankRow).toHaveTextContent("1 account");
    expect(bankRow).toHaveTextContent("₹4,00,000");

    const letterButtons = screen.getAllByRole("button", {
      name: /Generate freeze request letter/i,
    });
    // Click Kaveri Co-operative Bank's letter button
    await user.click(letterButtons[1]);
    const modal = screen.getByTestId("freeze-letter-modal");
    expect(modal).toHaveTextContent("Kaveri Co-operative Bank");
    expect(modal).toHaveTextContent("case-123");
    expect(modal).toHaveTextContent("Nexora Global Solutions Pvt Ltd");
    expect(modal).toHaveTextContent("₹4,00,000");
    expect(modal).toHaveTextContent("Section 106");
    expect(modal).toHaveTextContent("Draft request prepared with KAUTILYA");
    expect(modal).not.toHaveTextContent("RBI / CERT-In");
    expect(screen.getByTestId("download-freeze-letter-pdf-btn")).toBeEnabled();
    expect(screen.getByTestId("approve-sign-pdf-freeze_letter")).toBeEnabled();
  });

  it("disables Approve & Sign PDF button for viewer and investigator roles", async () => {
    const user = userEvent.setup();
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

    await user.click(screen.getByRole("switch", { name: /Group by bank/i }));
    const letterButtons = screen.getAllByRole("button", {
      name: /Generate freeze request letter/i,
    });
    await user.click(letterButtons[0]);
    expect(screen.getByTestId("approve-sign-pdf-freeze_letter")).toBeDisabled();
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

  it("renders Hold Deadline Clock statuses and triggers Extend +90d / Legal Direction", async () => {
    const user = userEvent.setup();
    const onExtendHold = vi.fn().mockResolvedValue(undefined);
    const onCoverHoldLegal = vi.fn().mockResolvedValue(undefined);

    render(
      <FreezeListPanel
        freezeList={{
          ...MOCK_FREEZE,
          holds: [
            {
              account_id: "Z",
              start_date: "2026-01-01",
              base_expiry_date: "2026-04-01",
              expiry_date: "2026-04-01",
              sho_notice_due_date: "2026-03-17",
              as_of_date: "2026-03-17",
              days_remaining: 15,
              days_to_notice: 0,
              extension_days: 0,
              covered_by_legal_direction: false,
              legal_direction_ref: null,
              status: "notice due",
            },
            {
              account_id: "CO_Y",
              start_date: "2026-01-01",
              base_expiry_date: "2026-04-01",
              expiry_date: "2026-06-30",
              sho_notice_due_date: "2026-06-15",
              as_of_date: "2026-03-20",
              days_remaining: 102,
              days_to_notice: 87,
              extension_days: 90,
              covered_by_legal_direction: true,
              legal_direction_ref: "Court Order #102",
              status: "covered by legal direction",
            },
          ],
        }}
        whatIf={MOCK_WHATIF}
        whatIfCurve={MOCK_CURVE}
        delayHours={6}
        onDelayChange={vi.fn()}
        role="supervisor"
        approving={false}
        lastApproval={null}
        onApproveFreeze={vi.fn()}
        onExtendHold={onExtendHold}
        onCoverHoldLegal={onCoverHoldLegal}
      />
    );

    expect(screen.getByTestId("hold-status-Z")).toHaveTextContent(
      "notice due"
    );
    expect(screen.getByTestId("hold-status-CO_Y")).toHaveTextContent(
      "covered by legal direction"
    );

    await user.click(screen.getByTestId("hold-extend-btn-Z"));
    expect(onExtendHold).toHaveBeenCalledWith("Z", 90, "Inspector_Sharma");

    await user.click(screen.getByTestId("hold-legal-btn-Z"));
    expect(onCoverHoldLegal).toHaveBeenCalledWith(
      "Z",
      "BNSS Sec 106 Order",
      "Inspector_Sharma"
    );
  });
});

describe("Screen 5 — Supervisor-Gated Bank Dispatch Outbox", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens Letter & Dispatch modal, gates official dispatch until approved, and records receipt", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getReportQrMetadata").mockResolvedValue({
      report_number: "KT-FRZ-2026-001",
      report_type: "freeze_letter",
      case_id: "case-123",
      filename: "kautilya_freeze.pdf",
      generated_at_utc: "2026-11-27T10:00:00Z",
      generated_at_ist: "27 Nov 2026, 15:30 IST",
      prepared_by: "Supervisor",
      role: "supervisor",
      masked: false,
      signed: false,
      signed_by: null,
      signed_at_ist: null,
      cert_fingerprint: null,
      evidence_hash: "a".repeat(64),
      content_hash: "b".repeat(64),
      pdf_sha256: "c".repeat(64),
      qr_payload: "KAUTILYA|case-123",
      qr_svg: "<svg />",
    });

    vi.spyOn(apiClient, "fetchDispatchOutbox").mockResolvedValue({
      case_id: "case-123",
      smtp_configured: false,
      smtp_host: null,
      smtp_port: null,
      from_address: "cybercell-dispatch@kautilya.local.example",
      masked: false,
      targets: [
        {
          bank_name: "Kaveri Co-operative Bank",
          nodal_email: "nodal.cyber@kavericob.example",
          nodal_desk: "Kaveri Co-op Bank Nodal Unit",
          account_count: 1,
          approved_count: 1,
          total_held: 400_000,
          account_ids: ["CO_Y"],
          signed_report_number: null,
          signed_pdf_sha256: null,
          ready_to_dispatch: true,
        },
      ],
      dispatches: [],
    });

    const sendSpy = vi
      .spyOn(apiClient, "sendFreezeDispatch")
      .mockResolvedValue({
        dispatch_id: "DSP-ABC1234567",
        case_id: "case-123",
        bank_name: "Kaveri Co-operative Bank",
        nodal_desk: "Kaveri Co-op Bank Nodal Unit",
        recipient_email: "nodal.cyber@kavericob.example",
        from_address: "cybercell-dispatch@kautilya.local.example",
        subject: "[KAUTILYA SIGNED ORDER] Urgent Debit Freeze",
        message_id: "<test@kautilya.local.example>",
        report_number: "KT-FRZ-2026-001",
        pdf_filename: "kautilya_freeze_signed.pdf",
        pdf_sha256: "d".repeat(64),
        eml_filename: "kautilya_dispatch_case123.eml",
        eml_sha256: "e".repeat(64),
        cert_fingerprint: "f".repeat(40),
        total_held: 400_000,
        approved_accounts: ["CO_Y"],
        dispatched_by: "Inspector_Sharma",
        dispatched_at_utc: "2026-11-27T10:05:00Z",
        dispatched_at_ist: "27 Nov 2026, 15:35 IST",
        delivery_mode: "local_outbox",
        delivery_status: "Dispatched to Air-Gapped Outbox (Offline)",
        note: null,
        evidence_hash: "a".repeat(64),
      });

    render(
      <FreezeListPanel
        freezeList={{
          ...MOCK_FREEZE,
          approved_accounts: ["CO_Y"],
        }}
        whatIf={MOCK_WHATIF}
        whatIfCurve={MOCK_CURVE}
        delayHours={6}
        onDelayChange={vi.fn()}
        role="supervisor"
        approving={false}
        lastApproval={null}
        onApproveFreeze={vi.fn()}
        actorName="Inspector_Sharma"
      />
    );

    expect(screen.getByTestId("bank-dispatch-outbox-card")).toBeInTheDocument();

    const openBtn = await screen.findByTestId(
      "open-dispatch-Kaveri Co-operative Bank"
    );
    await user.click(openBtn);

    expect(screen.getByTestId("freeze-dispatch-panel")).toBeInTheDocument();
    const dispatchBtn = await screen.findByTestId("dispatch-freeze-email-btn");
    await waitFor(() => expect(dispatchBtn).toBeEnabled());

    await user.click(dispatchBtn);

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith("case-123", {
        bank_name: "Kaveri Co-operative Bank",
        mode: "local_outbox",
        recipient_email: "nodal.cyber@kavericob.example",
        note: "",
        actor: "Inspector_Sharma",
      });
    });

    expect(screen.getByTestId("modal-dispatch-receipt")).toHaveTextContent(
      "DSP-ABC1234567"
    );
  });
});
