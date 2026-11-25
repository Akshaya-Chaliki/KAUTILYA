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

describe("LoginPage RBAC Operator Gate", () => {
  it("supports minimal card, segmented roles, quick demo login and form validation", async () => {
    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} />);

    expect(screen.getByTestId("login-card")).toBeInTheDocument();
    expect(screen.getByTestId("role-segmented-control")).toBeInTheDocument();
    expect(screen.getByTestId("kautilya-logo")).toHaveAttribute(
      "data-variant",
      "lockup"
    );

    const user = userEvent.setup();
    await user.click(screen.getByTestId("quick-login-viewer"));
    expect(onLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "viewer",
        badgeId: "AUD-EXT-09",
      })
    );

    await user.click(screen.getByTestId("role-segment-supervisor"));
    expect(screen.getByTestId("role-permission-hint")).toHaveTextContent(
      /freeze/i
    );
    await user.clear(screen.getByLabelText("Operator name"));
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("required");

    await user.type(screen.getByLabelText("Operator name"), "SP. Vikram");
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));
    expect(onLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "supervisor",
        operatorName: "SP. Vikram",
      })
    );
  });
});

describe("IngestionStudio (Presets, Search/Filter, Show More, Upload & Generator)", () => {
  it("shows 6 cards first with Recommended badge, slim success bar, search filter, and upload/generator flows", async () => {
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
    expect(card).toHaveTextContent("Recommended");
    expect(card).toHaveTextContent("₹13,00,000");
    expect(card).toHaveTextContent("*******OR_Z");

    // Shows 6 initially, Show more expands remaining 2
    expect(screen.queryByTestId("preset-card-case_8")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Show more/i }));
    expect(screen.getByTestId("preset-card-case_8")).toBeInTheDocument();

    // Slim green success bar shows Open Money-Flow Graph
    const banner = screen.getByTestId("ingestion-report-banner");
    expect(banner).toHaveTextContent("₹4,50,000");
    expect(banner).toHaveTextContent("Open Money-Flow Graph");

    // Search filters down cleanly
    await user.type(screen.getByLabelText("Search test cases"), "Golden Hour");
    expect(screen.getByTestId("preset-card-demo_case")).toBeInTheDocument();
    expect(screen.queryByTestId("preset-card-case_2")).not.toBeInTheDocument();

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
