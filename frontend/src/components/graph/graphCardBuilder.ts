import type { GraphEdgeData, GraphNodeData, Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";

export const CARD_WIDTH = 248;
export const CARD_HEIGHT = 110;

export interface RoleVisualStyle {
  tag: string;
  accent: string;
  border: string;
  badgeBg: string;
}

export interface StageColumnInfo {
  tier: number;
  label: string;
  count: number;
}

const STAGE_TITLES: Record<number, string> = {
  0: "Stage 1 · Victims",
  1: "Stage 2 · Layer-1 Mules",
  2: "Stage 3 · Shell Entities",
  3: "Stage 4 · Suspected Collector",
  4: "Stage 5 · Off-Ramp",
};

export function getRoleVisualStyle(
  data: GraphNodeData,
  isTopCollector: boolean
): RoleVisualStyle {
  if (isTopCollector) {
    return {
      tag: "SUSPECTED COLLECTOR",
      accent: "#67E8F9",
      border: "#EF4444",
      badgeBg: "#2B0C14",
    };
  }
  switch (data.type) {
    case "victim":
      return {
        tag: "VICTIM",
        accent: "#CBD5E1",
        border: "#475569",
        badgeBg: "#131C2B",
      };
    case "mule":
      return {
        tag: "RECIPIENT (MULE)",
        accent: "#FCA5A5",
        border: "#DC2626",
        badgeBg: "#260B12",
      };
    case "company":
      return {
        tag: "SHELL ENTITY",
        accent: "#FCD34D",
        border: "#D97706",
        badgeBg: "#251A09",
      };
    case "offramp":
      return {
        tag: data.crypto_offramp?.matched ? "CRYPTO OFF-RAMP" : "OFF-RAMP",
        accent: "#FCA5A5",
        border: "#E11D48",
        badgeBg: "#280B13",
      };
    default:
      return {
        tag: "ACCOUNT",
        accent: "#94A3B8",
        border: "#334155",
        badgeBg: "#151C2B",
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
 * Generate an air-gapped inline SVG card matching the tactical obsidian + cyan + semantic risk aesthetic.
 */
export function buildNodeCardDataUri(
  data: GraphNodeData,
  role: Role,
  isTopCollector: boolean,
  isSelected: boolean
): string {
  const style = getRoleVisualStyle(data, isTopCollector);
  const entity = getEntityDisplay(data.id, role);
  const titleBase =
    entity.displayName !== entity.idTag
      ? `${entity.displayName} (${entity.idTag})`
      : entity.idTag;
  const titleText = isTopCollector ? `★ ${titleBase}` : titleBase;

  let badgeText = `RISK ${formatScore(data.risk_score)}`;
  if (isTopCollector) {
    badgeText = "PRIMARY HUB";
  } else if (data.crypto_offramp?.matched) {
    badgeText = data.crypto_offramp.risk_level || "VASP MATCH";
  } else if (data.type === "victim") {
    badgeText = "ORIGIN";
  }

  let subtitleText =
    entity.secondaryLine ??
    `In ${formatINR(data.inflow)} · Out ${formatINR(data.outflow)}`;
  if (!entity.secondaryLine && data.type === "victim") {
    subtitleText = `Outflow ${formatINR(data.outflow)}`;
  } else if (
    data.crypto_offramp?.matched &&
    !entity.secondaryLine &&
    data.crypto_offramp.exchange_name
  ) {
    subtitleText = truncateText(data.crypto_offramp.exchange_name, 32);
  }

  const balanceVal =
    typeof data.balance === "number" ? formatINR(data.balance) : "—";
  const footerLeft =
    data.type === "victim"
      ? `Net: ${balanceVal}`
      : `Held: ${balanceVal}`;

  let footerRight = `PTR ${formatPtr(data.ptr ?? 0)}`;
  let footerRightColor = "#CBD5E1";

  if (data.crypto_offramp?.matched) {
    footerRight = truncateText(
      data.crypto_offramp.asset || "Digital Asset",
      18
    );
    footerRightColor = "#FCA5A5";
  } else if (data.type === "victim") {
    footerRight = "Complaint Origin";
    footerRightColor = "#94A3B8";
  } else if (typeof data.dwell_minutes === "number" && data.dwell_minutes <= 60) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · ${data.dwell_minutes}m`;
    footerRightColor = "#FCA5A5";
  } else if (isTopCollector) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · Sink`;
    footerRightColor = "#67E8F9";
  }

  const borderColor = isSelected ? "#22D3EE" : style.border;
  const strokeWidth = isSelected || isTopCollector ? 2.2 : 1.3;
  const badgeWidth = Math.max(66, Math.min(112, badgeText.length * 6.4 + 16));
  const badgeX = CARD_WIDTH - badgeWidth - 12;

  const hasLeftPort = data.type !== "victim";
  const hasRightPort = data.type !== "offramp";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  <rect x="1" y="1" width="${CARD_WIDTH - 2}" height="${CARD_HEIGHT - 2}" rx="10" fill="#0B111E" stroke="${borderColor}" stroke-width="${strokeWidth}"/>
  <rect x="2" y="2" width="${CARD_WIDTH - 4}" height="3" rx="1.5" fill="${isSelected ? "#22D3EE" : isTopCollector ? "#EF4444" : style.border}" opacity="0.95"/>
  <text x="14" y="23" fill="${style.accent}" font-family="system-ui, -apple-system, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.7">${escapeXml(style.tag)}</text>
  <rect x="${badgeX}" y="11" width="${badgeWidth}" height="16" rx="5" fill="${style.badgeBg}" stroke="${style.border}" stroke-width="0.75"/>
  <text x="${badgeX + badgeWidth / 2}" y="22" text-anchor="middle" fill="${isTopCollector ? "#FCA5A5" : style.accent}" font-family="ui-monospace, monospace" font-size="8.8" font-weight="700">${escapeXml(badgeText)}</text>
  <text x="14" y="47" fill="#F1F5F9" font-family="system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="700">${escapeXml(truncateText(titleText, 24))}</text>
  <text x="14" y="64" fill="#8A9BB3" font-family="system-ui, -apple-system, sans-serif" font-size="10.5">${escapeXml(truncateText(subtitleText, 35))}</text>
  <line x1="12" y1="76" x2="${CARD_WIDTH - 12}" y2="76" stroke="#1E293B" stroke-width="1"/>
  <text x="14" y="95" fill="#E2E8F0" font-family="ui-monospace, monospace" font-size="10.5">${escapeXml(truncateText(footerLeft, 20))}</text>
  <text x="${CARD_WIDTH - 14}" y="95" text-anchor="end" fill="${footerRightColor}" font-family="ui-monospace, monospace" font-size="10" font-weight="600">${escapeXml(truncateText(footerRight, 20))}</text>
  ${hasLeftPort ? `<circle cx="3" cy="${CARD_HEIGHT / 2}" r="4" fill="#CBD5E1" stroke="#080C14" stroke-width="1.5"/>` : ""}
  ${hasRightPort ? `<circle cx="${CARD_WIDTH - 3}" cy="${CARD_HEIGHT / 2}" r="4" fill="#22D3EE" stroke="#080C14" stroke-width="1.5"/>` : ""}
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

export function getStageSummary(
  nodes: { data: GraphNodeData }[],
  topCollector: string
): StageColumnInfo[] {
  const counts = new Map<number, number>();
  for (const n of nodes) {
    let tier = TIER_ORDER[n.data.type] ?? 2;
    if (n.data.id === topCollector || n.data.is_top_collector) {
      tier = 3;
    }
    counts.set(tier, (counts.get(tier) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([tier, count]) => ({
      tier,
      label: STAGE_TITLES[tier] ?? `Stage ${tier + 1}`,
      count,
    }));
}

/**
 * Compute neat left-to-right tiered coordinates with neighbor-barycenter alignment
 * so multi-stage fraud flows minimize edge crossings and align spine nodes cleanly.
 */
export function computeLayeredPositions(
  nodes: { data: GraphNodeData }[],
  edges: { data: GraphEdgeData }[],
  topCollector: string
): Record<string, { x: number; y: number }> {
  const tierBuckets = new Map<number, GraphNodeData[]>();
  const incomingByNode = new Map<string, string[]>();

  for (const e of edges) {
    const preds = incomingByNode.get(e.data.target) ?? [];
    preds.push(e.data.source);
    incomingByNode.set(e.data.target, preds);
  }

  for (const n of nodes) {
    let tier = TIER_ORDER[n.data.type] ?? 2;
    if (n.data.id === topCollector || n.data.is_top_collector) {
      tier = 3;
    }
    const list = tierBuckets.get(tier) ?? [];
    list.push(n.data);
    tierBuckets.set(tier, list);
  }

  const xStep = 360;
  const yStep = 148;
  const maxTierCount = Math.max(
    1,
    ...Array.from(tierBuckets.values()).map((b) => b.length)
  );
  const canvasCenterY = ((maxTierCount - 1) * yStep) / 2 + 85;

  const positions: Record<string, { x: number; y: number }> = {};
  const sortedTiers = Array.from(tierBuckets.entries()).sort(
    (a, b) => a[0] - b[0]
  );

  for (const [tier, bucket] of sortedTiers) {
    bucket.sort((a, b) => {
      const predsA = (incomingByNode.get(a.id) ?? []).filter(
        (id) => positions[id] !== undefined
      );
      const predsB = (incomingByNode.get(b.id) ?? []).filter(
        (id) => positions[id] !== undefined
      );
      if (predsA.length > 0 && predsB.length > 0) {
        const avgA =
          predsA.reduce((acc, id) => acc + positions[id].y, 0) / predsA.length;
        const avgB =
          predsB.reduce((acc, id) => acc + positions[id].y, 0) / predsB.length;
        if (Math.abs(avgA - avgB) > 1) {
          return avgA - avgB;
        }
      }
      return a.id.localeCompare(b.id);
    });

    const totalHeight = (bucket.length - 1) * yStep;
    const defaultStartY = canvasCenterY - totalHeight / 2;

    if (tier === 0 || bucket.length >= maxTierCount) {
      bucket.forEach((node, idx) => {
        positions[node.id] = {
          x: tier * xStep + 150,
          y: defaultStartY + idx * yStep,
        };
      });
    } else {
      const desiredYs = bucket.map((node, idx) => {
        const preds = (incomingByNode.get(node.id) ?? []).filter(
          (id) => positions[id] !== undefined
        );
        if (preds.length > 0) {
          return (
            preds.reduce((acc, id) => acc + positions[id].y, 0) / preds.length
          );
        }
        return defaultStartY + idx * yStep;
      });

      for (let i = 1; i < desiredYs.length; i += 1) {
        if (desiredYs[i] - desiredYs[i - 1] < yStep) {
          desiredYs[i] = desiredYs[i - 1] + yStep;
        }
      }

      bucket.forEach((node, idx) => {
        positions[node.id] = {
          x: tier * xStep + 150,
          y: desiredYs[idx],
        };
      });
    }
  }

  return positions;
}
