import type { GraphEdgeData, GraphNodeData, Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";

export const CARD_WIDTH = 120;
export const CARD_HEIGHT = 40;
export const LANE_X_STEP = 200;
export const LANE_X_START = 100;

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
  0: "Victims",
  1: "Mules",
  2: "Shell firms",
  3: "Collector",
  4: "Off-ramp",
};

function token(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    fallback
  );
}

/** Left-edge colour carries risk, using the same bands as the alert queue. */
export function getRoleVisualStyle(
  data: GraphNodeData,
  isTopCollector: boolean
): RoleVisualStyle {
  const critical = token("--critical-text", "#C4262E");
  const high = token("--high-text", "#9A5006");
  const neutral = token("--hairline-strong", "#8A8FAE");
  const surface = token("--surface", "#FFFFFF");

  const isCritical =
    isTopCollector ||
    Boolean(data.crypto_offramp?.matched) ||
    (data.type !== "victim" && (data.risk_level === "HIGH" || (!data.risk_level && data.risk_score >= 50)));
  const isHigh = data.type !== "victim" && (data.risk_level === "MEDIUM" || (!data.risk_level && data.risk_score >= 30));
  const accent = isCritical ? critical : isHigh ? high : neutral;
  const tag = isTopCollector ? "Collector" : data.type;

  return { tag, accent, border: accent, badgeBg: surface };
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

/** Offline inline-SVG node pill: name, then ID and rupees held. */
export function buildNodeCardDataUri(
  data: GraphNodeData,
  role: Role,
  isTopCollector: boolean
): string {
  const style = getRoleVisualStyle(data, isTopCollector);
  const entity = getEntityDisplay(data.id, role);
  const surface = token("--surface", "#FFFFFF");
  const hairline = token("--hairline-strong", "#8A8FAE");
  const ink = token("--ink", "#14162B");
  const muted = token("--ink-muted", "#5B5F7A");
  const font = "system-ui, -apple-system, sans-serif";

  const name = truncateText(entity.displayName, 17);
  const held =
    typeof data.balance === "number" ? formatINR(data.balance) : "—";
  const idLine = truncateText(entity.idTag, 8);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  <title>${escapeXml(style.tag)}: ${escapeXml(entity.displayName)} (${escapeXml(entity.idTag)})</title>
  <clipPath id="c"><rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="6"/></clipPath>
  <g clip-path="url(#c)">
    <rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${surface}"/>
    <rect width="4" height="${CARD_HEIGHT}" fill="${style.accent}"/>
  </g>
  <rect x="0.5" y="0.5" width="${CARD_WIDTH - 1}" height="${CARD_HEIGHT - 1}" rx="6" fill="none" stroke="${hairline}"/>
  <text x="10" y="17" fill="${ink}" font-family="${font}" font-size="11" font-weight="600">${escapeXml(name)}</text>
  <text x="10" y="31" fill="${muted}" font-family="${font}" font-size="10">${escapeXml(idLine)}</text>
  <text x="${CARD_WIDTH - 8}" y="31" text-anchor="end" fill="${ink}" font-family="${font}" font-size="10">${escapeXml(held)}</text>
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
    if (n.data.type !== "offramp" && (n.data.id === topCollector || n.data.is_top_collector)) {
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
    if (n.data.type !== "offramp" && (n.data.id === topCollector || n.data.is_top_collector)) {
      tier = 3;
    }
    const list = tierBuckets.get(tier) ?? [];
    list.push(n.data);
    tierBuckets.set(tier, list);
  }

  const xStep = LANE_X_STEP;
  const yStep = 64;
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
          x: tier * xStep + LANE_X_START,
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
          x: tier * xStep + LANE_X_START,
          y: desiredYs[idx],
        };
      });
    }
  }

  return positions;
}
