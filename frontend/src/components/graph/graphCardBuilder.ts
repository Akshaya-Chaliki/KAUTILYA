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
  const cs =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const tok = (name: string, fallback: string) =>
    cs?.getPropertyValue(name).trim() || fallback;

  const criticalText = tok("--critical-text", "#A3202F");
  const criticalSoft = tok("--critical-soft", "#FDE8EA");
  const criticalBar = tok("--accent-coral", criticalText);
  const highText = tok("--high-text", "#7A4B00");
  const highSoft = tok("--high-soft", "#FBF0DC");
  const infoText = tok("--info-text", "#2F4A9E");
  const infoSoft = tok("--info-soft", "#E8EEFC");
  const mutedBg = tok("--surface-muted", "#F7F7F9");
  const textSecondary = tok("--text-secondary", "#565A66");
  const borderCol = tok("--border", "#E4E4EA");

  if (isTopCollector) {
    return {
      tag: "SUSPECTED COLLECTOR",
      accent: criticalText,
      border: criticalBar,
      badgeBg: criticalSoft,
    };
  }
  switch (data.type) {
    case "victim":
      return {
        tag: "VICTIM",
        accent: textSecondary,
        border: borderCol,
        badgeBg: mutedBg,
      };
    case "mule":
      return {
        tag: "RECIPIENT (MULE)",
        accent: criticalText,
        border: criticalBar,
        badgeBg: criticalSoft,
      };
    case "company":
      return {
        tag: "SHELL ENTITY",
        accent: highText,
        border: highText,
        badgeBg: highSoft,
      };
    case "offramp":
      return {
        tag: data.crypto_offramp?.matched ? "CRYPTO OFF-RAMP" : "OFF-RAMP",
        accent: criticalText,
        border: criticalBar,
        badgeBg: criticalSoft,
      };
    default:
      return {
        tag: "ACCOUNT",
        accent: infoText,
        border: infoText,
        badgeBg: infoSoft,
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

  const cs =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const tok = (name: string, fallback: string) =>
    cs?.getPropertyValue(name).trim() || fallback;

  const surface = tok("--surface", "#FFFFFF");
  const borderToken = tok("--border", "#E4E4EA");
  const textPrimary = tok("--text", "#16171B");
  const textSecondary = tok("--text-secondary", "#565A66");
  const linkColor = tok("--link", "#2F4A9E");
  const criticalText = tok("--critical-text", "#A3202F");
  const criticalBar = tok("--accent-coral", criticalText);

  let footerRight = `PTR ${formatPtr(data.ptr ?? 0)}`;
  let footerRightColor = textSecondary;

  if (data.crypto_offramp?.matched) {
    footerRight = truncateText(
      data.crypto_offramp.asset || "Digital Asset",
      18
    );
    footerRightColor = criticalText;
  } else if (data.type === "victim") {
    footerRight = "Complaint Origin";
    footerRightColor = textSecondary;
  } else if (typeof data.dwell_minutes === "number" && data.dwell_minutes <= 60) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · ${data.dwell_minutes}m`;
    footerRightColor = criticalText;
  } else if (isTopCollector) {
    footerRight = `PTR ${formatPtr(data.ptr ?? 0)} · Sink`;
    footerRightColor = linkColor;
  }

  const borderColor = isSelected ? linkColor : borderToken;
  const strokeWidth = isSelected ? 2.2 : 1.2;
  const topBarColor = isSelected
    ? linkColor
    : isTopCollector
      ? criticalBar
      : style.border;
  const badgeWidth = Math.max(70, Math.min(116, badgeText.length * 6.6 + 16));
  const badgeX = CARD_WIDTH - badgeWidth - 12;

  const hasLeftPort = data.type !== "victim";
  const hasRightPort = data.type !== "offramp";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  <rect x="1" y="1" width="${CARD_WIDTH - 2}" height="${CARD_HEIGHT - 2}" rx="12" fill="${surface}" stroke="${borderColor}" stroke-width="${strokeWidth}"/>
  <rect x="2" y="2" width="${CARD_WIDTH - 4}" height="4" rx="2" fill="${topBarColor}"/>
  <text x="14" y="24" fill="${style.accent}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="10" font-weight="700" letter-spacing="0.6">${escapeXml(style.tag)}</text>
  <rect x="${badgeX}" y="11" width="${badgeWidth}" height="17" rx="8.5" fill="${style.badgeBg}"/>
  <text x="${badgeX + badgeWidth / 2}" y="23" text-anchor="middle" fill="${isTopCollector ? criticalText : style.accent}" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700">${escapeXml(badgeText)}</text>
  <text x="14" y="48" fill="${textPrimary}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="700">${escapeXml(truncateText(titleText, 22))}</text>
  <text x="14" y="66" fill="${textSecondary}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="12">${escapeXml(truncateText(subtitleText, 30))}</text>
  <line x1="12" y1="77" x2="${CARD_WIDTH - 12}" y2="77" stroke="${borderToken}" stroke-width="1"/>
  <text x="14" y="96" fill="${textPrimary}" font-family="ui-monospace, monospace" font-size="12">${escapeXml(truncateText(footerLeft, 18))}</text>
  <text x="${CARD_WIDTH - 14}" y="96" text-anchor="end" fill="${footerRightColor}" font-family="ui-monospace, monospace" font-size="12" font-weight="600">${escapeXml(truncateText(footerRight, 18))}</text>
  ${hasLeftPort ? `<circle cx="3" cy="${CARD_HEIGHT / 2}" r="4" fill="${textSecondary}" stroke="${surface}" stroke-width="1.5"/>` : ""}
  ${hasRightPort ? `<circle cx="${CARD_WIDTH - 3}" cy="${CARD_HEIGHT / 2}" r="4" fill="${linkColor}" stroke="${surface}" stroke-width="1.5"/>` : ""}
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
