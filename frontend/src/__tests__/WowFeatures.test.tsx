import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceAuditResponse } from "../api/types";
import { CommandPalette } from "../components/common/CommandPalette";
import { GuidedDemoOverlay } from "../components/common/GuidedDemoOverlay";
import { EvidenceAuditPanel } from "../components/evidence/EvidenceAuditPanel";
import { TopHeader } from "../components/layout/TopHeader";

const MOCK_EVIDENCE: EvidenceAuditResponse = {
  case_id: "c1",
  chain_valid: true,
  tampered_index: null,
  total_blocks: 2,
  blocks: [
    {
      index: 0,
      timestamp: "2024-01-15T10:00:00",
      prev_hash: "0".repeat(64),
      data_digest: "a".repeat(64),
      block_hash: "b".repeat(64),
      payload: { action: "case_ingested", actor: "system" },
    },
    {
      index: 1,
      timestamp: "2024-01-15T10:05:00",
      prev_hash: "b".repeat(64),
      data_digest: "c".repeat(64),
      block_hash: "d".repeat(64),
      payload: { action: "freeze_approved", actor: "Supervisor", account_id: "Z" },
    },
  ],
  merkle_root: "e".repeat(64),
  merkle_leaf_count: 1,
  merkle_leaves: [
    { index: 0, item_id: "Z", data_hash: "f".repeat(64) },
  ],
  bundle_valid: true,
  qr_data: "KAUTILYA|c1|" + "e".repeat(16),
  tamper_check_summary: "All blocks verified.",
};

describe("Hackathon Wow Features", () => {
  it("CommandPalette filters entities and invokes onInspectAccount on selection", async () => {
    const user = userEvent.setup({ delay: null });
    const onInspectAccount = vi.fn();
    const onClose = vi.fn();

    render(
      <CommandPalette
        open
        onClose={onClose}
        role="supervisor"
        presets={[]}
        onNavigateTab={vi.fn()}
        onInspectAccount={onInspectAccount}
        onLoadDemo={vi.fn()}
        onLoadPreset={vi.fn()}
        onOpenGuidedDemo={vi.fn()}
        performanceMode={false}
        onTogglePerformanceMode={vi.fn()}
      />
    );

    const input = screen.getByTestId("command-palette-input");
    await user.type(input, "Bluepeak");
    const match = screen.getByRole("button", { name: /Bluepeak Enterprises/i });
    await user.click(match);

    expect(onInspectAccount).toHaveBeenCalledWith("Z");
    expect(onClose).toHaveBeenCalled();
  });

  it("TopHeader displays air-gapped badge, per-second leakage rate, and scenario switcher", async () => {
    const user = userEvent.setup({ delay: null });
    const onLoadPreset = vi.fn();

    render(
      <TopHeader
        session={{
          username: "rao",
          operatorName: "Inspector Rao",
          badgeId: "IN-901",
          role: "supervisor",
          loggedInAt: "2024-01-15T10:00:00Z",
          expiresAt: "2024-01-15T10:15:00Z",
        }}
        role="supervisor"
        onLogout={vi.fn()}
        onTabChange={vi.fn()}
        caseMeta={{
          case_id: "c1",
          num_accounts: 12,
          num_transactions: 20,
        }}
        caseTitle="Operation Golden Hour"
        caseLoadedAtMs={Date.now() - 5000}
        leakagePerMin={1560}
        auditStatus={{
          valid: true,
          tampered_index: null,
          total_records: 2,
          latest_hash: "d".repeat(64),
        }}
        loading={false}
        onLoadDemo={vi.fn()}
        onResetCase={vi.fn()}
        presetsCount={1}
        presets={[
          {
            preset_id: "upi_mule_farm",
            title: "UPI Mule Farm",
            typology: "Smurfing",
            description: "Multiple mule accounts",
            source_kind: "synthetic",
            num_accounts: 10,
            num_transactions: 18,
            total_volume: 2500000,
            recoverable_amount: 1000000,
            share_pct: 40,
            top_collector: "Z",
            has_complaint: true,
            has_pdf: false,
          },
        ]}
        onLoadPreset={onLoadPreset}
        onOpenGuidedDemo={vi.fn()}
        onOpenCommandPalette={vi.fn()}
      />
    );

    expect(screen.getByTestId("airgapped-badge")).toHaveTextContent(
      /100% Air-Gapped/i
    );
    expect(screen.getByTestId("golden-hour-clock")).toHaveTextContent(
      /\/sec/i
    );

    await user.click(screen.getByRole("button", { name: /^Case$/i }));
    await user.click(screen.getByTestId("scenario-switch-upi_mule_farm"));
    expect(onLoadPreset).toHaveBeenCalledWith("upi_mule_farm");
  });

  it("EvidenceAuditPanel opens printable Court-Ready Evidence Dossier modal", async () => {
    const user = userEvent.setup({ delay: null });
    render(<EvidenceAuditPanel evidence={MOCK_EVIDENCE} />);

    await user.click(screen.getByTestId("export-dossier-btn"));
    const modal = screen.getByTestId("evidence-dossier-modal");
    expect(modal).toHaveTextContent(/Court-Ready Chain-of-Custody Evidence Dossier/i);
    expect(screen.getByTestId("print-dossier-btn")).toBeInTheDocument();
  });

  it("GuidedDemoOverlay renders offline voice narration toggle", () => {
    render(
      <GuidedDemoOverlay
        open
        onClose={vi.fn()}
        onNavigateTab={vi.fn()}
        hasCaseLoaded
        onLoadDemo={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByTestId("guided-voice-toggle")).toBeInTheDocument();
  });
});
