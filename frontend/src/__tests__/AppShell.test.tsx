import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GlassBackdrop } from "../components/common/GlassBackdrop";
import { NavSidebar } from "../components/layout/NavSidebar";
import { TopHeader } from "../components/layout/TopHeader";
import { KpiRow, WorkflowStepper } from "../components/layout/WorkspaceChrome";

describe("Screen 1 — Global Layout (Header, Stepper, KPI Cards, Collapsible Sidebar)", () => {
  it("displays hash-chain verified badge, Case menu actions, 4 KPI cards, and viewer masking without role picker", async () => {
    const onLoadDemo = vi.fn();
    const onResetCase = vi.fn();
    const onLogout = vi.fn();
    const onTabChange = vi.fn();
    const onOpenGuidedDemo = vi.fn();
    const onTogglePerf = vi.fn();

    render(
      <div>
        <GlassBackdrop />
        <TopHeader
          session={{
            username: "observer_1",
            operatorName: "Observer Desk",
            badgeId: "AUD-EXT-09",
            role: "viewer",
            loggedInAt: "2025-02-15T10:00:00Z",
            expiresAt: "2025-02-15T10:15:00Z",
          }}
          role="viewer"
          onLogout={onLogout}
          onTabChange={onTabChange}
          caseMeta={{
            case_id: "case-123",
            num_accounts: 13,
            num_transactions: 14,
          }}
          caseTitle="Operation Golden Hour"
          caseLoadedAtMs={Date.now() - 65_000}
          leakagePerMin={1573}
          auditStatus={{
            valid: true,
            tampered_index: null,
            total_records: 2,
            latest_hash: "abcdef1234567890",
          }}
          loading={false}
          onLoadDemo={onLoadDemo}
          onResetCase={onResetCase}
          presetsCount={11}
          onOpenGuidedDemo={onOpenGuidedDemo}
          performanceMode={false}
          onTogglePerformanceMode={onTogglePerf}
        />
        <WorkflowStepper activeTab="alerts" onTabChange={onTabChange} />
        <NavSidebar
          activeTab="alerts"
          onTabChange={onTabChange}
          counts={{ alerts: 4 }}
        />
        <KpiRow
          graph={{
            case_id: "case-123",
            nodes: Array.from({ length: 13 }, (_, i) => ({
              data: {
                id: `N${i}`,
                type: "mule",
                risk_score: 50,
                inflow: 0,
                outflow: 0,
              },
            })),
            edges: Array.from({ length: 14 }, (_, i) => ({
              data: {
                id: `E${i}`,
                source: "V1",
                target: "A1",
                amount: 1000,
                timestamp: "2024-01-15T10:05:00",
              },
            })),
            top_collector: "COLLECTOR_Z",
            victim_offramp_paths: [],
          }}
          freezeList={{
            case_id: "case-123",
            total_recoverable: 1_300_000,
            recovery_share: 0.4194,
            freeze_list: [],
            approved_accounts: [],
          }}
          highRiskCount={4}
          role="viewer"
        />
      </div>
    );

    expect(screen.getByTestId("glass-orb-backdrop")).toBeInTheDocument();
    expect(screen.getByTestId("hash-chain-badge")).toHaveTextContent(
      "Hash Chain Verified"
    );
    expect(screen.getByTestId("golden-hour-clock")).toHaveTextContent(
      "Estimated leakage if unfrozen: ₹1,573/min"
    );
    expect(screen.getByTestId("kpi-recoverable")).toHaveTextContent(
      "₹13,00,000"
    );
    expect(screen.getByTestId("kpi-share")).toHaveTextContent("41.9%");
    expect(screen.getByTestId("kpi-top-collector")).toHaveTextContent(
      "*******OR_Z"
    );
    expect(screen.getByTestId("kpi-topology")).toHaveTextContent(
      "13 accounts · 14 transactions"
    );
    expect(screen.getByTestId("kpi-high-risk")).toHaveTextContent("4");
    expect(screen.getByTestId("nav-badge-alerts")).toHaveTextContent("4");

    expect(screen.getByTestId("signed-in-user-name")).toHaveTextContent(
      "Observer Desk"
    );
    expect(screen.getByTestId("signed-in-role-badge")).toHaveTextContent(
      "viewer"
    );
    expect(screen.queryByLabelText("Active Role")).not.toBeInTheDocument();

    const user = userEvent.setup({ delay: null });

    // Case dropdown menu triggers Open Demo Case and Reset Case
    await user.click(screen.getByRole("button", { name: /^Case$/i }));
    await user.click(screen.getByRole("menuitem", { name: /Open Demo Case/i }));
    expect(onLoadDemo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /^Case$/i }));
    await user.click(screen.getByRole("menuitem", { name: /Reset Case/i }));
    expect(onResetCase).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /^Case$/i }));
    await user.click(screen.getByTestId("performance-mode-toggle"));
    expect(onTogglePerf).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Guided Demo/i }));
    expect(onOpenGuidedDemo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Sign Out/i }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
