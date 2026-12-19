import { ScoreBreakdown } from "../common/ScoreBreakdown";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Info,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  AlertItem,
  FreezeListResponse,
  GraphResponse,
  RiskPolicyResponse,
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
  riskPolicy?: RiskPolicyResponse | null;
  highRiskCount?: number;
  onContinueToFreeze?: () => void;
}

type RiskFilter = "high" | "all";
type RoleFilter = "all" | "mule" | "company" | "control" | "offramp";
type SortMode = "risk" | "remaining";
type CopyState = "idle" | "copied" | "failed";

const DEFAULT_HIGH_THRESHOLD = 50;
const DEFAULT_MEDIUM_THRESHOLD = 30;

const SEGMENT_GROUP =
  "inline-flex rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5";

function segmentClass(active: boolean): string {
  return `h-7 rounded-[4px] px-2.5 text-[12px] font-medium transition-colors ${active
    ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
    }`;
}

function sortClass(active: boolean): string {
  return `inline-flex items-center gap-1 font-medium transition-colors hover:text-[var(--ink)] ${active ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"
    }`;
}

function mapNodeRole(
  item: AlertItem,
  topCollector: string
): {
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

function resolveRiskLevel(
  item: AlertItem,
  highCut: number,
  medCut: number
): "HIGH" | "MEDIUM" | "LOW" {
  const norm = String(item.risk_level || "").toUpperCase();
  if (norm === "HIGH" || norm === "MEDIUM" || norm === "LOW") {
    return norm;
  }
  const rounded = Math.round(Number(item.risk_score) * 100) / 100;
  if (rounded >= highCut) return "HIGH";
  if (rounded >= medCut) return "MEDIUM";
  return "LOW";
}

function getRiskBandMeta(
  item: AlertItem,
  policy: RiskPolicyResponse | null
): {
  level: "HIGH" | "MEDIUM" | "LOW";
  label: string;
  pillClass: string;
  barClass: string;
  accentBarClass: string;
} {
  const highCut = policy?.flag_threshold ?? DEFAULT_HIGH_THRESHOLD;
  const medCut = policy?.medium_threshold ?? DEFAULT_MEDIUM_THRESHOLD;
  const level = resolveRiskLevel(item, highCut, medCut);
  const policyLabel = policy?.bands.find(
    (b) => b.level.toUpperCase() === level
  )?.label;

  if (level === "HIGH") {
    return {
      level,
      label: policyLabel || "High",
      pillClass:
        "border border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]",
      barClass: "bg-[var(--critical-text)]",
      accentBarClass: "bg-[var(--critical-text)]",
    };
  }
  if (level === "MEDIUM") {
    return {
      level,
      label: policyLabel || "Medium",
      pillClass:
        "border border-[var(--high-rule)] bg-[var(--high-tint)] text-[var(--high-text)]",
      barClass: "bg-[var(--high-text)]",
      accentBarClass: "bg-[var(--high-text)]",
    };
  }
  return {
    level,
    label: policyLabel || "Low",
    pillClass:
      "border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]",
    barClass: "bg-[var(--hairline-strong)]",
    accentBarClass: "bg-[var(--violet)]",
  };
}

function computeEstimatedRemaining(item: AlertItem): number {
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
      (f.includes("dwell") || f.includes("latency") || f.includes("speed")) &&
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
  const prevList = (incoming.get(accountId) ?? []).sort(
    (a, b) => b.amt - a.amt
  );
  if (prevList[0]) {
    chain.unshift(prevList[0].src);
    const prev2 = (incoming.get(prevList[0].src) ?? []).sort(
      (a, b) => b.amt - a.amt
    );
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
  riskPolicy = null,
  highRiskCount,
  onContinueToFreeze,
}) => {
  const activePolicy =
    riskPolicy ?? freezeList?.risk_policy ?? graph?.risk_policy ?? null;
  const highCut = activePolicy?.flag_threshold ?? DEFAULT_HIGH_THRESHOLD;
  const medCut = activePolicy?.medium_threshold ?? DEFAULT_MEDIUM_THRESHOLD;

  const highRiskAlerts = useMemo(
    () => alerts.filter((a) => resolveRiskLevel(a, highCut, medCut) === "HIGH"),
    [alerts, highCut, medCut]
  );

  const [riskFilter, setRiskFilter] = useState<RiskFilter>(
    highRiskAlerts.length > 0 ? "high" : "all"
  );
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("risk");
  const [showTechnicalXai, setShowTechnicalXai] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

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

  const allEstimatedSum = useMemo(
    () => alerts.reduce((acc, a) => acc + computeEstimatedRemaining(a), 0),
    [alerts]
  );

  const collectorAlert = useMemo(
    () =>
      alerts.find(
        (a) => a.account_id === topCollector || a.role === "control"
      ) ?? null,
    [alerts, topCollector]
  );

  const flaggedEstimatedSum = useMemo(
    () =>
      highRiskAlerts.reduce((acc, a) => acc + computeEstimatedRemaining(a), 0),
    [highRiskAlerts]
  );

  const collectorEstimated = collectorAlert
    ? computeEstimatedRemaining(collectorAlert)
    : 0;

  const confirmedHoldCount = freezeList?.holds?.length ?? 0;
  const approvedAccountCount = freezeList?.approved_accounts.length ?? 0;

  useEffect(() => {
    if (
      freezeList &&
      Math.abs(allEstimatedSum - freezeList.total_recoverable) > 1
    ) {
      console.warn(
        `[AlertQueue consistency] Sum of estimated remaining (${allEstimatedSum}) != total_recoverable (${freezeList.total_recoverable}).`
      );
    }
  }, [allEstimatedSum, freezeList]);

  const visibleAlerts = useMemo(() => {
    let list = riskFilter === "high" ? highRiskAlerts : alerts;
    if (roleFilter !== "all") {
      list = list.filter((a) =>
        roleFilter === "control"
          ? a.account_id === topCollector || a.role === "control"
          : a.role === roleFilter
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((a) => {
        const disp = getEntityDisplay(a.account_id, role);
        const masked = maskAccountId(a.account_id, role);
        return (
          disp.displayName.toLowerCase().includes(q) ||
          masked.toLowerCase().includes(q) ||
          (disp.bankName ?? "").toLowerCase().includes(q) ||
          a.role.toLowerCase().includes(q)
        );
      });
    }
    const sorted = [...list];
    if (sortMode === "remaining") {
      sorted.sort(
        (a, b) => computeEstimatedRemaining(b) - computeEstimatedRemaining(a)
      );
    } else {
      sorted.sort((a, b) => b.risk_score - a.risk_score);
    }
    return sorted;
  }, [
    alerts,
    highRiskAlerts,
    riskFilter,
    roleFilter,
    searchQuery,
    sortMode,
    topCollector,
    role,
  ]);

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
      const safeToken = maskAccountId(focusedId, role);
      const nextHash = `#alert=${encodeURIComponent(safeToken)}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  }, [focusedId, role]);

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

  const totalEstimatedRemaining =
    freezeList?.total_recoverable ?? allEstimatedSum;
  const sharePct = freezeList
    ? `${(freezeList.recovery_share * 100).toFixed(1)}%`
    : "—";
  const hrCount = highRiskCount ?? highRiskAlerts.length;

  const focusOrInspectAccount = (accountId: string) => {
    const inAllAlerts = alerts.some((a) => a.account_id === accountId);
    if (inAllAlerts && accountId !== activeAlert?.account_id) {
      if (!visibleAlerts.some((a) => a.account_id === accountId)) {
        setRiskFilter("all");
        setRoleFilter("all");
        setSearchQuery("");
      }
      setFocusedId(accountId);
      return;
    }
    onInspectAccount(accountId);
  };

  const handleRowKeyDown = (
    e: React.KeyboardEvent,
    idx: number,
    id: string
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = visibleAlerts[Math.min(visibleAlerts.length - 1, idx + 1)];
      if (next) {
        setFocusedId(next.account_id);
        rowRefs.current[next.account_id]?.focus();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = visibleAlerts[Math.max(0, idx - 1)];
      if (prev) {
        setFocusedId(prev.account_id);
        rowRefs.current[prev.account_id]?.focus();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      onInspectAccount(id);
    }
  };

  const renderDetailContent = () => {
    if (!activeAlert || !activeDisplay) {
      return (
        <div className="flex h-full items-center justify-center p-6 text-center text-[13px] text-[var(--ink-muted)]">
          Select an account from the queue to inspect its priority score and supporting drivers.
        </div>
      );
    }

    const roleInfo = mapNodeRole(activeAlert, topCollector);
    const tier = getRiskBandMeta(activeAlert, activePolicy);
    const estimatedRemaining = computeEstimatedRemaining(activeAlert);
    const shownId = maskAccountId(activeAlert.account_id, role);
    const trailNodes = buildTrailForAccount(activeAlert.account_id, graph);
    const sortedShap = [...activeAlert.shap_reasons].sort(
      (a, b) => Math.abs(b.contribution_pct) - Math.abs(a.contribution_pct)
    );
    const shownShap = showTechnicalXai ? sortedShap : sortedShap.slice(0, 5);
    const hiddenCount = sortedShap.length - shownShap.length;
    const maxContribution = Math.max(
      1,
      ...sortedShap.map((s) => Math.abs(s.contribution_pct))
    );

    const handleCopyNote = () => {
      const note = `${activeDisplay.displayName} (${shownId}). Priority: ${tier.label} ${formatScore(activeAlert.risk_score)}/100. ${formatPlainAlertExplanation(activeAlert, role)}. Estimated remaining (ledger): ${formatINR(estimatedRemaining)} (not bank-confirmed).`;
      const done = (state: CopyState) => {
        setCopyState(state);
        window.setTimeout(() => setCopyState("idle"), 1500);
      };
      if (!navigator.clipboard) {
        done("failed");
        return;
      }
      navigator.clipboard.writeText(note).then(
        () => done("copied"),
        () => done("failed")
      );
    };

    return (
      <div
        data-testid="xai-spotlight-card"
        className="flex h-full min-h-0 flex-col overflow-hidden"
      >
        {/* Top Severity Accent Line */}
        <div
          aria-hidden="true"
          className={`h-[3px] w-full shrink-0 ${tier.accentBarClass}`}
        />

        {/* Entity Header */}
        <div className="shrink-0 space-y-3 border-b border-[var(--hairline)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-subtle)]">
                  <RoleGlyph role={roleInfo.glyph} color="var(--ink-muted)" />
                </span>
                <h2 className="truncate text-[16px] font-semibold leading-tight text-[var(--ink)]">
                  {activeDisplay.displayName}
                </h2>
                <span className="rounded-[4px] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                  {shownId}
                </span>
              </div>
            </div>

            <span
              data-testid="xai-risk-badge"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-[12px] font-semibold tabular-nums ${tier.pillClass}`}
            >
              <AlertTriangle
                className="h-3.5 w-3.5"
                strokeWidth={1.7}
                aria-hidden="true"
              />
              {tier.label} {formatScore(activeAlert.risk_score)}
            </span>
          </div>

          {/* Metadata Chips */}
          <dl className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/50 px-2.5 py-1.5">
              <dt className="text-[var(--ink-muted)]">Ledger role</dt>
              <dd className="mt-0.5 truncate font-medium text-[var(--ink)]">
                {roleInfo.label}
              </dd>
            </div>
            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/50 px-2.5 py-1.5">
              <dt className="text-[var(--ink-muted)]">Bank</dt>
              <dd
                title={`${activeDisplay.bankName ?? "Not recorded"}${activeDisplay.maskedAccount
                  ? `, ${activeDisplay.maskedAccount}`
                  : ""
                  }`}
                className="mt-0.5 truncate font-medium text-[var(--ink)]"
              >
                {activeDisplay.bankName ?? "Not recorded"}
              </dd>
            </div>
            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/50 px-2.5 py-1.5">
              <dt className="text-[var(--ink-muted)]">KYC</dt>
              <dd className="mt-0.5 truncate font-medium text-[var(--ink)]">
                {activeDisplay.kycStatus ?? "Not recorded"}
              </dd>
            </div>
          </dl>
        </div>

        {/* Scrollable Analysis Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 glass-sidebar-scroll">
          {/* Plain-English Verdict Summary */}
          <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/45 p-3 space-y-2.5">
            <p
              data-testid="xai-plain-verdict"
              className="text-[13px] leading-relaxed text-[var(--ink)]"
            >
              <span className="sr-only">In plain words: </span>
              {tier.level === "HIGH" && (
                <span
                  data-testid={`alert-text-${activeAlert.account_id}`}
                  className="sr-only"
                >
                  HIGH RISK —{" "}
                </span>
              )}
              {activeAlert.role === "victim" ? (
                <>
                  Source victim account; sent{" "}
                  <strong className="font-semibold">
                    {formatINR(activeAlert.outflow)}
                  </strong>{" "}
                  across traced ledger transfers. Not an intermediary hold
                  candidate.
                </>
              ) : (
                <>
                  Forwarded{" "}
                  <strong className="font-semibold">
                    {(activeAlert.ptr * 100).toFixed(1)}%
                  </strong>{" "}
                  of {formatINR(activeAlert.inflow)}
                  {activeAlert.dwell_minutes !== null
                    ? ` within ${activeAlert.dwell_minutes} minutes`
                    : ""}
                  ;{" "}
                  <strong className="font-semibold text-[var(--violet)]">
                    {formatINR(estimatedRemaining)}
                  </strong>{" "}
                  estimated remaining (ledger estimate, not bank-confirmed).
                </>
              )}
            </p>

            {/* 3-Column Financial Snapshot */}
            <div className="grid grid-cols-3 divide-x divide-[var(--hairline)] border-t border-[var(--hairline)] pt-2.5 tabular-nums">
              <div className="pr-2">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Received
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-[var(--ink)]">
                  {formatINR(activeAlert.inflow)}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Forwarded
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-[var(--ink)]">
                  {formatINR(activeAlert.outflow)}
                </div>
              </div>
              <div
                className="pl-2"
                title="Ledger-derived balance estimate; requires bank confirmation after approval"
              >
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--violet)]">
                  Est. remaining
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-semibold text-[var(--violet)]">
                  {formatINR(estimatedRemaining)}
                </div>
              </div>
            </div>

            {/* Contextual explanation for ₹0 remaining on pass-through mules / off-ramps */}
            {estimatedRemaining === 0 &&
              activeAlert.inflow > 0 &&
              activeAlert.role !== "victim" && (
                <div
                  data-testid="xai-zero-remaining-note"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] text-[var(--ink-muted)]"
                >
                  <span>
                    {activeAlert.role === "offramp"
                      ? "Exited ledger balance — funds reached an off-ramp outside intermediary accounts."
                      : "Pass-through exhausted — funds forwarded downstream."}
                  </span>
                  {collectorAlert &&
                    collectorAlert.account_id !== activeAlert.account_id ? (
                    <button
                      type="button"
                      onClick={() =>
                        focusOrInspectAccount(collectorAlert.account_id)
                      }
                      className="shrink-0 font-medium text-[var(--violet)] hover:underline"
                    >
                      View collector{" "}
                      {maskAccountId(collectorAlert.account_id, role)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onInspectAccount(activeAlert.account_id)}
                      className="shrink-0 font-medium text-[var(--violet)] hover:underline"
                    >
                      Trace in graph
                    </button>
                  )}
                </div>
              )}
          </div>

          {/* Interactive Money Path Breadcrumb */}
          {trailNodes.length > 1 && (
            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Money path (largest transfers)
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)]/70 px-2.5 py-2 text-[12px]">
                {trailNodes.map((nid, idx) => {
                  const isCurrent = nid === activeAlert.account_id;
                  const dispName = getEntityDisplay(nid, role).displayName;
                  return (
                    <React.Fragment key={nid}>
                      <button
                        type="button"
                        data-testid={`trail-node-btn-${nid}`}
                        onClick={() => focusOrInspectAccount(nid)}
                        title={
                          isCurrent
                            ? `${dispName} — open in graph`
                            : `Inspect ${dispName}`
                        }
                        className={`rounded-[4px] border px-2 py-0.5 font-mono text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${isCurrent
                          ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] font-semibold text-[var(--violet)] hover:border-[var(--violet)]"
                          : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--violet)] hover:text-[var(--violet)]"
                          }`}
                      >
                        {maskAccountId(nid, role)}
                      </button>
                      {idx < trailNodes.length - 1 && (
                        <ArrowRight
                          className="h-3 w-3 text-[var(--ink-muted)]"
                          aria-hidden="true"
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* XAI Feature Drivers */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                Why this was flagged
              </h3>
              <div className={SEGMENT_GROUP}>
                <button
                  type="button"
                  aria-pressed={!showTechnicalXai}
                  onClick={() => setShowTechnicalXai(false)}
                  className={segmentClass(!showTechnicalXai)}
                >
                  Plain English
                </button>
                <button
                  type="button"
                  data-testid="xai-mode-technical"
                  aria-pressed={showTechnicalXai}
                  onClick={() => setShowTechnicalXai(true)}
                  className={segmentClass(showTechnicalXai)}
                >
                  Technical
                </button>
              </div>
            </div>

            {/* Triggered deterministic rules strip in Plain English mode */}
            {!showTechnicalXai && activeAlert.rules.length > 0 && (
              <div
                data-testid="xai-triggered-rules-strip"
                className="flex flex-wrap gap-1.5"
              >
                {activeAlert.rules.map((r) => {
                  const described = describeRule(r.name, r.reason);
                  return (
                    <span
                      key={r.name}
                      title={r.reason}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--high-rule)] bg-[var(--high-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--high-text)]"
                    >
                      <ShieldAlert
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{described.title}</span>
                    </span>
                  );
                })}
              </div>
            )}

            <ScoreBreakdown data={activeAlert} />
            <div className="flex items-start gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 px-2.5 py-2 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              <Info
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--info-text)]"
                aria-hidden="true"
              />
              <p>
                Behavioral priority score (High ≥ {highCut}, Medium ≥ {medCut},
                Low &lt; {medCut}), not a calibrated probability of fraud.
                Scores guide human review.
              </p>
            </div>

            <ul className="space-y-2.5">
              {shownShap.map((shap) => {
                const desc = describeShapFeature(shap);
                const matchedRule = matchRuleForFeature(
                  shap.feature,
                  activeAlert.rules
                );
                const describedRule = matchedRule
                  ? describeRule(matchedRule.name, matchedRule.reason)
                  : null;
                const up = desc.increasesRisk;
                const width = Math.max(
                  5,
                  (Math.abs(shap.contribution_pct) / maxContribution) * 100
                );

                return (
                  <li
                    key={shap.feature}
                    className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 px-3 py-2 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[var(--ink)]">
                        {showTechnicalXai ? shap.feature : desc.label}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${up
                          ? "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]"
                          : "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
                          }`}
                      >
                        {shap.shap_value === 0 ? null : up ? (
                          <ArrowUpRight
                            className="h-3 w-3"
                            aria-label="Raises risk"
                          />
                        ) : (
                          <ArrowDownRight
                            className="h-3 w-3"
                            aria-label="Lowers risk"
                          />
                        )}
                        {showTechnicalXai
                          ? `${activeAlert.score_breakdown ? "SHAP" : "logistic contribution"} ${desc.shapDeltaFormatted}`
                          : `${shap.contribution_pct.toFixed(1)}%`}
                      </span>
                    </div>

                    <div
                      className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        style={{ width: shap.shap_value === 0 ? 0 : `${width}%` }}
                        className={`h-full rounded-full ${up
                          ? "bg-[var(--critical-text)]"
                          : "bg-[var(--verified-text)]"
                          }`}
                      />
                    </div>

                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {showTechnicalXai
                        ? `${shap.feature}=${shap.value}`
                        : desc.formattedValue}
                      {matchedRule && describedRule
                        ? ` · ${showTechnicalXai
                          ? matchedRule.name
                          : describedRule.title
                        }`
                        : ""}
                    </div>
                  </li>
                );
              })}
            </ul>

            {hiddenCount > 0 && (
              <p className="text-[11px] text-[var(--ink-muted)]">
                {hiddenCount} smaller factors are listed under Technical.
              </p>
            )}
            {showTechnicalXai && activeAlert.rules.length > 0 && (
              <p className="rounded-[var(--r-input)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                Rules: {activeAlert.rules.map((r) => r.name).join(", ")}
              </p>
            )}
          </div>
        </div>

        {/* Sticky Dossier Action Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-subtle)]/40 px-4 py-2.5">
          <button
            type="button"
            onClick={handleCopyNote}
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-2.5 text-[12px] font-medium text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
          >
            {copyState === "copied" ? (
              <Check className="h-3.5 w-3.5 text-[var(--verified-text)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span aria-live="polite">
              {copyState === "copied"
                ? "Copied note"
                : copyState === "failed"
                  ? "Copy failed"
                  : "Copy case note"}
            </span>
          </button>

          <div className="flex items-center gap-2">
            {estimatedRemaining > 0 && onContinueToFreeze && (
              <button
                type="button"
                data-testid="xai-dossier-freeze-btn"
                onClick={onContinueToFreeze}
                className="inline-flex h-8 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)] hover:text-[var(--violet)]"
              >
                <span>Freeze plan</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onInspectAccount(activeAlert.account_id)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-3 text-[12px] font-semibold text-[var(--violet)] transition-colors hover:border-[var(--violet)]"
            >
              <span>Inspect in graph</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Alert queue and case overview"
      className="flex flex-col gap-3.5 min-[1100px]:h-[calc(100dvh-160px)] min-[1100px]:min-h-[500px]"
    >
      {/* Header Row */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--violet)]" />
            <span>Stage 02 · Priority Triage</span>
          </div>
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Alert queue
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            Ranked by behavioral priority score. Select an account to inspect its triggered rules and model drivers.
          </p>
        </div>

        {onContinueToFreeze && (
          <button
            type="button"
            onClick={onContinueToFreeze}
            className="btn-glass-primary inline-flex h-9 items-center gap-2 px-4 text-[13px] font-semibold"
          >
            <span>Continue to Freeze plan</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Unified 4-Metric Case Telemetry Ribbon */}
      <div
        data-testid="kpi-row"
        className="grid shrink-0 grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--hairline)] rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] tabular-nums"
      >
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Estimated funds remaining
          </div>
          <div
            data-testid="kpi-recoverable"
            className="mt-0.5 font-mono text-[18px] font-semibold text-[var(--violet)]"
          >
            {formatINR(totalEstimatedRemaining)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            {confirmedHoldCount > 0
              ? `Ledger estimate · ${confirmedHoldCount} bank-confirmed ${confirmedHoldCount === 1 ? "hold" : "holds"}`
              : approvedAccountCount > 0
                ? `Ledger estimate · ${approvedAccountCount} approved, awaiting bank`
                : "Ledger estimate · not bank-confirmed"}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Est. remaining share
          </div>
          <div
            data-testid="kpi-share"
            className="mt-0.5 font-mono text-[18px] font-semibold text-[var(--info-text)]"
          >
            {sharePct}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Of reported victim outflow
          </div>
        </div>

        <div className="px-4 py-2.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Suspected collector</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
            {collectorDisplay && (
              <span className="truncate text-[14px] font-semibold text-[var(--ink)]">
                {collectorDisplay.displayName}
              </span>
            )}
            <span
              data-testid="kpi-top-collector"
              className="shrink-0 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-muted)]"
            >
              {topCollector ? maskAccountId(topCollector, role) : "—"}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Highest weighted inflow node
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <ShieldAlert
              className="h-3 w-3 text-[var(--critical-text)] shrink-0"
              aria-hidden="true"
            />
            <span>High-risk accounts</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <strong className="font-mono text-[18px] font-semibold text-[var(--ink)]">
              <span role="status" aria-label="High-risk account count">{hrCount}</span>
            </strong>
            <span className="text-[11px] text-[var(--ink-muted)]">
              of {alerts.length} scored (≥ {highCut})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Policy {activePolicy?.version ?? "2026-12-11-v1"}
          </div>
          {graph && (
            <span data-testid="kpi-topology" className="sr-only">
              {graph.nodes.length} accounts · {graph.edges.length} transactions
            </span>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filter alerts" className={SEGMENT_GROUP}>
            <button
              type="button"
              onClick={() => setRiskFilter("high")}
              aria-pressed={riskFilter === "high"}
              className={segmentClass(riskFilter === "high")}
            >
              High risk ({highRiskAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setRiskFilter("all")}
              aria-pressed={riskFilter === "all"}
              className={segmentClass(riskFilter === "all")}
            >
              All ({alerts.length})
            </button>
          </div>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="h-8 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] pl-2.5 pr-7 text-[12px] font-medium text-[var(--ink)]"
          >
            <option value="all">Role: All</option>
            <option value="mule">Role: Mule</option>
            <option value="company">Role: Shell firm</option>
            <option value="control">Role: Collector</option>
            <option value="offramp">Role: Off-ramp</option>
          </select>

          <div className="flex h-8 w-52 items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 focus-within:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--focus-ring-soft)]">
            <Search
              className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search flagged accounts"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search account or bank…"
              className="h-full min-w-0 flex-1 !border-0 !bg-transparent !p-0 text-[12px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:!outline-none focus:!ring-0"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear account search"
                onClick={() => setSearchQuery("")}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="hidden xl:flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
          <kbd className="rounded border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px]">
            ↑↓
          </kbd>
          <span>Select</span>
          <kbd className="rounded border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px]">
            Enter
          </kbd>
          <span>Open in graph</span>
        </div>
      </div>

      {/* Main Split Workspace: Ranked Table (Left) + XAI Dossier (Right) */}
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 min-[1100px]:flex-row">
        <div
          data-testid="alert-queue-list"
          className="flex min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] min-[1100px]:flex-1"
        >
          {visibleAlerts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center space-y-3 p-10 text-center">
              <p className="text-[13px] text-[var(--ink-muted)]">
                No accounts match these filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRiskFilter("all");
                  setRoleFilter("all");
                  setSearchQuery("");
                }}
                className="h-8 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="relative min-h-0 flex-1 overflow-auto glass-sidebar-scroll">
                <table className="w-full border-collapse text-left text-[13px] tabular-nums">
                  <thead className="sticky top-0 z-10 bg-[var(--surface-subtle)]/90 backdrop-blur-sm">
                    <tr className="h-9 border-b border-[var(--hairline)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                      <th className="w-11 pl-3.5 pr-2 font-semibold">#</th>
                      <th className="px-2.5 font-semibold">Account</th>
                      <th className="px-2.5 font-semibold">Role</th>
                      <th
                        className="px-2.5 font-semibold"
                        aria-sort={sortMode === "risk" ? "descending" : "none"}
                      >
                        <button
                          type="button"
                          title="Priority"
                          onClick={() => setSortMode("risk")}
                          className={sortClass(sortMode === "risk")}
                        >
                          Priority
                          {sortMode === "risk" && (
                            <ArrowDown className="h-3 w-3 text-[var(--violet)]" />
                          )}
                        </button>
                      </th>
                      <th className="px-2.5 text-right font-semibold">
                        Forwarded %
                      </th>
                      <th
                        className="pl-2.5 pr-4 text-right font-semibold"
                        aria-sort={
                          sortMode === "remaining" ? "descending" : "none"
                        }
                      >
                        <button
                          type="button"
                          title="Sort by estimated remaining ledger balance"
                          onClick={() => setSortMode("remaining")}
                          className={sortClass(sortMode === "remaining")}
                        >
                          Est. remaining
                          {sortMode === "remaining" && (
                            <ArrowDown className="h-3 w-3 text-[var(--violet)]" />
                          )}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {visibleAlerts.map((item, idx) => {
                      const isFocused =
                        activeAlert?.account_id === item.account_id;
                      const disp = getEntityDisplay(item.account_id, role);
                      const tier = getRiskBandMeta(item, activePolicy);
                      const roleInfo = mapNodeRole(item, topCollector);
                      const fwdPct = Math.min(100, Math.max(0, item.ptr * 100));
                      const estimatedRemaining = computeEstimatedRemaining(item);
                      const scorePct = Math.min(
                        100,
                        Math.max(4, item.risk_score)
                      );

                      return (
                        <tr
                          key={item.account_id}
                          ref={(el) => {
                            rowRefs.current[item.account_id] = el;
                          }}
                          data-testid={`alert-card-${item.account_id}`}
                          tabIndex={0}
                          aria-selected={isFocused}
                          onClick={() => {
                            setFocusedId(item.account_id);
                            if (window.innerWidth < 1100) setDrawerOpen(true);
                          }}
                          onKeyDown={(e) =>
                            handleRowKeyDown(e, idx, item.account_id)
                          }
                          className={`group cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--violet)] ${isFocused
                            ? "bg-[var(--violet-tint)] shadow-[inset_3px_0_0_var(--violet)]"
                            : "hover:bg-[var(--surface-subtle)]/75"
                            }`}
                        >
                          <td className="py-2.5 pl-3.5 pr-2 font-mono text-[12px] text-[var(--ink-muted)]">
                            {idx + 1}
                          </td>

                          <td className="py-2.5 px-2.5">
                            <div className="flex flex-col min-w-0">
                              <span
                                className={`truncate text-[13px] ${isFocused
                                  ? "font-semibold text-[var(--ink)]"
                                  : "font-medium text-[var(--ink)]"
                                  }`}
                              >
                                {disp.displayName}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                                {maskAccountId(item.account_id, role)}
                                {disp.bankName ? ` · ${disp.bankName}` : ""}
                              </span>
                            </div>
                          </td>

                          <td className="whitespace-nowrap py-2.5 px-2.5 text-[12px] text-[var(--ink-muted)]">
                            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)]/60 px-2 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                              <RoleGlyph
                                role={roleInfo.glyph}
                                color="var(--ink-muted)"
                              />
                              {roleInfo.label}
                            </span>
                          </td>

                          <td className="whitespace-nowrap py-2.5 px-2.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-[11px] font-semibold ${tier.pillClass}`}
                              >
                                <span
                                  data-testid={`alert-score-${item.account_id}`}
                                  className="font-mono"
                                >
                                  {formatScore(item.risk_score)}
                                </span>
                                <span>{tier.label}</span>
                              </span>
                              <span
                                aria-hidden="true"
                                className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-[var(--surface-subtle)] xl:inline-block"
                              >
                                <span
                                  style={{ width: `${scorePct}%` }}
                                  className={`block h-full rounded-full ${tier.barClass}`}
                                />
                              </span>
                            </div>
                          </td>

                          <td data-label="Forwarded %" className="whitespace-nowrap py-2.5 px-2.5 text-right">
                            <div className="inline-flex flex-col items-end gap-1">
                              <span className="font-mono text-[12px] text-[var(--ink)]">
                                {fwdPct.toFixed(1)}%
                              </span>
                              <span
                                aria-hidden="true"
                                className="h-1 w-12 overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                              >
                                <span
                                  style={{ width: `${fwdPct}%` }}
                                  className={`block h-full rounded-full ${fwdPct >= 80
                                    ? "bg-[var(--high-text)]"
                                    : "bg-[var(--info-text)]"
                                    }`}
                                />
                              </span>
                            </div>
                            <span className="sr-only">
                              {formatPtr(item.ptr)}
                            </span>
                          </td>

                          <td className="whitespace-nowrap py-2.5 pl-2.5 pr-4 text-right font-mono text-[13px]">
                            <span
                              className={
                                estimatedRemaining > 0
                                  ? "font-semibold text-[var(--ink)]"
                                  : "text-[var(--ink-muted)]"
                              }
                            >
                              {formatINR(estimatedRemaining)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Clean Summary Footer */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-subtle)]/40 px-4 py-2.5 text-[12px] text-[var(--ink-muted)]">
                <span>
                  <strong className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                    {formatINR(flaggedEstimatedSum)}
                  </strong>{" "}
                  estimated remaining across {highRiskAlerts.length} high-risk
                  accounts (ledger-derived)
                </span>
                {collectorAlert &&
                  resolveRiskLevel(collectorAlert, highCut, medCut) !==
                  "HIGH" &&
                  collectorEstimated > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setRiskFilter("all");
                        setRoleFilter("all");
                        setSortMode("remaining");
                      }}
                      className="font-medium text-[var(--violet)] hover:underline underline-offset-2"
                    >
                      + {formatINR(collectorEstimated)} est. remaining at
                      collector {maskAccountId(collectorAlert.account_id, role)}{" "}
                      (show all)
                    </button>
                  )}
              </div>
            </>
          )}
        </div>

        {/* Right Pane: XAI Risk Dossier */}
        <div className="hidden min-h-0 w-[420px] shrink-0 overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] min-[1100px]:block">
          {renderDetailContent()}
        </div>
      </div>

      {/* Mobile / Narrow Viewport Drawer */}
      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="border-l border-[var(--hairline)] bg-[var(--surface)] p-0">
          {renderDetailContent()}
        </DrawerContent>
      </Dialog>
    </section>
  );
};