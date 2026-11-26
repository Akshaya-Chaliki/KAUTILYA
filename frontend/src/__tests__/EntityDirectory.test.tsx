import { describe, expect, it } from "vitest";
import {
  formatIstTimestamp,
  formatPlainAlertExplanation,
  formatUtrRef,
  getEntityDisplay,
  resolveCopilotQueryAliases,
} from "../utils/entityDirectory";
import type { AlertItem } from "../api/types";

describe("entityDirectory display layer & Viewer PII masking", () => {
  it("maps all 13 demo nodes cleanly for supervisor role", () => {
    const z = getEntityDisplay("Z", "supervisor");
    expect(z.displayName).toBe("Bluepeak Enterprises");
    expect(z.idTag).toBe("Z");
    expect(z.secondaryLine).toBe("Bharat Nagarik Bank · XXXX3190");
    expect(z.ifscCode).toBe("BNGB0001781");

    const a1 = getEntityDisplay("A1", "supervisor");
    expect(a1.displayName).toBe("Rohit K. Yadav");
    expect(a1.secondaryLine).toBe("Pragati Small Finance Bank · XXXX5527");

    const v1 = getEntityDisplay("V1", "supervisor");
    expect(v1.displayName).toBe("Rakesh Menon");
    expect(v1.maskedAccount).toBe("XXXX4821");

    const off = getEntityDisplay("OFFRAMP", "supervisor");
    expect(off.displayName).toBe("CoinHaven Exchange");
    expect(off.walletAddress).toBe("0x7a3f...c91e");
  });

  it("masks names to initials and hides sensitive PII for viewer role", () => {
    const a1Viewer = getEntityDisplay("A1", "viewer");
    expect(a1Viewer.displayName).toBe("R. K. Y.");
    expect(a1Viewer.idTag).toBe("**");
    expect(a1Viewer.secondaryLine).toContain("XXXX5527");
    expect(a1Viewer.city).toBeNull();
    expect(a1Viewer.upiHandle).toBe("ro****@psfb");

    const zViewer = getEntityDisplay("Z", "viewer");
    expect(zViewer.displayName).toBe("B. E.");
    expect(zViewer.secondaryLine).toContain("XXXX3190");
  });

  it("resolves friendly Copilot entity names back to canonical node IDs without changing ID queries", () => {
    expect(
      resolveCopilotQueryAliases("Who sent money to Bluepeak Enterprises in 24 hours?")
    ).toBe("Who sent money to Z in 24 hours?");

    expect(resolveCopilotQueryAliases("Who sent money to Z in 24 hours?")).toBe(
      "Who sent money to Z in 24 hours?"
    );

    expect(
      resolveCopilotQueryAliases("Accounts connected to Rohit K. Yadav")
    ).toBe("Accounts connected to A1");
  });

  it("formats IST timestamps, UTR references, and plain-English alert explanations", () => {
    expect(formatIstTimestamp("2024-01-15T10:05:00")).toBe(
      "15 Jan 2024, 10:05 IST"
    );
    expect(formatIstTimestamp("2026-11-26T06:40:00Z")).toBe(
      "26 Nov 2026, 12:10 IST"
    );
    expect(formatIstTimestamp("2026-11-26T22:45:00+00:00")).toBe(
      "27 Nov 2026, 04:15 IST"
    );
    expect(
      formatUtrRef("T01", "UPI", "2024-01-15T10:05:00", "V1", "supervisor")
    ).toBe("UTR 20240115T01 · rakesh.menon@dunb");

    const sampleAlert: AlertItem = {
      account_id: "A1",
      risk_score: 96.1,
      rules: [],
      role: "mule",
      inflow: 1_550_000,
      outflow: 1_500_000,
      ptr: 0.968,
      dwell_minutes: 35,
      risk_level: "HIGH",
      alert_text: "HIGH RISK",
      shap_reasons: [],
    };
    const msg = formatPlainAlertExplanation(sampleAlert, "supervisor");
    expect(msg).toContain("Rohit K. Yadav");
    expect(msg).toContain("Pragati Small Finance Bank XXXX5527");
    expect(msg).toContain("₹15,50,000");
    expect(msg).toContain("35 minutes");
  });
});
