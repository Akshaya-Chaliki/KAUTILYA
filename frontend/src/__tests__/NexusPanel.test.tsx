import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { NexusPanel } from "../components/nexus/NexusPanel";
import * as client from "../api/client";

vi.mock("cytoscape", () => ({
  default: vi.fn(() => ({
    on: vi.fn(),
    destroy: vi.fn(),
  })),
}));

describe("NexusPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads state presets, runs federated scan, and renders cross-state matches & advisory", async () => {
    vi.spyOn(client, "getNexusPresets").mockResolvedValue({
      default_selected: ["demo_case", "upi_digital_arrest"],
      nodes: [
        {
          preset_id: "demo_case",
          title: "Operation Golden Hour",
          state_code: "TG",
          state_name: "Telangana Cyber Cell",
          city: "Hyderabad",
          fir_ref: "TS-CYB-2026-0419",
          num_accounts: 13,
          num_transactions: 14,
          recoverable_amount: 1300000,
        },
        {
          preset_id: "upi_digital_arrest",
          title: "UPI Digital Arrest",
          state_code: "KA",
          state_name: "Karnataka Cyber Cell",
          city: "Bengaluru",
          fir_ref: "KA-BLR-2026-1182",
          num_accounts: 3,
          num_transactions: 2,
          recoverable_amount: 450000,
        },
      ],
    });

    vi.spyOn(client, "runNexusScan").mockResolvedValue({
      salt_fingerprint: "abcd1234ef56",
      masked: false,
      states_count: 2,
      shared_entities_count: 1,
      bridge_accounts_count: 2,
      total_linked_exposure: 2000000,
      total_combined_recoverable: 1750000,
      state_nodes: [
        {
          preset_id: "demo_case",
          case_id: "case-tg-1",
          case_name: "Operation Golden Hour",
          state_code: "TG",
          state_name: "Telangana Cyber Cell",
          city: "Hyderabad",
          fir_ref: "TS-CYB-2026-0419",
          num_accounts: 13,
          num_transactions: 14,
          recoverable_amount: 1300000,
          total_volume: 3100000,
        },
        {
          preset_id: "upi_digital_arrest",
          case_id: "case-ka-1",
          case_name: "UPI Digital Arrest",
          state_code: "KA",
          state_name: "Karnataka Cyber Cell",
          city: "Bengaluru",
          fir_ref: "KA-BLR-2026-1182",
          num_accounts: 3,
          num_transactions: 2,
          recoverable_amount: 450000,
          total_volume: 500000,
        },
      ],
      matches: [
        {
          match_id: "NXM-001",
          identifier_type: "phone",
          token_hash: "a".repeat(64),
          token_preview: "sha256:aaaaaaaaaaaa…",
          display_value: "+91-9849011223 (******1223)",
          states_involved: ["Telangana Cyber Cell", "Karnataka Cyber Cell"],
          accounts: [
            {
              preset_id: "demo_case",
              case_id: "case-tg-1",
              state_code: "TG",
              state_name: "Telangana Cyber Cell",
              fir_ref: "TS-CYB-2026-0419",
              account_id: "A1",
              role: "mule",
              risk_score: 96.1,
              inflow: 1550000,
              outflow: 1500000,
            },
            {
              preset_id: "upi_digital_arrest",
              case_id: "case-ka-1",
              state_code: "KA",
              state_name: "Karnataka Cyber Cell",
              fir_ref: "KA-BLR-2026-1182",
              account_id: "UPI_ARR_M_107",
              role: "mule",
              risk_score: 88.4,
              inflow: 450000,
              outflow: 0,
            },
          ],
          combined_inflow: 2000000,
          confidence: "HIGH",
        },
      ],
      bridge_accounts: [],
      graph_nodes: [],
      graph_edges: [],
      advisory: {
        advisory_id: "KTY-JIA-2026-TEST0001",
        generated_at_utc: "2026-12-02T05:00:00Z",
        generated_at_ist: "2 Dec 2026, 10:30 IST",
        prepared_by: "Inspector Rao",
        classification: "SYNTHETIC DEMO DATA — INTER-STATE COORDINATION",
        participating_states: [
          "Telangana Cyber Cell (TS-CYB-2026-0419)",
          "Karnataka Cyber Cell (KA-BLR-2026-1182)",
        ],
        summary_headline: "CONFIRMED INTER-STATE SYNDICATE LINK: 1 shared token",
        total_combined_volume: 3600000,
        total_linked_exposure: 2000000,
        total_combined_recoverable: 1750000,
        linked_state_cases: [
          {
            preset_id: "demo_case",
            case_id: "case-tg-1",
            case_name: "Operation Golden Hour",
            state_code: "TG",
            state_name: "Telangana Cyber Cell",
            city: "Hyderabad",
            fir_ref: "TS-CYB-2026-0419",
            num_accounts: 13,
            num_transactions: 14,
            total_volume: 3100000,
            recoverable_amount: 1300000,
            bridge_account_ids: ["A1 (mule, risk 96.1)"],
            linked_peer_states: ["KA"],
          },
          {
            preset_id: "upi_digital_arrest",
            case_id: "case-ka-1",
            case_name: "UPI Digital Arrest",
            state_code: "KA",
            state_name: "Karnataka Cyber Cell",
            city: "Bengaluru",
            fir_ref: "KA-BLR-2026-1182",
            num_accounts: 3,
            num_transactions: 2,
            total_volume: 500000,
            recoverable_amount: 450000,
            bridge_account_ids: ["UPI_ARR_M_107 (mule, risk 88.4)"],
            linked_peer_states: ["TG"],
          },
        ],
        cross_state_links: [
          {
            match_id: "NXM-001",
            identifier_type: "phone",
            token_preview: "sha256:aaaaaaaaaaaa…",
            display_value: "+91-9849011223 (******1223)",
            confidence: "HIGH",
            states_chain: "Telangana Cyber Cell [TS-CYB-2026-0419] ↔ Karnataka Cyber Cell [KA-BLR-2026-1182]",
            accounts_chain: ["TG:A1 (mule)", "KA:UPI_ARR_M_107 (mule)"],
            combined_inflow: 2000000,
          },
        ],
        key_findings: ["[HIGH] Shared PHONE links TG:A1, KA:UPI_ARR_M_107"],
        recommended_actions: ["Coordinate simultaneous BNSS Section 106 freeze."],
        advisory_hash: "b".repeat(64),
        markdown_text: "# KAUTILYA NEXUS",
      },
    });

    render(<NexusPanel role="investigator" actorName="Inspector Rao" />);

    await waitFor(() => {
      expect(screen.getByTestId("nexus-kpi-matches")).toHaveTextContent("1");
    });

    expect(screen.getByTestId("nexus-kpi-states")).toHaveTextContent("2");
    expect(screen.getByTestId("nexus-kpi-bridges")).toHaveTextContent("2");
    expect(screen.getByTestId("nexus-matches-table")).toHaveTextContent("NXM-001");
    expect(screen.getByTestId("nexus-advisory-card")).toHaveTextContent(
      "KTY-JIA-2026-TEST0001"
    );
    expect(screen.getByTestId("nexus-advisory-states-table")).toHaveTextContent(
      "TS-CYB-2026-0419"
    );
    expect(screen.getByTestId("nexus-advisory-states-table")).toHaveTextContent(
      "KA-BLR-2026-1182"
    );
  });
});
