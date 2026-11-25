import type { GraphEdgeData, GraphNodeData, Role } from "../../api/types";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

export const CARD_WIDTH = 236;
export const CARD_HEIGHT = 108;

export interface RoleVisualStyle {
  tag: string;
  accent: string;
  border: string;
  badgeBg: string;
}

export function getRoleVisualStyle(
  data: GraphNodeData,
  isTopCollector: boolean
): RoleVisualStyle {
  if (isTopCollector) {
    return {
      tag: "TOP COLLECTOR",
      accent: "#2CE5BF",
      border: "#F1C40F",
      badgeBg: "#2A2411",
    };
  }
  switch (data.type) {
    case "victim":
      return {
        tag: "VICTIM",
        accent: "#38BDF8",
        border: "#1E3A5F",
        badgeBg: "#112238",
      };
    case "mule":
      return {
        tag: "RECIPIENT (MULE)",
        accent: "#F87171",
        border: "#5E2329",
        badgeBg: "#2D1518",
      };
    case "company":
      return {
        tag: "SHELL ENTITY",
        accent: "#FBBF24",
        border: "#5C4716",
        badgeBg: "#2A2110",
      };
    case "offramp":
      return {
        tag: data.crypto_offramp?.matched ? "CRYPTO OFF-RAMP" : "OFF-RAMP",
        accent: "#C084FC",
        border: "#582C7A",
        badgeBg: "#261638",
      };
    default:
      return {
        tag: "ACCOUNT",
        accent: "#94A3B8",
        border: "#2A364B",
        badgeBg: "#1A2232",
      };
  }
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

/**
 * Generate an air-gapped inline SVG card matching the dark forensic graph aesthetic.
 * Every numeric figure comes directly from backend GraphNodeData.
 */
export function buildNodeCardDataUri(
  data: GraphNodeData,
  role: Role,
  isTopCollector: boolean,
  isSelected: boolean
): string {
  const style = getRoleVisualStyle(data, isTopCollector);
  const accountLabel = maskAccountId(data.id, role);
  const titleText = isTopCollector ? `★ ${accountLabel}` : accountLabel;

  let badgeText = `RISK ${formatScore(data.risk_score)}`;
  if (isTopCollector) {
    badgeText = "COLLECTOR #1";
  } else if (data.crypto_offramp?.matched) {
    badgeText = data.crypto_offramp.risk_level || "VASP MATCH";
  } else if (data.type === "victim") {
    badgeText = "SOURCE";
  }

  let subtitleText = `In ${formatINR(data.inflow)} · Out ${formatINR(data.outflow)}`;
  if (data.type === "victim") {
    subtitleText = `Victim Outflow ${formatINR(data.outflow)}`;
  } else if (data.crypto_offramp?.matched && data.crypto_offramp.exchange_name) {
    subtitleText = truncateText(data.crypto_offramp.exchange_name, 30);
  }

  const balanceVal =
    typeof data.balance === "number" ? formatINR(data.balance) : "—";
  const footerLeft =
    data.type === "victim"
      ? `Net: ${balanceVal}`
      : `Balance: ${balanceVal}`;

  let footerRight = `PTR ${formatPtr(data.ptr ?? 0)}`;
  let footerRightColor = "#FBBF24";

  if (data.crypto_offramp?.matched) {
    footerRight = truncateText(
      data.crypto_offramp.asset || "Digital Asset",
      18
    );
    footerRightColor = "#C084FC";
  } else if (data.type === "victim") {
    footerRight = "Alert Origin";
    footerRightColor = "#38BDF8";
  } else if (typeof data.dwell_minutes === "number" && data.dwell_minutes <= 60) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · ${data.dwell_minutes}m`;
    footerRightColor = "#F87171";
  } else if (isTopCollector) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · Sink`;
    footerRightColor = "#2CE5BF";
  }

  const borderColor = isSelected ? "#FFFFFF" : style.border;
  const strokeWidth = isSelected || isTopCollector ? 2 : 1.25;
  const badgeWidth = Math.max(66, Math.min(108, badgeText.length * 6.4 + 16));
  const badgeX = CARD_WIDTH - badgeWidth - 12;

  const hasLeftPort = data.type !== "victim";
  const hasRightPort = data.type !== "offramp";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  <rect x="1" y="1" width="${CARD_WIDTH - 2}" height="${CARD_HEIGHT - 2}" rx="8" fill="#131822" stroke="${borderColor}" stroke-width="${strokeWidth}"/>
  <text x="14" y="21" fill="${style.accent}" font-family="system-ui, -apple-system, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.7">${escapeXml(style.tag)}</text>
  <rect x="${badgeX}" y="10" width="${badgeWidth}" height="16" rx="4" fill="${style.badgeBg}" stroke="${style.border}" stroke-width="0.7"/>
  <text x="${badgeX + badgeWidth / 2}" y="21" text-anchor="middle" fill="${style.accent}" font-family="ui-monospace, monospace" font-size="8.8" font-weight="700">${escapeXml(badgeText)}</text>
  <text x="14" y="45" fill="#F8FAFC" font-family="ui-monospace, monospace" font-size="14.5" font-weight="700">${escapeXml(truncateText(titleText, 20))}</text>
  <text x="14" y="62" fill="#94A3B8" font-family="system-ui, -apple-system, sans-serif" font-size="10.5">${escapeXml(truncateText(subtitleText, 33))}</text>
  <line x1="12" y1="74" x2="${CARD_WIDTH - 12}" y2="74" stroke="#1E293B" stroke-width="1"/>
  <text x="14" y="93" fill="#CBD5E1" font-family="ui-monospace, monospace" font-size="10.5">${escapeXml(truncateText(footerLeft, 20))}</text>
  <text x="${CARD_WIDTH - 14}" y="93" text-anchor="end" fill="${footerRightColor}" font-family="ui-monospace, monospace" font-size="10" font-weight="600">${escapeXml(truncateText(footerRight, 20))}</text>
  ${hasLeftPort ? `<circle cx="3" cy="${CARD_HEIGHT / 2}" r="3.5" fill="#94A3B8" stroke="#090D14" stroke-width="1.5"/>` : ""}
  ${hasRightPort ? `<circle cx="${CARD_WIDTH - 3}" cy="${CARD_HEIGHT / 2}" r="3.5" fill="#94A3B8" stroke="#090D14" stroke-width="1.5"/>` : ""}
</svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const TIER_ORDER: Record<string, number> = {
  victim: 0,
  mule: 1,
  company: 2,
  control: 3,
  offramp: 4,
};

/**
 * Deterministic left-to-right layering layout matching AML tier progression:
 * Victims -> Layer 1 Mules -> Shell Entities -> Collector -> Off-Ramps.
 */
export function computeLayeredPositions(
  nodes: { data: GraphNodeData }[],
  edges: { data: GraphEdgeData }[],
  topCollector: string
): Record<string, { x: number; y: number }> {
  const tierBuckets = new Map<number, GraphNodeData[]>();

  for (const n of nodes) {
    let tier = TIER_ORDER[n.data.type] ?? 2;
    if (n.data.id === topCollector || n.data.is_top_collector) {
      tier = 3;
    }
    const list = tierBuckets.get(tier) ?? [];
    list.push(n.data);
    tierBuckets.set(tier, list);
  }

  // Fallback check: if everything landed in one bucket, keep source ordering
  const xStep = 315;
  const yStep = 142;
  const maxTierCount = Math.max(
    1,
    ...Array.from(tierBuckets.values()).map((b) => b.length)
  );
  const centerY = ((maxTierCount - 1) * yStep) / 2;

  const positions: Record<string, { x: number; y: number }> = {};
  for (const [tier, bucket] of Array.from(tierBuckets.entries()).sort(
    (a, b) => a[0] - b[0]
  )) {
    bucket.sort((a, b) => a.id.localeCompare(b.id));
    const totalHeight = (bucket.length - 1) * yStep;
    const startY = centerY - totalHeight / 2;
    bucket.forEach((node, idx) => {
      positions[node.id] = {
        x: tier * xStep + 140,
        y: startY + idx * yStep + 80,
      };
    });
  }

  // Keep edge parameter referenced in case future tie-breaking uses edge order
  void edges;
  return positions;
}
