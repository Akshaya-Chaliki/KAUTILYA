import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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

describe("LoginPage RBAC Operator Gate", () => {
  it("supports quick demo login and form validation", async () => {
    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} />);

    const user = userEvent.setup();
    await user.click(screen.getByTestId("quick-login-viewer"));
    expect(onLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "viewer",
        badgeId: "AUD-EXT-09",
      })
    );

    await user.click(screen.getByTestId("role-card-supervisor"));
    await user.clear(screen.getByLabelText("Operator Name"));
    await user.click(screen.getByRole("button", { name: /Sign In to War Room/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("required");

    await user.type(screen.getByLabelText("Operator Name"), "SP. Vikram");
    await user.click(screen.getByRole("button", { name: /Sign In to War Room/i }));
    expect(onLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "supervisor",
        operatorName: "SP. Vikram",
      })
    );
  });
});

describe("IngestionStudio (Presets, Custom Upload & Generator)", () => {
  it("masks preset collector for viewer and submits custom upload & generator requests", async () => {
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

    // Preset card masks collector in viewer mode & shows Indian rupee formatting
    const card = screen.getByTestId("preset-card-demo_case");
    expect(card).toHaveTextContent("₹13,00,000");
    expect(card).toHaveTextContent("*******OR_Z");

    // Report banner shows parse errors & extracted complaint warnings
    const banner = screen.getByTestId("ingestion-report-banner");
    expect(banner).toHaveTextContent("₹4,50,000");
    expect(banner).toHaveTextContent("1 Malformed Row(s) Flagged");
    expect(banner).toHaveTextContent("₹8,00,000");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Load Case/i }));
    expect(onLoadPreset).toHaveBeenCalledWith("demo_case");

    // Switch to Custom File Upload tab
    await user.click(screen.getByRole("tab", { name: /Custom File Upload/i }));
    await user.click(screen.getByRole("button", { name: /Fill Sample CSV Ledger/i }));
    await user.click(screen.getByRole("button", { name: /Analyze & Launch Case/i }));
    expect(onUploadCustom).toHaveBeenCalledWith(
      expect.objectContaining({
        transactions_csv_text: expect.stringContaining("COL_APEX"),
      })
    );

    // Switch to Synthetic Generator tab
    await user.click(screen.getByRole("tab", { name: /Synthetic Generator/i }));
    await user.click(screen.getByRole("button", { name: /Synthesize & Load Case/i }));
    expect(onGenerateSynthetic).toHaveBeenCalledWith(
      expect.objectContaining({
        typology: "layering",
        load_immediately: true,
      })
    );
  });
});
