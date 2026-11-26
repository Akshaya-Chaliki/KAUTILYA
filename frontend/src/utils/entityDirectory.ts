import type { AlertItem, Role } from "../api/types";
import rawDirectory from "../data/entity_directory.json";
import { formatINR } from "./format";
import { maskAccountId, shouldMaskPii } from "./rbac";

export interface EntityDirectoryEntry {
  display_name: string;
  entity_type: string;
  bank_name: string | null;
  masked_account: string | null;
  ifsc_code: string | null;
  upi_handle?: string | null;
  wallet_address?: string | null;
  city: string | null;
  account_opened: string | null;
  kyc_status: string | null;
}

export interface EntityDisplayInfo {
  accountId: string;
  idTag: string;
  displayName: string;
  entityType: string | null;
  bankName: string | null;
  maskedAccount: string | null;
  secondaryLine: string | null;
  ifscCode: string | null;
  upiHandle: string | null;
  walletAddress: string | null;
  city: string | null;
  accountOpened: string | null;
  kycStatus: string | null;
  isDirectoryEntry: boolean;
}

const ENTITY_MAP: Record<string, EntityDirectoryEntry> = Object.fromEntries(
  Object.entries(rawDirectory).filter(([k]) => !k.startsWith("_"))
) as Record<string, EntityDirectoryEntry>;

export function maskInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => {
      const clean = part.replace(/[^A-Za-z0-9]/g, "");
      return clean ? `${clean[0].toUpperCase()}.` : "";
    })
    .filter(Boolean)
    .join(" ");
}

function maskUpi(handle: string | null | undefined): string | null {
  if (!handle) return null;
  const [user, domain] = handle.split("@");
  if (!domain) return "****";
  return `${user.slice(0, 2)}****@${domain}`;
}

export function getEntityRecord(accountId: string): EntityDirectoryEntry | null {
  return ENTITY_MAP[accountId] ?? null;
}

export function getEntityDisplay(
  accountId: string,
  role?: Role | null
): EntityDisplayInfo {
  const entry = getEntityRecord(accountId);
  const idTag = maskAccountId(accountId, role);
  const viewer = shouldMaskPii(role);

  if (!entry) {
    return {
      accountId,
      idTag,
      displayName: idTag,
      entityType: null,
      bankName: null,
      maskedAccount: null,
      secondaryLine: null,
      ifscCode: null,
      upiHandle: null,
      walletAddress: null,
      city: null,
      accountOpened: null,
      kycStatus: null,
      isDirectoryEntry: false,
    };
  }

  const displayName = viewer ? maskInitials(entry.display_name) : entry.display_name;
  const secondaryLine = entry.bank_name
    ? `${entry.bank_name} · ${entry.masked_account ?? idTag}`
    : entry.wallet_address
      ? `${entry.entity_type} · ${entry.wallet_address}`
      : entry.entity_type;

  return {
    accountId,
    idTag,
    displayName,
    entityType: entry.entity_type,
    bankName: entry.bank_name,
    maskedAccount: entry.masked_account,
    secondaryLine,
    ifscCode: viewer && entry.ifsc_code ? `${entry.ifsc_code.slice(0, 4)}*******` : entry.ifsc_code,
    upiHandle: viewer ? maskUpi(entry.upi_handle) : entry.upi_handle ?? null,
    walletAddress: entry.wallet_address ?? null,
    city: viewer ? null : entry.city,
    accountOpened: entry.account_opened,
    kycStatus: entry.kyc_status,
    isDirectoryEntry: true,
  };
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatIstTimestamp(isoTs: string): string {
  if (!isoTs) return "—";
  const hasExplicitTz = /(Z|[+-]\d{2}:?\d{2})$/i.test(isoTs.trim());
  if (hasExplicitTz) {
    const parsedMs = Date.parse(isoTs);
    if (!Number.isNaN(parsedMs)) {
      const ist = new Date(parsedMs + 330 * 60 * 1000);
      const mon = MONTHS[ist.getUTCMonth()] ?? String(ist.getUTCMonth() + 1).padStart(2, "0");
      const hh = String(ist.getUTCHours()).padStart(2, "0");
      const mm = String(ist.getUTCMinutes()).padStart(2, "0");
      return `${ist.getUTCDate()} ${mon} ${ist.getUTCFullYear()}, ${hh}:${mm} IST`;
    }
  }
  const m = isoTs.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return `${isoTs} IST`;
  const monthIdx = Number(m[2]) - 1;
  const mon = MONTHS[monthIdx] ?? m[2];
  return `${Number(m[3])} ${mon} ${m[1]}, ${m[4]}:${m[5]} IST`;
}

export function formatUtrRef(
  txnId: string,
  channel: string,
  timestamp: string,
  fromAccount?: string,
  role?: Role | null
): string {
  const datePart = timestamp.slice(0, 10).replace(/-/g, "");
  const cleanChannel = (channel || "TXN").toUpperCase();
  const utrCode = `UTR ${datePart || "20240115"}${txnId.replace(/[^A-Z0-9]/gi, "")}`;
  if (cleanChannel === "UPI" && fromAccount) {
    const entity = getEntityDisplay(fromAccount, role);
    if (entity.upiHandle) {
      return `${utrCode} · ${entity.upiHandle}`;
    }
  }
  return `${cleanChannel} · ${utrCode}`;
}

export function formatPlainAlertExplanation(
  alert: AlertItem,
  role?: Role | null
): string {
  const info = getEntityDisplay(alert.account_id, role);
  const acctLabel = info.maskedAccount
    ? `${info.displayName} (${info.bankName ?? "Bank"} ${info.maskedAccount})`
    : info.displayName;
  const pct = (alert.ptr * 100).toFixed(1);
  const held = Math.max(0, alert.inflow - alert.outflow);

  if (alert.role === "offramp") {
    return `${acctLabel} received ${formatINR(alert.inflow)} in terminal transfers flagged as an external off-ramp exit.`;
  }
  if (alert.role === "victim") {
    return `${acctLabel} originated ${formatINR(alert.outflow)} in victim transfers to suspected mule accounts.`;
  }
  if (alert.role === "control") {
    return `${acctLabel} consolidated ${formatINR(alert.inflow)} across shell intermediaries and retains ${formatINR(held)} awaiting freeze.`;
  }
  if (alert.dwell_minutes !== null && alert.ptr >= 0.85) {
    return `Forwarded ${pct}% of ${formatINR(alert.inflow)} received into ${acctLabel} within ${alert.dwell_minutes} minutes, retaining only ${formatINR(held)}.`;
  }
  if (alert.inflow > 0) {
    return `${acctLabel} received ${formatINR(alert.inflow)} and forwarded ${formatINR(alert.outflow)} (${pct}% pass-through), holding ${formatINR(held)}.`;
  }
  return alert.alert_text;
}

/**
 * Resolve friendly entity directory names (e.g., "Bluepeak Enterprises") back
 * into canonical node IDs (e.g., "Z") before calling the untouched backend Copilot API.
 */
export function resolveCopilotQueryAliases(rawQuery: string): string {
  let resolved = rawQuery;
  // Longest display_name first to prevent partial substring collisions
  const pairs = Object.entries(ENTITY_MAP).sort(
    (a, b) => b[1].display_name.length - a[1].display_name.length
  );
  for (const [nodeId, entry] of pairs) {
    const escaped = entry.display_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "gi");
    resolved = resolved.replace(regex, nodeId);
  }
  return resolved;
}
