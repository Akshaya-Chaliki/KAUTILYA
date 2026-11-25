import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Header } from "../components/layout/Header";
import { Sidebar } from "../components/layout/Sidebar";

describe("Screen 1 — App Shell (Sidebar & Header)", () => {
  it("displays hash-chain verified badge, role selector, and masks collector in viewer mode", async () => {
    const onRoleChange = vi.fn();
    const onLoadDemo = vi.fn();
    const onResetCase = vi.fn();

    render(
      <div>
        <Sidebar
          role="viewer"
          onRoleChange={onRoleChange}
          caseMeta={{
            case_id: "case-123",
            num_accounts: 13,
            num_transactions: 14,
          }}
          auditStatus={{
            valid: true,
            tampered_index: null,
            total_records: 2,
            latest_hash: "abcdef1234567890",
          }}
          loading={false}
          onLoadDemo={onLoadDemo}
          onResetCase={onResetCase}
        />
        <Header
          activeTab="alerts"
          onTabChange={vi.fn()}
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

    expect(screen.getByTestId("hash-chain-badge")).toHaveTextContent(
      "Hash Chain Verified"
    );
    expect(screen.getByTestId("kpi-recoverable")).toHaveTextContent(
      "₹13,00,000"
    );
    expect(screen.getByTestId("kpi-share")).toHaveTextContent("41.9%");
    expect(screen.getByTestId("kpi-top-collector")).toHaveTextContent(
      "*******OR_Z"
    );
    expect(screen.getByTestId("kpi-topology")).toHaveTextContent(
      "13 nodes · 14 edges"
    );

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Active Role"), "supervisor");
    expect(onRoleChange).toHaveBeenCalledWith("supervisor");

    await user.click(screen.getByRole("button", { name: /Load Demo Case/i }));
    expect(onLoadDemo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Reset Case/i }));
    expect(onResetCase).toHaveBeenCalledTimes(1);
  });
});
