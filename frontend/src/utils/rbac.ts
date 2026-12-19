import type { Role } from "../api/types";

const VALID_ROLES: ReadonlySet<string> = new Set([
  "viewer",
  "investigator",
  "supervisor",
  "admin",
]);

/**
 * Unknown or missing roles default to "viewer" (least privilege),
 * matching backend/kautilya/api/roles.py.
 */
export function normalizeRole(role?: string | null): Role {
  if (!role) {
    return "viewer";
  }
  const lowered = role.trim().toLowerCase();
  return VALID_ROLES.has(lowered) ? (lowered as Role) : "viewer";
}

export function canApproveFreezes(role?: string | null): boolean {
  return normalizeRole(role) === "supervisor";
}

export function shouldMaskPii(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === "viewer" || normalized === "admin";
}

/**
 * Mask an account ID for viewer roles: show only last 4 chars
 * (all '*' when length <= 4), matching backend mask_account().
 */
export function maskAccountId(
  accountId: string,
  role?: string | null
): string {
  if (!shouldMaskPii(role)) {
    return accountId;
  }
  if (accountId.length <= 4) {
    return "*".repeat(accountId.length);
  }
  return "*".repeat(accountId.length - 4) + accountId.slice(-4);
}

export function maskPhoneNumber(
  phone: string | null | undefined,
  role?: string | null
): string | null | undefined {
  if (phone == null) {
    return phone;
  }
  if (!shouldMaskPii(role)) {
    return phone;
  }
  if (phone.length <= 4) {
    return "*".repeat(phone.length);
  }
  return "*".repeat(phone.length - 4) + phone.slice(-4);
}
