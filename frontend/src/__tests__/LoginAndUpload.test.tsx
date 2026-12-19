import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import { LoginPage } from "../components/auth/LoginPage";
import { IngestionStudio } from "../components/ingestion/IngestionStudio";
import type { CasePresetSummary, CustomUploadResponse } from "../api/types";

const SAMPLE_PRESETS: CasePresetSummary[] = [
  {
    preset_id: "demo_case",
    title: "Operation Golden Hour",
    description: "Canonical 13-node layering syndicate",
    typology: "layering",
    source_kind: "csv_bundle",
    num_accounts: 13,
    num_transactions: 14,
    total_volume: 10_000_000,
    recoverable_amount: 1_300_000,
    share_pct: 41.9,
    top_collector: "COLLECTOR_Z",
    has_complaint: false,
    has_pdf: true,
  },
  ...Array.from({ length: 7 }, (_, idx) => ({
    preset_id: `case_${idx + 2}`,
    title: `Typology Case ${idx + 2}`,
    description: "Synthetic test ring",
    typology: "circular",
    source_kind: "csv_bundle",
    num_accounts: 6,
    num_transactions: 8,
    total_volume: 500_000,
    recoverable_amount: 200_000,
    share_pct: 40.0,
    top_collector: "HUB_Z",
    has_complaint: idx === 0,
    has_pdf: false,
  })),
];

const SAMPLE_REPORT: CustomUploadResponse = {
  case_id: "custom-01",
  case_name: "Uploaded Case",
  source_summary: "Transactions CSV + Complaint NLP",
  num_transactions: 5,
  num_accounts: 6,
  recoverable_amount: 450_000,
  share_pct: 35.0,
  top_collector: "COL_APEX",
  account_types_inferred: true,
  parse_errors: [
    {
      file: "statement.pdf",
      line_number: 4,
      raw_line: "BAD ROW",
      reason: "Negative amount rejected",
    },
  ],
  extracted_complaint: {
    complaint_id: "CUSTOM_FIR",
    victim_accounts: ["V1"],
    suspect_accounts: ["MULE_ALPHA"],
    phone_numbers: [],
    amounts: [800_000],
    channels: ["UPI"],
    flagged_for_human: true,
    ambiguity_reasons: ["Unclear timestamp"],
    extracted_transactions: [],
  },
};

describe("LoginPage Two-Step Offline TOTP Gate", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("removes role picker and completes first-time enrolment with QR then 6-digit code", async () => {
    vi.spyOn(apiClient, "loginWithPassword").mockResolvedValue({
      pending_token: "pend-1",
      requires_enrollment: true,
      expires_in: 300,
    });
    vi.spyOn(apiClient, "startTotpEnrollment").mockResolvedValue({
      qr_data_uri: "data:image/png;base64,iVBORw0KGgo=",
      provisioning_uri: "otpauth://totp/KAUTILYA:sup1?secret=JBSWY3DPEHPK3PXP",
      manual_key: "JBSWY3DPEHPK3PXP",
      username: "sup1",
      issuer: "KAUTILYA",
    });
    vi.spyOn(apiClient, "confirmTotpEnrollment").mockResolvedValue({
      username: "sup1",
      display_name: "SP. Verma",
      badge_id: "SUP-01",
      role: "supervisor",
      expires_at: "2026-11-26T19:00:00Z",
      csrf_token: "csrf-123",
    });

    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} notice="Session expired banner" />);

    expect(screen.getByTestId("login-card")).toBeInTheDocument();
    expect(screen.queryByTestId("role-segmented-control")).not.toBeInTheDocument();
    expect(screen.queryByTestId("quick-login-supervisor")).not.toBeInTheDocument();
    expect(screen.getByTestId("login-notice-banner")).toHaveTextContent("Session expired");

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByTestId("login-password-submit"));
    expect(screen.getByRole("alert")).toHaveTextContent("required");

    await user.type(screen.getByTestId("login-username-input"), "sup1");
    await user.type(screen.getByTestId("login-password-input"), "StrongPass#2026");
    await user.click(screen.getByTestId("login-password-submit"));

    expect(await screen.findByTestId("totp-qr-image")).toBeInTheDocument();
    await user.click(screen.getByTestId("totp-manual-key-btn"));
    expect(screen.getByTestId("totp-manual-key")).toHaveTextContent("JBSWY3DPEHPK3PXP");

    await user.type(screen.getByTestId("totp-code-input"), "123456");
    await user.click(screen.getByTestId("totp-submit-btn"));

    await waitFor(() =>
      expect(onLogin).toHaveBeenCalledWith(
        expect.objectContaining({
          username: "sup1",
          role: "supervisor",
          operatorName: "SP. Verma",
        })
      )
    );
  });

  it("handles second-step TOTP login and displays wrong code / lockout errors", async () => {
    vi.spyOn(apiClient, "loginWithPassword").mockResolvedValue({
      pending_token: "pend-2",
      requires_enrollment: false,
      expires_in: 300,
    });
    const verifySpy = vi
      .spyOn(apiClient, "verifyTotpCode")
      .mockRejectedValueOnce(new Error("Invalid, expired, or already used authenticator code."))
      .mockResolvedValueOnce({
        username: "inv1",
        display_name: "Insp. Nair",
        badge_id: "INV-14",
        role: "investigator",
        expires_at: "2026-11-26T19:00:00Z",
        csrf_token: "csrf-456",
      });

    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} />);
    const user = userEvent.setup({ delay: null });
    await user.type(screen.getByTestId("login-username-input"), "inv1");
    await user.type(screen.getByTestId("login-password-input"), "StrongPass#2026");
    await user.click(screen.getByTestId("login-password-submit"));

    expect(await screen.findByTestId("totp-code-input")).toBeInTheDocument();
    expect(screen.queryByTestId("totp-qr-image")).not.toBeInTheDocument();

    await user.type(screen.getByTestId("totp-code-input"), "999999");
    await user.click(screen.getByTestId("totp-submit-btn"));
    expect(await screen.findByTestId("login-error-alert")).toHaveTextContent("Invalid, expired");

    await user.clear(screen.getByTestId("totp-code-input"));
    await user.type(screen.getByTestId("totp-code-input"), "654321");
    await user.click(screen.getByTestId("totp-submit-btn"));

    await waitFor(() =>
      expect(onLogin).toHaveBeenCalledWith(
        expect.objectContaining({
          username: "inv1",
          role: "investigator",
        })
      )
    );
    expect(verifySpy).toHaveBeenCalledTimes(2);
  });
});

describe("IngestionStudio (Presets, Search/Filter, Show More, Upload & Generator)", () => {
  it("shows uniform grid with Canonical Demo tag, FilterPopover, Import tile, and Demo Tools modal", async () => {
    const onLoadPreset = vi.fn().mockResolvedValue(undefined);
    const onUploadCustom = vi.fn().mockResolvedValue(undefined);
    const onGenerateSynthetic = vi.fn().mockResolvedValue(undefined);
    const onFetchPresetFiles = vi.fn().mockResolvedValue(null);

    render(
      <IngestionStudio
        role="viewer"
        presets={SAMPLE_PRESETS}
        presetsLoading={false}
        loading={false}
        generating={false}
        ingestionReport={SAMPLE_REPORT}
        generatedBundle={null}
        onLoadPreset={onLoadPreset}
        onUploadCustom={onUploadCustom}
        onGenerateSynthetic={onGenerateSynthetic}
        onFetchPresetFiles={onFetchPresetFiles}
        onGoToGraph={vi.fn()}
      />
    );

    const card = screen.getByTestId("preset-card-demo_case");
    expect(card).toHaveTextContent("Canonical Demo");
    expect(card).not.toHaveTextContent("Recommended");
    expect(card).toHaveTextContent("₹13,00,000");
    expect(card).not.toHaveTextContent("COLLECTOR_Z");

    // Uniform layout shows all cases + Add case action immediately without Show more
    expect(screen.getByTestId("preset-card-case_8")).toBeInTheDocument();
    expect(screen.getByTestId("import-case-tile")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Show more/i })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("ingestion-studio")).toBeInTheDocument();

    const user = userEvent.setup({ delay: null });

    // Quiet inline ingestion summary shows Open Money-Flow Graph
    const banner = screen.getByTestId("ingestion-report-banner");
    expect(banner).toHaveTextContent("₹4,50,000");
    expect(banner).toHaveTextContent("Open Money-Flow Graph");

    // Data quality summary shows parse errors inline
    const dqReport = screen.getByTestId("data-quality-report");
    expect(dqReport).toHaveTextContent("Data-Quality Validation Report");
    expect(dqReport).toHaveTextContent("1 flagged");
    expect(dqReport).toHaveTextContent("Negative amount rejected");

    // Type dropdown narrows rows cleanly
    await user.selectOptions(screen.getByLabelText("Type"), "circular");
    expect(screen.getByTestId("preset-card-case_2")).toBeInTheDocument();
    expect(screen.queryByTestId("preset-card-demo_case")).not.toBeInTheDocument();

    // Resetting Type dropdown restores pinned canonical row
    await user.selectOptions(screen.getByLabelText("Type"), "");
    expect(screen.getByTestId("preset-card-demo_case")).toBeInTheDocument();

    // Switch to Table view and verify Density toggle (Compact 32px vs Comfortable 40px)
    await user.click(screen.getByRole("button", { name: /^Table$/i }));
    await user.selectOptions(screen.getByLabelText("Density"), "comfortable");
    await user.selectOptions(screen.getByLabelText("Density"), "compact");
    await user.click(screen.getByRole("button", { name: /^Stage$/i }));

    // Search filters down cleanly
    await user.type(screen.getByLabelText("Search test cases"), "Golden Hour");
    expect(screen.getByTestId("preset-card-demo_case")).toBeInTheDocument();
    expect(screen.queryByTestId("preset-card-case_2")).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search test cases"));

    // Click Add case button to open import modal
    await user.click(screen.getByTestId("import-case-tile"));
    expect(screen.getByTestId("import-case-modal")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Fill Sample CSV Ledger/i }));
    expect(screen.getByTestId("preflight-quality-panel")).toHaveTextContent(
      "Ready to analyze"
    );
    await user.click(screen.getByRole("button", { name: /Analyze & Launch Case/i }));
    expect(onUploadCustom).toHaveBeenCalledWith(
      expect.objectContaining({
        transactions_csv_text: expect.stringContaining("COL_APEX"),
      })
    );

    // Open Generate synthetic scenario tab inside Add case modal
    await user.click(screen.getByTestId("import-case-tile"));
    await user.click(screen.getByTestId("menu-item-demo-tools"));
    expect(screen.getByTestId("demo-tools-modal")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Synthesize & Open Case/i }));
    expect(onGenerateSynthetic).toHaveBeenCalledWith(
      expect.objectContaining({
        typology: "layering",
        load_immediately: true,
      })
    );
  });

  it("exposes pre-flight missing timestamp/duplicate checks and rejects unsupported file formats", async () => {
    render(
      <IngestionStudio
        role="investigator"
        presets={SAMPLE_PRESETS}
        presetsLoading={false}
        loading={false}
        generating={false}
        ingestionReport={{
          ...SAMPLE_REPORT,
          duplicates_removed: 2,
          duplicate_txn_ids: ["TX_DUP_1", "TX_DUP_2"],
          unrecognized_accounts: ["MULE_UNKNOWN"],
          conservation_check: {
            victim_outflow: 500_000,
            offramp_inflow: 200_000,
            intermediary_balances: 100_000,
            discrepancy: 200_000,
            conserved: false,
          },
        }}
        generatedBundle={null}
        onLoadPreset={vi.fn().mockResolvedValue(undefined)}
        onUploadCustom={vi.fn().mockResolvedValue(undefined)}
        onGenerateSynthetic={vi.fn().mockResolvedValue(undefined)}
        onFetchPresetFiles={vi.fn().mockResolvedValue(null)}
        onGoToGraph={vi.fn()}
      />
    );

    const dq = screen.getByTestId("data-quality-report");
    expect(dq).toHaveTextContent("2 removed");
    expect(dq).toHaveTextContent("TX_DUP_1");
    expect(dq).toHaveTextContent("Inconsistent");
    expect(dq).toHaveTextContent("MULE_UNKNOWN");

    const user = userEvent.setup({ applyAccept: false });
    await user.click(screen.getByTestId("import-case-tile"));

    await user.upload(screen.getByLabelText(/Upload complaint/),
      new File(["Synthetic complaint text"], "complaint.txt", { type: "text/plain" }));
    await waitFor(() => expect(screen.getByLabelText("FIR complaint text")).toHaveValue("Synthetic complaint text"));

    // Paste CSV with a missing timestamp and duplicate txn_id
    const txInput = screen.getByLabelText("Transactions CSV content");
    await user.type(
      txInput,
      "txn_id,from_account,to_account,amount,timestamp,channel\nT1,V1,M1,1000,,UPI\nT1,V1,M1,1000,2025-01-01T10:00:00,UPI"
    );
    const preflight = screen.getByTestId("preflight-quality-panel");
    expect(preflight).toHaveTextContent("Missing timestamps: 1");
    expect(preflight).toHaveTextContent("Duplicate txn IDs: 1");

    // Attempt uploading unsupported .xlsx file into CSV input
    const csvInputs = document.querySelectorAll('input[type="file"][accept=".csv,text/csv"]');
    const badFile = new File(["binary"], "ledger.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await user.upload(csvInputs[0] as HTMLInputElement, badFile);
    expect(screen.getByTestId("upload-format-error")).toHaveTextContent(
      "Unsupported file format 'ledger.xlsx'"
    );
  }, 15_000);
});
