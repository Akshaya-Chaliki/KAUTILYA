import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Filter,
  Info,
  Scale,
  ShieldAlert,
} from "lucide-react";
import type { AlertItem, Role } from "../../api/types";
import {
  formatPlainAlertExplanation,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import {
  buildSpotlightVerdict,
  describeRule,
  describeShapFeature,
} from "../../utils/xaiExplainer";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";
import { Tooltip } from "../common/Tooltip";

interface AlertQueueProps {
  alerts: AlertItem[];
  topCollector: string;
  role: Role;
  selectedAccountId: string | null;
  onInspectAccount: (accountId: string) => void;
}

type FilterKind = "high" | "all" | "mule" | "company" | "control" | "offramp";

function displayAccountRole(
  item: AlertItem,
  topCollector: string
): { label: string; className: string } {
  if (item.account_id === topCollector || item.role === "control") {
    return {
      label: "Suspected Collector",
      className: "k-chip-accent",
    };
  }
  switch (item.role) {
    case "mule":
      return {
        label: "Mule",
        className: "k-chip-danger",
      };
    case "company":
      return {
        label: "Shell / Mixer",
        className: "k-chip-warning",
      };
    case "victim":
      return {
        label: "Victim",
        className: "k-chip-neutral",
      };
    case "offramp":
      return {
        label: "Off-Ramp",
        className: "k-chip-danger",
      };
    default:
      return {
        label: item.role,
        className: "k-chip-neutral",
      };
  }
}

function riskBadgeClass(level: string): string {
  if (level === "HIGH") {
    return "k-chip-danger";
  }
  if (level === "MEDIUM") {
    return "k-chip-warning";
  }
  return "k-chip-success";
}

export const AlertQueue: React.FC<AlertQueueProps> = ({
  alerts,
  topCollector,
  role,
  selectedAccountId,
  onInspectAccount,
}) => {
  const highRiskAlerts = useMemo(
    () => alerts.filter((a) => a.risk_level === "HIGH"),
    [alerts]
  );
  const lowRiskAlerts = useMemo(
    () => alerts.filter((a) => a.risk_level !== "HIGH"),
    [alerts]
  );

  const [filter, setFilter] = useState<FilterKind>(
    highRiskAlerts.length > 0 ? "high" : "all"
  );
  const [showLowRisk, setShowLowRisk] = useState(false);
  const [expandedText, setExpandedText] = useState<Record<string, boolean>>({});
  const [showTechnicalXai, setShowTechnicalXai] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(
    selectedAccountId ?? highRiskAlerts[0]?.account_id ?? alerts[0]?.account_id ?? null
  );

  const visibleAlerts = useMemo(() => {
    if (filter === "high") {
      return showLowRisk ? [...highRiskAlerts, ...lowRiskAlerts] : highRiskAlerts;
    }
    if (filter === "all") return alerts;
    return alerts.filter((a) => a.role === filter);
  }, [alerts, filter, highRiskAlerts, lowRiskAlerts, showLowRisk]);

  useEffect(() => {
    if (
      !focusedId ||
      !visibleAlerts.some((item) => item.account_id === focusedId)
    ) {
      setFocusedId(visibleAlerts[0]?.account_id ?? null);
    }
  }, [visibleAlerts, focusedId]);

  const activeAlert =
    visibleAlerts.find((a) => a.account_id === focusedId) ??
    visibleAlerts[0] ??
    null;

  const activeDisplay = activeAlert
    ? getEntityDisplay(activeAlert.account_id, role)
    : null;

  return (
    <section aria-label="Alert queue and case overview" className="space-y-6">
      <PageHeader
        eyebrow="Step 2 · Risk Triage & Explainability"
        title="Alert Queue & Risk Triage"
        description="Prioritized entities ranked by laundering risk score, behavioral pass-through ratio, and SHAP feature attributions."
        badge={<Tooltip term="SHAP" />}
        actions={
          <div
            className="flex items-center gap-1.5 flex-wrap"
            role="group"
            aria-label="Filter alerts"
          >
            <Filter className="w-4 h-4 text-[#8A9BB3] mr-1" />
            {(
              [
                ["high", `High Risk (${highRiskAlerts.length})`],
                ["all", `All (${alerts.length})`],
                ["mule", "Mule"],
                ["company", "Shell / Mixer"],
                ["control", "Suspected Collector"],
                ["offramp", "Off-Ramp"],
              ] as [FilterKind, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                  filter === key
                    ? "bg-[#22D3EE]/16 border-[#22D3EE] text-[#22D3EE]"
                    : "bg-[#0F1624] border-white/[0.08] text-[#B6C4D8] hover:border-white/[0.18] hover:text-[#F1F5F9]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* 12-Column Responsive Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className="lg:col-span-6 space-y-3"
          data-testid="alert-queue-list"
        >
          {visibleAlerts.length === 0 ? (
            <div className="k-card text-center py-10 space-y-3">
              <p className="text-sm text-[#8A9BB3]">
                No accounts match the selected filter.
              </p>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="k-btn-secondary !h-9 text-xs"
              >
                Show all {alerts.length} accounts
              </button>
            </div>
          ) : (
            visibleAlerts.map((item, idx) => {
              const roleBadge = displayAccountRole(item, topCollector);
              const isFocused = activeAlert?.account_id === item.account_id;
              const isExpanded = Boolean(expandedText[item.account_id]);
              const narrative = `${
                item.risk_level === "HIGH" ? "HIGH RISK — " : ""
              }${formatPlainAlertExplanation(item, role)}`;

              return (
                <article
                  key={item.account_id}
                  data-testid={`alert-card-${item.account_id}`}
                  onClick={() => setFocusedId(item.account_id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFocusedId(item.account_id);
                    }
                  }}
                  tabIndex={0}
                  style={{ "--k-stagger": Math.min(idx, 12) } as React.CSSProperties}
                  className={`k-stagger-item cursor-pointer rounded-2xl p-4 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                    isFocused
                      ? "k-selected-glass"
                      : "bg-[#0B101B]/90 border border-white/[0.08] hover:border-white/[0.16] hover:bg-[#0F1624]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-start gap-2">
                        <span className="text-xs font-mono tabular-nums text-[#8A9BB3] pt-0.5">
                          #{idx + 1}
                        </span>
                        <EntityLabel accountId={item.account_id} role={role} />
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${roleBadge.className}`}
                        >
                          {roleBadge.label}
                        </span>
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${riskBadgeClass(
                            item.risk_level
                          )}`}
                        >
                          {item.risk_level}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <p
                          data-testid={`alert-text-${item.account_id}`}
                          className={`text-sm flex items-start gap-1.5 ${
                            isExpanded ? "" : "line-clamp-2"
                          } ${
                            item.risk_level === "HIGH"
                              ? "text-[#F1F5F9]"
                              : "text-[#CBD5E1]"
                          }`}
                        >
                          {item.risk_level === "HIGH" && (
                            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                          )}
                          <span>{narrative}</span>
                        </p>
                        {narrative.length > 90 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedText((prev) => ({
                                ...prev,
                                [item.account_id]: !prev[item.account_id],
                              }));
                            }}
                            className="text-xs font-medium text-[#22D3EE] hover:underline focus:outline-none"
                          >
                            {isExpanded ? "Less" : "More"}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[#8A9BB3]">
                        Risk
                      </div>
                      <div
                        data-testid={`alert-score-${item.account_id}`}
                        className={`text-xl font-bold font-mono ${
                          item.risk_level === "HIGH"
                            ? "text-[#EF4444]"
                            : item.risk_level === "MEDIUM"
                              ? "text-[#F59E0B]"
                              : "text-[#10B981]"
                        }`}
                      >
                        {formatScore(item.risk_score)}
                      </div>
                    </div>
                  </div>

                  {/* Compact Footer Metrics */}
                  <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-[#8A9BB3]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        In{" "}
                        <strong className="font-mono text-[#E2E8F0]">
                          {formatINR(item.inflow)}
                        </strong>
                      </span>
                      <span>
                        Out{" "}
                        <strong className="font-mono text-[#E2E8F0]">
                          {formatINR(item.outflow)}
                        </strong>
                      </span>
                      <span>
                        PTR{" "}
                        <strong className="font-mono text-[#F1F5F9]">
                          {formatPtr(item.ptr)}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectAccount(item.account_id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE] hover:text-[#F1F5F9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] rounded-lg px-2 py-1"
                    >
                      <span>Graph</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })
          )}

          {filter === "high" && lowRiskAlerts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLowRisk((s) => !s)}
              className="w-full h-10 rounded-xl bg-[#0F1624] border border-white/[0.08] hover:border-[#22D3EE]/35 hover:bg-[#162033] text-sm font-medium text-[#CBD5E1] flex items-center justify-center gap-2 transition-colors duration-150"
            >
              {showLowRisk ? (
                <>
                  <ChevronUp className="w-4 h-4" />
                  <span>Hide {lowRiskAlerts.length} low-risk accounts</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4" />
                  <span>Show {lowRiskAlerts.length} low-risk accounts</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Unified Sticky Explainable AI Spotlight */}
        <div className="lg:col-span-6 lg:sticky lg:top-6">
          {activeAlert && activeDisplay ? (
            <div data-testid="xai-spotlight-card" className="k-card space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="k-section-label">
                      Explainable AI Spotlight
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${riskBadgeClass(
                        activeAlert.risk_level
                      )}`}
                    >
                      {formatScore(activeAlert.risk_score)} / 100 ·{" "}
                      {activeAlert.risk_level}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-bold text-[#F1F5F9]">
                      {activeDisplay.displayName !== activeDisplay.idTag
                        ? activeDisplay.displayName
                        : maskAccountId(activeAlert.account_id, role)}
                    </h3>
                    <code className="text-xs font-mono px-2 py-0.5 rounded-md bg-[#162033] border border-white/[0.08] text-[#B6C4D8]">
                      {activeDisplay.idTag}
                    </code>
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                        displayAccountRole(activeAlert, topCollector).className
                      }`}
                    >
                      {displayAccountRole(activeAlert, topCollector).label}
                    </span>
                  </div>
                  {activeDisplay.secondaryLine && (
                    <div className="text-xs text-[#8A9BB3]">
                      {activeDisplay.secondaryLine}
                      {activeDisplay.kycStatus
                        ? ` · ${activeDisplay.kycStatus}`
                        : ""}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Explanation detail mode"
                    className="inline-flex rounded-xl bg-[#080C14] border border-white/[0.08] p-0.5 text-[11px]"
                  >
                    <button
                      type="button"
                      data-testid="xai-mode-plain"
                      aria-pressed={!showTechnicalXai}
                      onClick={() => setShowTechnicalXai(false)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        !showTechnicalXai
                          ? "bg-[#162033] text-[#22D3EE]"
                          : "text-[#8A9BB3] hover:text-[#F1F5F9]"
                      }`}
                    >
                      Plain English
                    </button>
                    <button
                      type="button"
                      data-testid="xai-mode-technical"
                      aria-pressed={showTechnicalXai}
                      onClick={() => setShowTechnicalXai(true)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        showTechnicalXai
                          ? "bg-[#162033] text-[#22D3EE]"
                          : "text-[#8A9BB3] hover:text-[#F1F5F9]"
                      }`}
                    >
                      Technical ML
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectAccount(activeAlert.account_id)}
                    className="k-btn-primary px-4 shrink-0"
                  >
                    <span>Inspect in Graph</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Plain-English AI Verdict Callout */}
              <div
                data-testid="xai-plain-verdict"
                className="rounded-xl border border-[#22D3EE]/25 bg-[#0F172A]/80 px-3.5 py-2.5 flex items-start gap-2.5 text-xs leading-relaxed text-[#E2E8F0]"
              >
                <Info className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#22D3EE] mr-1">
                    In plain words:
                  </span>
                  {buildSpotlightVerdict(activeAlert)}
                </div>
              </div>

              {/* 4-Tile Fund Flow Snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-sm tabular-nums">
                <div className="k-tile">
                  <div className="text-[11px] font-medium text-[#8A9BB3]">
                    Money In
                  </div>
                  <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                    {formatINR(activeAlert.inflow)}
                  </div>
                </div>
                <div className="k-tile">
                  <div className="text-[11px] font-medium text-[#8A9BB3]">
                    Money Out
                  </div>
                  <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                    {formatINR(activeAlert.outflow)}
                  </div>
                </div>
                <div className="k-tile">
                  <div className="text-[11px] font-medium text-[#8A9BB3]">
                    Left / Freezable
                  </div>
                  <div className="font-mono font-bold text-[#10B981] mt-1">
                    {formatINR(Math.max(0, activeAlert.inflow - activeAlert.outflow))}
                  </div>
                </div>
                <div className="k-tile">
                  <div className="text-[11px] font-medium text-[#8A9BB3]">
                    Hold Time
                  </div>
                  <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                    {activeAlert.dwell_minutes !== null
                      ? `${activeAlert.dwell_minutes} min`
                      : "No fast exit"}
                  </div>
                </div>
              </div>

              {/* Fired Rules */}
              <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-xs font-medium text-[#8A9BB3]">
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444]" />
                    <span>
                      Suspicious Behavior Signals ({activeAlert.rules.length})
                    </span>
                  </span>
                  <span className="text-[11px]">Deterministic checks</span>
                </div>
                {activeAlert.rules.length === 0 ? (
                  <p className="text-sm text-[#8A9BB3]">
                    No behavioral red-flag rules triggered for this account.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeAlert.rules.map((r) => {
                      const desc = describeRule(r.name, r.reason);
                      return (
                        <div
                          key={r.name}
                          className="k-tile !p-3 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-[#F1F5F9]">
                                {desc.title}
                              </span>
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#EF4444]/15 text-[#FCA5A5] border border-[#EF4444]/30">
                                {desc.category}
                              </span>
                            </div>
                            {showTechnicalXai && (
                              <code className="font-mono text-[11px] text-[#8A9BB3]">
                                {desc.rawName}
                              </code>
                            )}
                          </div>
                          <p className="text-xs text-[#CBD5E1] leading-relaxed">
                            {showTechnicalXai
                              ? desc.evidenceDetail
                              : `${desc.plainSummary} (${desc.evidenceDetail})`}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Human-Readable + Technical SHAP Attributions */}
              <div className="space-y-3 pt-2 border-t border-white/[0.07]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#8A9BB3]">
                  <span className="flex items-center gap-1.5">
                    <Scale className="w-4 h-4 text-[#22D3EE]" />
                    <span>Why the AI Scored This Risk (SHAP Factors)</span>
                  </span>
                  <span className="text-[11px]">
                    <span className="text-[#FCA5A5]">Red adds risk</span> ·{" "}
                    <span className="text-[#94A3B8]">Grey lowers risk</span>
                  </span>
                </div>

                <div className="space-y-3.5 tabular-nums">
                  {activeAlert.shap_reasons.map((reason) => {
                    const desc = describeShapFeature(reason);
                    const widthPct = Math.min(
                      100,
                      Math.max(5, desc.contributionPct)
                    );
                    return (
                      <div
                        key={reason.feature}
                        className="rounded-xl bg-[#080C14]/75 border border-white/[0.06] p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#F1F5F9]">
                              {desc.label}
                            </span>
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[#162033] text-[#E2E8F0]">
                              {desc.formattedValue}
                            </span>
                            {showTechnicalXai && (
                              <code className="font-mono text-[11px] text-[#8A9BB3]">
                                {desc.rawFeature}={desc.rawValueFormatted}
                              </code>
                            )}
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            {showTechnicalXai && (
                              <span className="text-[11px] text-[#8A9BB3]">
                                SHAP {desc.shapDeltaFormatted}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 font-semibold text-xs px-2 py-0.5 rounded-full ${
                                desc.increasesRisk
                                  ? "bg-[#EF4444]/15 text-[#FCA5A5]"
                                  : "bg-[#64748B]/20 text-[#CBD5E1]"
                              }`}
                            >
                              {desc.increasesRisk ? (
                                <ArrowUpRight className="w-3 h-3" />
                              ) : (
                                <ArrowDownRight className="w-3 h-3" />
                              )}
                              <span>
                                {desc.increasesRisk ? "Raises risk" : "Lowers risk"}
                              </span>
                              <span>{desc.contributionPct.toFixed(1)}%</span>
                            </span>
                          </div>
                        </div>

                        <div className="h-2 w-full rounded-full bg-[#0F1624] border border-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${
                              desc.increasesRisk ? "bg-[#EF4444]" : "bg-[#64748B]"
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>

                        <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                          {desc.plainExplanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="k-card text-center py-12 text-sm text-[#8A9BB3]">
              Select an alert on the left to inspect its risk rules and SHAP feature attributions.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
