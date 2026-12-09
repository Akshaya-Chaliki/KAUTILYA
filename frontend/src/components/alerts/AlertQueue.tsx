import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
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
type CopyState = "idle" | "copied" | "failed";

const SEGMENT_GROUP =
  "inline-flex rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] p-0.5";

function segmentClass(active: boolean): string {
  return `h-7 rounded-[var(--r-input)] px-2.5 text-[12px] font-medium ${active
    ? "bg-[var(--violet-tint)] text-[var(--ink)]"
    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
    }`;
}

function sortClass(active: boolean): string {
  return `inline-flex items-center gap-1 font-medium hover:text-[var(--ink)] ${active ? "text-[var(--ink)]" : ""
    }`;
}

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

function getTierMeta(score: number): { label: string; pillClass: string } {
  if (score >= 90) {
    return {
      label: "Critical",
      pillClass: "bg-[var(--critical-tint)] text-[var(--critical-text)]",
    };
  }
  if (score >= 70) {
    return {
      label: "High",
      pillClass: "bg-[var(--high-tint)] text-[var(--high-text)]",
    };
  }
  return {
    label: "Standard",
    pillClass: "bg-[var(--surface-subtle)] text-[var(--ink-muted)]",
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
  const sharePct = freezeList
    ? `${(freezeList.recovery_share * 100).toFixed(1)}%`
    : "—";
  const hrCount = highRiskCount ?? highRiskAlerts.length;

  const handleRowKeyDown = (e: React.KeyboardEvent, idx: number, id: string) => {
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
        <div className="p-4 text-[13px] text-[var(--ink-muted)]">
          Select an account from the table to inspect its risk verdict and flag reasons.
        </div>
      );
    }

    const roleInfo = mapNodeRole(activeAlert, topCollector);
    const tier = getTierMeta(activeAlert.risk_score);
    const freezable = computeFreezable(activeAlert);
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
      const note = `${activeDisplay.displayName} (${shownId}). Score ${formatScore(activeAlert.risk_score)}/100. ${formatPlainAlertExplanation(activeAlert, role)}. Freezable: ${formatINR(freezable)}`;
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
      <div data-testid="xai-spotlight-card" className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--hairline)] p-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <RoleGlyph role={roleInfo.glyph} color="var(--ink-muted)" />
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                {activeDisplay.displayName}
              </h2>
              <span className="font-mono text-[12px] text-[var(--ink-muted)]">{shownId}</span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-[12px]">
              <dt className="text-[var(--ink-muted)]">Role</dt>
              <dd className="text-[var(--ink)]">{roleInfo.label}</dd>
              <dt className="text-[var(--ink-muted)]">Bank</dt>
              <dd className="text-[var(--ink)]">
                {activeDisplay.bankName ?? "Not recorded"}
                {activeDisplay.maskedAccount ? `, ${activeDisplay.maskedAccount}` : ""}
              </dd>
              <dt className="text-[var(--ink-muted)]">KYC</dt>
              <dd className="text-[var(--ink)]">{activeDisplay.kycStatus ?? "Not recorded"}</dd>
            </dl>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[var(--r-input)] px-2 py-1 text-[12px] font-medium tabular-nums ${tier.pillClass}`}
          >
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
            {tier.label} {formatScore(activeAlert.risk_score)}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-1">
            <p data-testid="xai-plain-verdict" className="text-[13px] leading-5 text-[var(--ink)]">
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
            <p className="text-[12px] tabular-nums text-[var(--ink-muted)]">
              Received {formatINR(activeAlert.inflow)}, forwarded{" "}
              {formatINR(activeAlert.outflow)}
            </p>
          </div>

          <div className="flex items-baseline justify-between gap-3 border-y border-[var(--hairline)] py-2">
            <span className="text-[12px] text-[var(--ink-muted)]">Freezable now</span>
            <strong className="text-[20px] font-semibold tabular-nums text-[var(--ink)]">
              {formatINR(freezable)}
            </strong>
          </div>

          {trailNodes.length > 1 && (
            <div className="space-y-1">
              <h3 className="text-[12px] font-medium text-[var(--ink-muted)]">
                Money path (largest transfers)
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                {trailNodes.map((nid, idx) => (
                  <React.Fragment key={nid}>
                    <span
                      title={getEntityDisplay(nid, role).displayName}
                      className={`rounded-[var(--r-input)] px-1.5 py-0.5 font-mono ${nid === activeAlert.account_id
                        ? "bg-[var(--violet-tint)] font-semibold text-[var(--ink)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                        }`}
                    >
                      {maskAccountId(nid, role)}
                    </span>
                    {idx < trailNodes.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-[var(--ink-muted)]" aria-hidden="true" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[var(--ink)]">Why this was flagged</h3>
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

            <ul className="space-y-2.5">
              {shownShap.map((shap) => {
                const desc = describeShapFeature(shap);
                const matchedRule = matchRuleForFeature(shap.feature, activeAlert.rules);
                const describedRule = matchedRule
                  ? describeRule(matchedRule.name, matchedRule.reason)
                  : null;
                const up = desc.increasesRisk;
                const width = (Math.abs(shap.contribution_pct) / maxContribution) * 100;

                return (
                  <li key={shap.feature} className="space-y-1">
                    <div className="flex items-start justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[var(--ink)]">
                        {showTechnicalXai ? shap.feature : desc.label}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums ${up ? "text-[var(--critical-text)]" : "text-[var(--ink-muted)]"
                          }`}
                      >
                        {up ? (
                          <ArrowUpRight className="h-3.5 w-3.5" aria-label="Raises risk" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" aria-label="Lowers risk" />
                        )}
                        {showTechnicalXai
                          ? `SHAP ${desc.shapDeltaFormatted}`
                          : `${shap.contribution_pct.toFixed(1)}%`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-[2px] bg-[var(--surface-subtle)]" aria-hidden="true">
                      <div
                        style={{ width: `${width}%` }}
                        className={`h-full rounded-[2px] ${up ? "bg-[var(--critical-text)]" : "bg-[var(--hairline-strong)]"
                          }`}
                      />
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {showTechnicalXai ? `${shap.feature}=${shap.value}` : desc.formattedValue}
                      {matchedRule && describedRule
                        ? `, ${showTechnicalXai ? matchedRule.name : describedRule.title}`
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
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                Rules: {activeAlert.rules.map((r) => r.name).join(", ")}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] px-4 py-2.5">
          <button
            type="button"
            onClick={handleCopyNote}
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-2.5 text-[13px] font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            {copyState === "copied" ? (
              <Check className="h-3.5 w-3.5" />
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
          <button
            type="button"
            onClick={() => onInspectAccount(activeAlert.account_id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
          >
            <span>Inspect in graph</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Alert queue and case overview"
      className="flex flex-col gap-3 min-[1100px]:h-[calc(100dvh-264px)] min-[1100px]:min-h-[440px]"
    >
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[var(--ink)]">Alert queue</h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            Ranked by laundering risk. Select an account to review its flag drivers.
          </p>
          <div
            data-testid="kpi-row"
            className="mt-1 flex flex-wrap gap-x-4 text-[12px] tabular-nums text-[var(--ink-muted)]"
          >
            <span>
              Freezable across traced{" "}
              <strong data-testid="kpi-recoverable" className="font-semibold text-[var(--ink)]">
                {formatINR(totalRecoverable)}
              </strong>
            </span>
            <span>
              Victim loss recoverable{" "}
              <strong data-testid="kpi-share" className="font-semibold text-[var(--ink)]">
                {sharePct}
              </strong>
            </span>
            <span>
              Collector {collectorDisplay ? collectorDisplay.displayName : ""}{" "}
              <span data-testid="kpi-top-collector" className="font-mono">
                {topCollector ? maskAccountId(topCollector, role) : "—"}
              </span>
            </span>
            <span>
              High-risk accounts <strong className="font-semibold text-[var(--ink)]">{hrCount}</strong>
            </span>
            {graph && (
              <span data-testid="kpi-topology" className="sr-only">
                {graph.nodes.length} accounts · {graph.edges.length} transactions
              </span>
            )}
          </div>
        </div>

        {onContinueToFreeze && (
          <button
            type="button"
            onClick={onContinueToFreeze}
            className="inline-flex h-9 items-center gap-2 rounded-[var(--r-input)] bg-[var(--violet)] px-4 text-[13px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)]"
          >
            <span>Continue to Freeze plan</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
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
          className="h-8 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] pl-2.5 pr-7 text-[13px] text-[var(--ink)]"
        >
          <option value="all">Role: All</option>
          <option value="mule">Role: Mule</option>
          <option value="company">Role: Shell firm</option>
          <option value="control">Role: Collector</option>
          <option value="offramp">Role: Off-ramp</option>
        </select>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 min-[1100px]:flex-row">
        <div
          data-testid="alert-queue-list"
          className="flex min-h-0 w-full min-w-0 flex-col rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] min-[1100px]:flex-1"
        >
          {visibleAlerts.length === 0 ? (
            <div className="space-y-3 p-8 text-center">
              <p className="text-[13px] text-[var(--ink-muted)]">No accounts match these filters.</p>
              <button
                type="button"
                onClick={() => {
                  setRiskFilter("all");
                  setRoleFilter("all");
                }}
                className="h-8 rounded-[var(--r-input)] border border-[var(--hairline-strong)] px-3 text-[13px] text-[var(--ink)]"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full border-collapse text-left text-[13px] tabular-nums">
                  <thead className="sticky top-0 z-10 bg-[var(--surface)]">
                    <tr className="h-8 border-b border-[var(--hairline)] text-[12px] text-[var(--ink-muted)]">
                      <th className="w-12 pl-3 pr-2 font-medium">Rank</th>
                      <th className="px-2 font-medium">Account</th>
                      <th className="px-2 font-medium">Role</th>
                      <th className="px-2 font-medium" aria-sort={sortMode === "risk" ? "descending" : "none"}>
                        <button
                          type="button"
                          aria-label="Sort: Risk"
                          onClick={() => setSortMode("risk")}
                          className={sortClass(sortMode === "risk")}
                        >
                          Risk{sortMode === "risk" && <ArrowDown className="h-3 w-3" />}
                        </button>
                      </th>
                      <th className="px-2 text-right font-medium">Forwarded %</th>
                      <th className="pl-2 pr-3 text-right font-medium" aria-sort={sortMode === "freezable" ? "descending" : "none"}>
                        <button
                          type="button"
                          onClick={() => setSortMode("freezable")}
                          className={sortClass(sortMode === "freezable")}
                        >
                          Freezable{sortMode === "freezable" && <ArrowDown className="h-3 w-3" />}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {visibleAlerts.map((item, idx) => {
                      const isFocused = activeAlert?.account_id === item.account_id;
                      const disp = getEntityDisplay(item.account_id, role);
                      const tier = getTierMeta(item.risk_score);
                      const roleInfo = mapNodeRole(item, topCollector);
                      const fwdPct = Math.min(100, Math.max(0, item.ptr * 100));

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
                          onKeyDown={(e) => handleRowKeyDown(e, idx, item.account_id)}
                          className={`h-8 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--violet)] ${isFocused ? "bg-[var(--violet-tint)]" : "hover:bg-[var(--surface-subtle)]"
                            }`}
                        >
                          <td className="pl-3 pr-2 text-[12px] text-[var(--ink-muted)]">{idx + 1}</td>
                          <td className="whitespace-nowrap px-2 text-[var(--ink)]">
                            <span className="font-medium">{disp.displayName}</span>{" "}
                            <span className="font-mono text-[12px] text-[var(--ink-muted)]">
                              {maskAccountId(item.account_id, role)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-2 text-[var(--ink-muted)]">
                            <span className="inline-flex items-center gap-1.5">
                              <RoleGlyph role={roleInfo.glyph} color="var(--ink-muted)" />
                              {roleInfo.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-[var(--r-input)] px-1.5 text-[12px] leading-5 ${tier.pillClass}`}
                            >
                              <span data-testid={`alert-score-${item.account_id}`} className="font-semibold">
                                {formatScore(item.risk_score)}
                              </span>
                              <span>{tier.label}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-2 text-right text-[var(--ink)]">
                            {fwdPct.toFixed(1)}%
                            <span className="sr-only">{formatPtr(item.ptr)}</span>
                          </td>
                          <td className="whitespace-nowrap pl-2 pr-3 text-right font-medium text-[var(--ink)]">
                            {formatINR(computeFreezable(item))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] px-3 py-2 text-[12px] text-[var(--ink-muted)]">
                <span>
                  <strong className="tabular-nums text-[var(--ink)]">
                    {formatINR(flaggedFreezableSum)}
                  </strong>{" "}
                  freezable across {highRiskAlerts.length} flagged accounts
                </span>
                {collectorAlert &&
                  collectorAlert.risk_level !== "HIGH" &&
                  collectorFreezable > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setRiskFilter("all");
                        setRoleFilter("all");
                        setSortMode("freezable");
                      }}
                      className="font-medium text-[var(--violet)] hover:underline"
                    >
                      + {formatINR(collectorFreezable)} at collector{" "}
                      {maskAccountId(collectorAlert.account_id, role)} (show all)
                    </button>
                  )}
              </div>
            </>
          )}
        </div>

        <div className="hidden min-h-0 w-[400px] shrink-0 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] min-[1100px]:block">
          {renderDetailContent()}
        </div>
      </div>

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="border-l border-[var(--hairline)] bg-[var(--surface)] p-0">
          {renderDetailContent()}
        </DrawerContent>
      </Dialog>
    </section>
  );
};