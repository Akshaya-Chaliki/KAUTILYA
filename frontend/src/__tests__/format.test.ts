import { describe, expect, it } from "vitest";
import {
  formatINR,
  formatPtr,
  formatScore,
  formatSharePercent,
} from "../utils/format";

describe("formatINR (Indian grouping integer rupees)", () => {
  it("formats demo recoverable amount 1300000 as ₹13,00,000", () => {
    expect(formatINR(1_300_000)).toBe("₹13,00,000");
  });

  it("formats victim outflow and multi-lakh / crore amounts accurately", () => {
    expect(formatINR(800_000)).toBe("₹8,00,000");
    expect(formatINR(3_100_000)).toBe("₹31,00,000");
    expect(formatINR(12_345_678)).toBe("₹1,23,45,678");
    expect(formatINR(50_000)).toBe("₹50,000");
    expect(formatINR(0)).toBe("₹0");
  });

  it("formats negative balances properly", () => {
    expect(formatINR(-800_000)).toBe("-₹8,00,000");
  });

  it("rejects floating-point rupee inputs to preserve money invariant", () => {
    expect(() => formatINR(1300.5)).toThrow(RangeError);
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
  });

  it("formats share percentages and risk/PTR decimals", () => {
    expect(formatSharePercent(0.4194)).toBe("41.9%");
    expect(formatScore(96.1)).toBe("96.1");
    expect(formatPtr(0.968)).toBe("0.968");
  });
});
