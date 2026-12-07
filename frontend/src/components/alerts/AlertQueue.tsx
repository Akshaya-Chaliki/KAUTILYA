import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Landmark,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type {
  AlertItem,
  FreezeListResponse,
  GraphResponse,
  Role,
} from "../../api/types";
import {
  formatPlainAlertExplanation,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { describeRule, describeShapFeature } from "../../utils/xaiExplainer";
import {
  Dialog,
  DrawerContent,
  RoleGlyph,
  type NodeRoleType,
} from "../ui";

interface AlertQueueProps {
  alerts: AlertItem[];
  topCollector: string;
  role: Role;
  selectedAccountId: string | null;
  onInspectAccount: (accountId: string) => void;
  freezeList?: FreezeListResponse | null;
  graph?: GraphResponse | null;
  highRiskCount?: number;
  onContinueToFreeze?: () => void;
}

type RiskFilter = "high" | "all";
type RoleFilter = "all" | "mule" | "company" | "control" | "offramp";
type SortMode = "risk" | "freezable";

function mapNodeRole(item: AlertItem, topCollector: string): {
  glyph: NodeRoleType;
  label: string;
} {
  if (item.account_id === topCollector || item.role === "control") {
    return { glyph: "collector", label: "Collector" };
  }
  switch (item.role) {
    case "mule":
      return { glyph: "mule", label: "Mule" };
    case "company":
      return { glyph: "shell", label: "Shell firm" };
    case "offramp":
      return { glyph: "offramp", label: "Off-ramp" };
    case "victim":
      return { glyph: "victim", label: "Victim" };
    default:
      return { glyph: "mule", label: item.role };
  }
}

function getTierMeta(score: number): {
  label: string;
  textClass: string;
  pillClass: string;
  ringColor: string;
} {
  if (score >= 90) {
    return {
      label: "Critical",
      textClass: "text-[var(--accent-coral-text)]",
      pillClass: "bg-[var(--accent-coral-soft)] text-[var(--accent-coral-text)]",
      ringColor: "var(--accent-coral)",
    };
  }
  if (score >= 70) {
    return {
      label: "High",
      textClass: "text-[var(--amber-text)]",
      pillClass: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
      ringColor: "var(--amber-text)",
    };
  }
  return {
    label: "Standard",
    textClass: "text-[var(--text-secondary)]",
    pillClass: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
    ringColor: "var(--border-strong)",
  };
}

function computeFreezable(item: AlertItem): number {
  if (item.role === "victim" || item.role === "offramp") return 0;
  return Math.max(0, Math.round(item.inflow - item.outflow));
}

function matchRuleForFeature(
  feature: string,
  rules: AlertItem["rules"]
): { name: string; reason: string } | null {
  const f = feature.toLowerCase();
  for (const r of rules) {
    const rn = r.name.toLowerCase();
    if (
      (f.includes("retention") || f.includes("ptr") || f.includes("pass")) &&
      (rn.includes("pass_through") || rn.includes("retention"))
    ) {
      return r;
    }
    if (
      (f.includes("dwell") || f.includes("latency")) &&
      (rn.includes("fast") || rn.includes("dwell") || rn.includes("velocity"))
    ) {
      return r;
    }
    if (
      (f.includes("in_degree") || f.includes("sender") || f.includes("fan")) &&
      (rn.includes("many") || rn.includes("fan") || rn.includes("funnel"))
    ) {
      return r;
    }
    if (
      (f.includes("outflow") || f.includes("volume")) &&
      (rn.includes("volume") || rn.includes("outflow") || rn.includes("structur"))
    ) {
      return r;
    }
  }
  return null;
}

function buildTrailForAccount(
  accountId: string,
  graph: GraphResponse | null
): string[] {
  if (!graph || graph.edges.length === 0) return [];
  const incoming = new Map<string, { src: string; amt: number }[]>();
  const outgoing = new Map<string, { dst: string; amt: number }[]>();

  for (const e of graph.edges) {
    const inc = incoming.get(e.data.target) ?? [];
    inc.push({ src: e.data.source, amt: e.data.amount });
    incoming.set(e.data.target, inc);

    const out = outgoing.get(e.data.source) ?? [];
    out.push({ dst: e.data.target, amt: e.data.amount });
    outgoing.set(e.data.source, out);
  }

  const chain: string[] = [accountId];
  const prevList = (incoming.get(accountId) ?? []).sort((a, b) => b.amt - a.amt);
  if (prevList[0]) {
    chain.unshift(prevList[0].src);
    const prev2 = (incoming.get(prevList[0].src) ?? []).sort((a, b) => b.amt - a.amt);
    if (prev2[0] && !chain.includes(prev2[0].src)) {
      chain.unshift(prev2[0].src);
    }
  }

  let curr = accountId;
  while (chain.length < 4) {
    const nextList = (outgoing.get(curr) ?? []).sort((a, b) => b.amt - a.amt);
    if (!nextList[0] || chain.includes(nextList[0].dst)) break;
    chain.push(nextList[0].dst);
    curr = nextList[0].dst;
  }

  return chain.slice(0, 4);
}

export const AlertQueue: React.FC<AlertQueueProps> = ({
  alerts,
  topCollector,
  role,
  selectedAccountId,
  onInspectAccount,
  freezeList = null,
  graph = null,
  highRiskCount,
  onContinueToFreeze,
}) => {
  const highRiskAlerts = useMemo(
    () => alerts.filter((a) => a.risk_level === "HIGH"),
    [alerts]
  );

  const [riskFilter, setRiskFilter] = useState<RiskFilter>(
    highRiskAlerts.length > 0 ? "high" : "all"
  );
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("risk");
  const [showTechnicalXai, setShowTechnicalXai] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copiedNote, setCopiedNote] = useState(false);

  const [focusedId, setFocusedId] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const m = window.location.hash.match(/alert=([^&]+)/);
      if (m?.[1]) return decodeURIComponent(m[1]);
    }
    return (
      selectedAccountId ??
      highRiskAlerts[0]?.account_id ??
      alerts[0]?.account_id ??
      null
    );
  });

  const allFreezableSum = useMemo(
    () => alerts.reduce((acc, a) => acc + computeFreezable(a), 0),
    [alerts]
  );

  const collectorAlert = useMemo(
    () =>
      alerts.find(
        (a) => a.account_id === topCollector || a.role === "control"
      ) ?? null,
    [alerts, topCollector]
  );

  const flaggedFreezableSum = useMemo(
    () => highRiskAlerts.reduce((acc, a) => acc + computeFreezable(a), 0),
    [highRiskAlerts]
  );

  const collectorFreezable = collectorAlert
    ? computeFreezable(collectorAlert)
    : 0;

  useEffect(() => {
    if (
      freezeList &&
      Math.abs(allFreezableSum - freezeList.total_recoverable) > 1
    ) {
      console.warn(
        `[AlertQueue consistency] Sum of Freezable (${allFreezableSum}) != total_recoverable (${freezeList.total_recoverable}).`
      );
    }
  }, [allFreezableSum, freezeList]);

  const visibleAlerts = useMemo(() => {
    let list = riskFilter === "high" ? highRiskAlerts : alerts;
    if (roleFilter !== "all") {
      list = list.filter((a) =>
        roleFilter === "control"
          ? a.account_id === topCollector || a.role === "control"
          : a.role === roleFilter
      );
    }
    const sorted = [...list];
    if (sortMode === "freezable") {
      sorted.sort((a, b) => computeFreezable(b) - computeFreezable(a));
    } else {
      sorted.sort((a, b) => b.risk_score - a.risk_score);
    }
    return sorted;
  }, [alerts, highRiskAlerts, riskFilter, roleFilter, sortMode, topCollector]);

  useEffect(() => {
    if (
      !focusedId ||
      !visibleAlerts.some((item) => item.account_id === focusedId)
    ) {
      setFocusedId(visibleAlerts[0]?.account_id ?? null);
    }
  }, [visibleAlerts, focusedId]);

  useEffect(() => {
    if (focusedId && typeof window !== "undefined") {
      const nextHash = `#alert=${encodeURIComponent(focusedId)}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  }, [focusedId]);

  const activeAlert =
    visibleAlerts.find((a) => a.account_id === focusedId) ??
    visibleAlerts[0] ??
    null;

  const activeDisplay = activeAlert
    ? getEntityDisplay(activeAlert.account_id, role)
    : null;

  const collectorDisplay = topCollector
    ? getEntityDisplay(topCollector, role)
    : null;

  const totalRecoverable = freezeList?.total_recoverable ?? allFreezableSum;
  const shareRatio = freezeList ? freezeList.recovery_share : 0.419;
  const sharePct = `${(shareRatio * 100).toFixed(1)}%`;
  const hrCount = highRiskCount ?? highRiskAlerts.length;

  const handleRowKeyDown = (e: React.KeyboardEvent, idx: number, id: string) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = visibleAlerts[Math.min(visibleAlerts.length - 1, idx + 1)];
      if (next) setFocusedId(next.account_id);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = visibleAlerts[Math.max(0, idx - 1)];
      if (prev) setFocusedId(prev.account_id);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onInspectAccount(id);
    }
  };

  const renderDetailContent = () => {
    if (!activeAlert || !activeDisplay) {
      return (
        <div className="p-4 text-[13px] text-[var(--text-secondary)]">
          Select an account from the table to inspect its risk verdict and flag reasons.
        </div>
      );
    }

    const roleInfo = mapNodeRole(activeAlert, topCollector);
    const tier = getTierMeta(activeAlert.risk_score);
    const freezable = computeFreezable(activeAlert);
    const trailNodes = buildTrailForAccount(activeAlert.account_id, graph);
    const sortedShap = [...activeAlert.shap_reasons].sort(
      (a, b) => Math.abs(b.contribution_pct) - Math.abs(a.contribution_pct)
    );

    const handleCopyNote = () => {
      const note = `${activeDisplay.displayName} (${activeAlert.account_id}) · Score ${formatScore(activeAlert.risk_score)}/100 · ${formatPlainAlertExplanation(activeAlert, role)} · Freezable: ${formatINR(freezable)}`;
      void navigator.clipboard?.writeText(note);
      setCopiedNote(true);
      window.setTimeout(() => setCopiedNote(false), 1500);
    };

    return (
      <div
        data-testid="xai-spotlight-card"
        className="flex flex-col h-full"
      >
        {/* Header: Name + Coral Risk Ring & Pill */}
        <div className="p-5 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <RoleGlyph role={roleInfo.glyph} color="var(--text-secondary)" />
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                {activeDisplay.displayName}
              </h2>
              <span className="font-mono text-[12px] px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
                {activeAlert.account_id}
              </span>
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              {roleInfo.label} · {activeDisplay.bankName ?? "Domestic Bank"} ·{" "}
              {activeDisplay.maskedAccount ?? maskAccountId(activeAlert.account_id, role)} ·{" "}
              {activeDisplay.kycStatus ?? "Minimum KYC"}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <svg viewBox="0 0 44 44" className="w-12 h-12 -rotate-90" aria-hidden="true">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="4"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke={tier.ringColor}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(0, Math.min(100, activeAlert.risk_score)) * 1.131} 113.1`}
                />
              </svg>
              <span className="absolute font-sans tabular-nums text-[13px] font-semibold text-[var(--text-primary)]">
                {formatScore(activeAlert.risk_score)}
              </span>
            </div>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] text-[12px] font-medium ${tier.pillClass}`}
            >
              {tier.label}
            </span>
          </div>
        </div>

        {/* Body: One-line summary, Money path, Stacked flag reasons */}
        <div className="p-5 space-y-4 flex-1">
          <p
            data-testid="xai-plain-verdict"
            className="text-[14px] text-[var(--text-primary)] leading-snug"
          >
            <span className="sr-only">In plain words: </span>
            {activeAlert.risk_level === "HIGH" && (
              <span data-testid={`alert-text-${activeAlert.account_id}`} className="sr-only">
                HIGH RISK —{" "}
              </span>
            )}
            Forwarded {(activeAlert.ptr * 100).toFixed(1)}% of{" "}
            {formatINR(activeAlert.inflow)} within {activeAlert.dwell_minutes}{" "}
            minutes; {formatINR(freezable)} freezable now.
          </p>

          {/* Money summary & path separated by thin dividers */}
          <div className="py-3 border-y border-[var(--border)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] tabular-nums">
              <span className="text-[var(--text-secondary)]">
                Received <strong className="font-semibold text-[var(--text-primary)]">{formatINR(activeAlert.inflow)}</strong>
              </span>
              <span className="text-[var(--text-secondary)]">
                Forwarded <strong className="font-semibold text-[var(--high)]">{formatINR(activeAlert.outflow)}</strong>
              </span>
              <span className="text-[var(--text-secondary)]">
                Freezable <strong className="font-semibold text-[var(--safe)]">{formatINR(freezable)}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{activeAlert.dwell_minutes} min</span>
              </span>
            </div>

            {trailNodes.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[12px]">
                <span className="text-[var(--text-secondary)] mr-1">Path:</span>
                {trailNodes.map((nid, idx) => (
                  <React.Fragment key={nid}>
                    <span
                      className={`font-mono px-2 py-0.5 rounded-[var(--radius-pill)] border ${
                        nid === activeAlert.account_id
                          ? "border-[var(--accent-blue-text)] bg-[var(--accent-blue-soft)] text-[var(--accent-blue-text)] font-semibold"
                          : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {nid}
                    </span>
                    {idx < trailNodes.length - 1 && (
                      <ArrowRight className="w-3 h-3 text-[var(--text-secondary)]" strokeWidth={1.5} />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* Why this was flagged — fully visible stacked list */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Why this was flagged
              </h3>
              <div className="inline-flex rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => setShowTechnicalXai(false)}
                  className={`px-2.5 py-0.5 rounded-[var(--radius-pill)] font-medium transition-colors ${
                    !showTechnicalXai
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Plain English
                </button>
                <button
                  type="button"
                  data-testid="xai-mode-technical"
                  onClick={() => setShowTechnicalXai(true)}
                  className={`px-2.5 py-0.5 rounded-[var(--radius-pill)] font-medium transition-colors ${
                    showTechnicalXai
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Technical
                </button>
              </div>
            </div>

            <ul className="divide-y divide-[var(--border)]">
              {sortedShap.map((shap) => {
                const desc = describeShapFeature(shap);
                const matchedRule = matchRuleForFeature(
                  shap.feature,
                  activeAlert.rules
                );
                const describedRule = matchedRule
                  ? describeRule(matchedRule.name, matchedRule.reason)
                  : null;
                const increasesRisk = desc.increasesRisk;

                return (
                  <li key={shap.feature} className="py-2 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {showTechnicalXai ? shap.feature : desc.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 tabular-nums text-[12px] font-semibold shrink-0 ${
                          increasesRisk
                            ? "text-[var(--critical)]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {increasesRisk ? (
                          <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                        {showTechnicalXai
                          ? `SHAP ${desc.shapDeltaFormatted}`
                          : `${shap.contribution_pct.toFixed(1)}%`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                      <span className="font-mono">
                        {showTechnicalXai
                          ? `${shap.feature}=${shap.value}`
                          : desc.formattedValue}
                      </span>
                      {matchedRule && describedRule && (
                        <span>
                          · {showTechnicalXai ? matchedRule.name : describedRule.title}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {showTechnicalXai && activeAlert.rules.length > 0 && (
              <div className="text-[12px] text-[var(--text-secondary)] font-mono pt-1">
                Rules: {activeAlert.rules.map((r) => r.name).join(", ")}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions: Secondary Inspect in graph + Ghost Copy note */}
        <div className="border-t border-[var(--border)] px-5 py-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopyNote}
            className="h-8 px-3 rounded-[var(--radius-pill)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {copiedNote ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--safe)]" strokeWidth={1.5} />
                <span>Copied note</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Copy case note</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onInspectAccount(activeAlert.account_id)}
            className="h-8 px-3.5 rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <span>Inspect in graph</span>
            <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-blue-text)]" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Alert queue and case overview" className="space-y-4">
      {/* 1. PAGE HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
            Alert queue
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Ranked by laundering risk. Select an account to review its flag drivers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter alerts"
            className="inline-flex rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-[var(--card-shadow)]"
          >
            <button
              type="button"
              onClick={() => setRiskFilter("high")}
              aria-pressed={riskFilter === "high"}
              className={`h-7 px-3 rounded-[var(--radius-pill)] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                riskFilter === "high"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              High risk ({highRiskAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setRiskFilter("all")}
              aria-pressed={riskFilter === "all"}
              className={`h-7 px-3 rounded-[var(--radius-pill)] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                riskFilter === "all"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All ({alerts.length})
            </button>
          </div>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="h-8 px-3 text-[13px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <option value="all">Role: All</option>
            <option value="mule">Role: Mule</option>
            <option value="company">Role: Shell firm</option>
            <option value="control">Role: Collector</option>
            <option value="offramp">Role: Off-ramp</option>
          </select>

          <div
            role="group"
            aria-label="Sort alerts"
            className="inline-flex rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-[var(--card-shadow)]"
          >
            <button
              type="button"
              onClick={() => setSortMode("risk")}
              className={`h-7 px-3 rounded-[var(--radius-pill)] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                sortMode === "risk"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Sort: Risk
            </button>
            <button
              type="button"
              onClick={() => setSortMode("freezable")}
              className={`h-7 px-3 rounded-[var(--radius-pill)] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                sortMode === "freezable"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Freezable
            </button>
          </div>
        </div>
      </div>

      {/* 2. SUMMARY CARDS (stat cards with tinted icon square, small label, large value) */}
      <div
        data-testid="kpi-row"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)] p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[var(--icon-tile)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
              Freezable across traced
            </div>
            <strong
              data-testid="kpi-recoverable"
              className="block mt-0.5 tabular-nums text-[22px] leading-tight font-semibold text-[var(--safe)]"
            >
              {formatINR(totalRecoverable)}
            </strong>
          </div>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)] p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[var(--icon-tile)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
              Victim loss recoverable
            </div>
            <strong
              data-testid="kpi-share"
              className="block mt-0.5 tabular-nums text-[18px] leading-tight font-semibold text-[var(--text)]"
            >
              {sharePct}
            </strong>
          </div>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)] p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[var(--icon-tile)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
              Collector
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
              <strong className="text-[14px] font-semibold text-[var(--text)] truncate">
                {collectorDisplay ? collectorDisplay.displayName : "—"}
              </strong>
              <span
                data-testid="kpi-top-collector"
                className="font-mono text-[12px] text-[var(--text-secondary)] shrink-0"
              >
                {topCollector || "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)] p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[var(--critical-soft)] text-[var(--critical)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
              High-risk accounts
            </div>
            <strong className="block mt-0.5 tabular-nums text-[18px] leading-tight font-semibold text-[var(--critical)]">
              {hrCount}
            </strong>
          </div>
        </div>

        {graph && (
          <span data-testid="kpi-topology" className="sr-only">
            {graph.nodes.length} accounts · {graph.edges.length} transactions
          </span>
        )}
      </div>

      {/* 3. MASTER-DETAIL (Table left + ~420px Detail Panel right) */}
      <div className="flex flex-col min-[1100px]:flex-row items-start gap-4">
        {/* LEFT: TABLE */}
        <div
          data-testid="alert-queue-list"
          className="w-full min-[1100px]:flex-1 min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden"
        >
          {visibleAlerts.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-[14px] text-[var(--text-secondary)]">
                No accounts match these filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRiskFilter("all");
                  setRoleFilter("all");
                }}
                className="h-8 px-3 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[13px] text-[var(--text-primary)]"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="sticky top-0 bg-[var(--surface)] border-b border-[var(--border)]">
                  <tr className="text-[12px] font-medium text-[var(--text-secondary)]">
                    <th className="py-2.5 pl-4 pr-2 w-10">Rank</th>
                    <th className="py-2.5 px-2">Account</th>
                    <th className="py-2.5 px-2">Risk</th>
                    <th className="py-2.5 px-2 text-right">Forwarded %</th>
                    <th className="py-2.5 pl-2 pr-4 text-right">Freezable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {visibleAlerts.map((item, idx) => {
                    const isFocused = activeAlert?.account_id === item.account_id;
                    const disp = getEntityDisplay(item.account_id, role);
                    const roleInfo = mapNodeRole(item, topCollector);
                    const tier = getTierMeta(item.risk_score);
                    const freezable = computeFreezable(item);
                    const fwdPct = Math.min(100, Math.max(0, item.ptr * 100));

                    return (
                      <tr
                        key={item.account_id}
                        data-testid={`alert-card-${item.account_id}`}
                        tabIndex={0}
                        onClick={() => {
                          setFocusedId(item.account_id);
                          if (window.innerWidth < 1100) setDrawerOpen(true);
                        }}
                        onKeyDown={(e) => handleRowKeyDown(e, idx, item.account_id)}
                        className={`cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] ${
                          isFocused
                            ? "bg-[var(--accent-blue-soft)] shadow-[inset_3px_0_0_var(--accent-blue-text)]"
                            : "hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 tabular-nums text-[12px] text-[var(--text-secondary)] align-top">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-2">
                            <RoleGlyph role={roleInfo.glyph} color="var(--text-secondary)" />
                            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                              {disp.displayName}
                            </span>
                            <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                              {item.account_id}
                            </span>
                          </div>
                          <div className="text-[12px] text-[var(--text-secondary)] mt-0.5 pl-6">
                            {roleInfo.label} · {disp.bankName ?? "Bank"} ·{" "}
                            {disp.maskedAccount ?? maskAccountId(item.account_id, role)}
                          </div>
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[var(--radius-pill)] ${tier.pillClass}`}
                          >
                            <span
                              data-testid={`alert-score-${item.account_id}`}
                              className="tabular-nums text-[13px] font-semibold"
                            >
                              {formatScore(item.risk_score)}
                            </span>
                            <span className="text-[12px] font-medium">
                              {tier.label}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums text-[13px] text-[var(--text-primary)] align-top whitespace-nowrap">
                          {fwdPct.toFixed(1)}%
                          <span className="sr-only">{formatPtr(item.ptr)}</span>
                        </td>
                        <td
                          className={`py-3 pl-2 pr-4 text-right tabular-nums text-[13px] font-semibold align-top whitespace-nowrap ${
                            freezable > 0
                              ? "text-[var(--safe)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {formatINR(freezable)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Table Footer */}
              <div className="border-t border-[var(--border)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                <span>
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatINR(flaggedFreezableSum)}
                  </strong>{" "}
                  freezable across {highRiskAlerts.length} flagged accounts
                </span>
                {collectorAlert && collectorFreezable > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRiskFilter("all");
                      setRoleFilter("all");
                      setSortMode("freezable");
                    }}
                    className="text-[var(--accent-link)] hover:underline font-medium"
                  >
                    + {formatINR(collectorFreezable)} at collector{" "}
                    {collectorAlert.account_id} (show all)
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* RIGHT: ~420px DETAIL PANEL */}
        <div className="hidden min-[1100px]:block w-[420px] shrink-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--card-shadow)]">
          {renderDetailContent()}
        </div>
      </div>

      {/* Narrow-width Drawer (< 1100px) */}
      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="p-0 bg-[var(--surface)] border-l border-[var(--border)]">
          {renderDetailContent()}
        </DrawerContent>
      </Dialog>

      {/* 4. BOTTOM BAR — ONE PRIMARY ACTION */}
      <div className="border-t border-[var(--border)] pt-3 flex items-center justify-between gap-3">
        <span className="text-[13px] text-[var(--text-secondary)]">
          {hrCount} high-risk accounts reviewed
        </span>
        {onContinueToFreeze && (
          <button
            type="button"
            onClick={onContinueToFreeze}
            className="h-9 px-5 rounded-[var(--radius-pill)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-[13px] font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <span>Continue to Freeze plan</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}
      </div>
    </section>
  );
};
