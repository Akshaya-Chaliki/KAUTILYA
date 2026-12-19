import { describe, expect, it } from "vitest";
import {
  canApproveFreezes,
  maskAccountId,
  maskPhoneNumber,
  normalizeRole,
  shouldMaskPii,
} from "../utils/rbac";

describe("RBAC role gating and viewer masking", () => {
  it("treats missing or unknown roles as viewer (least privilege)", () => {
    expect(normalizeRole(undefined)).toBe("viewer");
    expect(normalizeRole(null)).toBe("viewer");
    expect(normalizeRole("admin")).toBe("admin");
    expect(canApproveFreezes("admin")).toBe(false);
    expect(shouldMaskPii("admin")).toBe(true);
    expect(normalizeRole("root")).toBe("viewer");
    expect(normalizeRole("SUPERVISOR")).toBe("supervisor");
    expect(normalizeRole("Investigator")).toBe("investigator");
  });

  it("allows freeze approval ONLY for supervisor", () => {
    expect(canApproveFreezes("supervisor")).toBe(true);
    expect(canApproveFreezes("investigator")).toBe(false);
    expect(canApproveFreezes("viewer")).toBe(false);
    expect(canApproveFreezes("unknown")).toBe(false);
    expect(canApproveFreezes(null)).toBe(false);
  });

  it("masks account IDs to last 4 digits only for viewer and unknown roles", () => {
    expect(shouldMaskPii("viewer")).toBe(true);
    expect(shouldMaskPii("investigator")).toBe(false);
    expect(shouldMaskPii("supervisor")).toBe(false);

    expect(maskAccountId("1234567890", "viewer")).toBe("******7890");
    expect(maskAccountId("1234567890", "unknown")).toBe("******7890");
    expect(maskAccountId("ABCDE", "viewer")).toBe("*BCDE");
    expect(maskAccountId("A1", "viewer")).toBe("**");

    expect(maskAccountId("1234567890", "investigator")).toBe("1234567890");
    expect(maskAccountId("1234567890", "supervisor")).toBe("1234567890");
  });

  it("masks phone numbers for viewer", () => {
    expect(maskPhoneNumber("+919876543210", "viewer")).toBe("*********3210");
    expect(maskPhoneNumber("+919876543210", "supervisor")).toBe("+919876543210");
    expect(maskPhoneNumber(null, "viewer")).toBeNull();
  });
});
