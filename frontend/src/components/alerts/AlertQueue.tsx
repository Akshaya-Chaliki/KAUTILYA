import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Filter,
  Scale,
} from "lucide-react";
import type { AlertItem, Role } from "../../api/types";
import {
  formatPlainAlertExplanation,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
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
      label: item.account_id === topCollector ? "Top Collector" : "Collector",
      className: "bg-[#1A2233] text-[#F1F5F9]",
    };
  }
  switch (item.role) {
    case "mule":
      return {
        label: "Mule",
        className: "bg-[#EF4444]/15 text-[#F87171]",
      };
    case "company":
      return {
        label: "Shell / Mixer",
        className: "bg-[#F59E0B]/15 text-[#F59E0B]",
      };
    case "victim":
      return {
        label: "Victim",
        className: "bg-[#1A2233] text-[#CBD5E1]",
      };
    case "offramp":
      return {
        label: "Off-Ramp",
        className: "bg-[#EF4444]/15 text-[#FCA5A5]",
      };
    default:
      return {
        label: item.role,
        className: "bg-[#1A2233] text-[#CBD5E1]",
      };
  }
}

function riskBadgeClass(level: string): string {
  if (level === "HIGH") {
    return "bg-[#EF4444]/15 text-[#F87171]";
  }
  if (level === "MEDIUM") {
    return "bg-[#F59E0B]/15 text-[#F59E0B]";
  }
  return "bg-[#10B981]/15 text-[#10B981]";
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

  // Default to High Risk when present, else All so custom low-risk cases remain visible
  const [filter, setFilter] = useState<FilterKind>(
    highRiskAlerts.length > 0 ? "high" : "all"
  );
  const [showLowRisk, setShowLowRisk] = useState(false);
  const [expandedText, setExpandedText] = useState<Record<string, boolean>>({});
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

  return (
    <section aria-label="Alert queue and case overview" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Alert Queue & Risk Triage"
          description="Prioritized entities ranked by laundering risk score, behavioral pass-through ratio, and SHAP feature attributions."
          badge={<Tooltip term="SHAP" />}
        />

        <div
          className="flex items-center gap-2 flex-wrap"
          role="group"
          aria-label="Filter alerts"
        >
          <Filter className="w-4 h-4 text-[#94A3B8] mr-1" />
          {(
            [
              ["high", `High Risk (${highRiskAlerts.length})`],
              ["all", `All (${alerts.length})`],
              ["mule", "Mule"],
              ["company", "Shell / Mixer"],
              ["control", "Collector"],
              ["offramp", "Off-Ramp"],
            ] as [FilterKind, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE] ${filter === key
                ? "bg-[#22D3EE]/15 border-[#22D3EE] text-[#22D3EE]"
                : "bg-[#121826] border-white/[0.06] text-[#CBD5E1] hover:bg-[#1A2233]"
                }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 12-Column Responsive Split — List scrolls naturally with main content; detail pane is sticky */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className="lg:col-span-6 space-y-3"
          data-testid="alert-queue-list"
        >
          {visibleAlerts.map((item, idx) => {
            const roleBadge = displayAccountRole(item, topCollector);
            const maskedId = maskAccountId(item.account_id, role);
            const isFocused = activeAlert?.account_id === item.account_id;
            const isExpanded = Boolean(expandedText[item.account_id]);
            const narrative = `${item.risk_level === "HIGH" ? "HIGH RISK — " : ""
              }${formatPlainAlertExplanation(item, role)}`;

            return (
              <article
                key={item.account_id}
                data-testid={`alert-card-${item.account_id}`}
                onClick={() => setFocusedId(item.account_id)}
                style={{ "--k-stagger": Math.min(idx, 12) } as React.CSSProperties}
                className={`k-stagger-item cursor-pointer rounded-2xl p-4 transition-colors duration-150 ${
                  isFocused
                    ? "bg-[#121826] border border-[#22D3EE] border-l-4 border-l-[#22D3EE]"
                    : "bg-[#121826] border border-white/[0.06] hover:bg-[#1A2233]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-start gap-2.5">
                      <span className="text-xs font-mono tabular-nums text-[#94A3B8] pt-0.5">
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
                          <div className="text-xs font-medium text-[#94A3B8]">
                            Risk
                          </div>
                          <div
                            data-testid={`alert-score-${item.account_id}`}
                            className={`text-xl font-bold font-mono ${item.risk_level === "HIGH"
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
                    <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-[#94A3B8]">
                      <div className="flex items-center gap-4">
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
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE] hover:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#22D3EE] rounded-lg px-2 py-1"
                      >
                        <span>Graph</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                  );
          })}

                  {filter === "high" && lowRiskAlerts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowLowRisk((s) => !s)}
                      className="w-full h-10 rounded-xl bg-[#121826] border border-white/[0.06] hover:bg-[#1A2233] text-sm font-medium text-[#CBD5E1] flex items-center justify-center gap-2 transition-colors duration-150"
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

                {/* Sticky Detail Panel Aligned to Top of List */}
                <div className="lg:col-span-6 lg:sticky lg:top-6">
                  {activeAlert ? (
                    <div className="k-card space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
                        <div>
                          <div className="text-xs font-medium text-[#94A3B8]">
                            Explainable AI Spotlight
                          </div>
                          <div className="flex items-center gap-2.5 mt-1">
                            <h3 className="text-2xl font-bold font-mono text-[#F1F5F9]">
                              {maskAccountId(activeAlert.account_id, role)}
                            </h3>
                            <span
                              className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${displayAccountRole(activeAlert, topCollector).className
                                }`}
                            >
                              {displayAccountRole(activeAlert, topCollector).label}
                            </span>
                          </div>
                        </div>
                        {(() => {
                          const sInfo = getEntityDisplay(activeAlert.account_id, role);
                          return (
                            <div className="space-y-1">
                              <div className="text-xs font-medium text-[#94A3B8]">
                                Explainable AI Spotlight
                              </div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                <h3 className="text-xl font-bold text-[#F1F5F9]">
                                  {sInfo.displayName}
                                </h3>
                                <code className="text-xs font-mono px-2 py-0.5 rounded bg-[#1A2233] text-[#94A3B8]">
                                  {sInfo.idTag}
                                </code>
                                <span
                                  className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${displayAccountRole(activeAlert, topCollector).className
                                    }`}
                                >
                                  {displayAccountRole(activeAlert, topCollector).label}
                                </span>
                              </div>
                              {sInfo.secondaryLine && (
                                <div className="text-xs text-[#94A3B8]">
                                  {sInfo.secondaryLine}
                                  {sInfo.kycStatus ? ` · ${sInfo.kycStatus}` : ""}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={() => onInspectAccount(activeAlert.account_id)}
                          className="k-btn-primary px-4"
                        >
                          <span>Inspect in Graph</span>
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Inner Stat Tiles — Filled Background, No Border Outlines */}
                      <div className="grid grid-cols-3 gap-3 text-sm tabular-nums">
                        <div className="k-tile">
                          <div className="text-xs font-medium text-[#94A3B8]">
                            Inflow
                          </div>
                          <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                            {formatINR(activeAlert.inflow)}
                          </div>
                        </div>
                        <div className="k-tile">
                          <div className="text-xs font-medium text-[#94A3B8]">
                            Outflow
                          </div>
                          <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                            {formatINR(activeAlert.outflow)}
                          </div>
                        </div>
                        <div className="k-tile">
                          <div className="text-xs font-medium text-[#94A3B8]">
                            Dwell Latency
                          </div>
                          <div className="font-mono font-bold text-[#F1F5F9] mt-1">
                            {activeAlert.dwell_minutes !== null
                              ? `${activeAlert.dwell_minutes} min`
                              : "No fast outflow"}
                          </div>
                        </div>
                      </div>

                      {/* Fired Rules — Filled #1A2233 Rows, No Outlines */}
                      <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                        <div className="text-xs font-medium text-[#94A3B8]">
                          Fired Deterministic Rules ({activeAlert.rules.length})
                        </div>
                        {activeAlert.rules.length === 0 ? (
                          <p className="text-sm text-[#94A3B8]">
                            No deterministic heuristic flags triggered for this node.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {activeAlert.rules.map((r) => (
                              <div
                                key={r.name}
                                className="rounded-xl bg-[#1A2233] px-3.5 py-2.5 text-sm flex items-start justify-between gap-3"
                              >
                                <span className="font-mono font-semibold text-[#F87171] shrink-0 text-xs pt-0.5">
                                  {r.name}
                                </span>
                                <span className="text-[#CBD5E1] text-right text-xs">
                                  {r.reason}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Horizontal SHAP Bars — Clean Filled Bars Without Box Outlines */}
                      <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                        <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
                          <span className="flex items-center gap-1.5">
                            <Scale className="w-4 h-4 text-[#22D3EE]" />
                            <span>SHAP Feature Attributions</span>
                          </span>
                          <span>Red adds risk · Grey reduces risk</span>
                        </div>

                        <div className="space-y-3 tabular-nums">
                          {activeAlert.shap_reasons.map((reason) => {
                            const isPositive = reason.shap_value >= 0;
                            const widthPct = Math.min(
                              100,
                              Math.max(4, reason.contribution_pct)
                            );
                            return (
                              <div key={reason.feature} className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-semibold text-[#F1F5F9]">
                                      {reason.feature}
                                    </span>
                                    <span className="font-mono text-[#94A3B8]">
                                      ({reason.value.toFixed(3)})
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 font-mono">
                                    <span className="text-[#94A3B8]">
                                      {reason.shap_value >= 0 ? "+" : ""}
                                      {reason.shap_value.toFixed(3)}
                                    </span>
                                    <span
                                      className={`font-semibold ${isPositive
                                        ? "text-[#F87171]"
                                        : "text-[#CBD5E1]"
                                        }`}
                                    >
                                      {reason.contribution_pct.toFixed(1)}%
                                    </span>
                                  </div>
                                </div>
                                <div className="h-2.5 w-full rounded-full bg-[#1A2233] overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-150 ${isPositive ? "bg-[#EF4444]" : "bg-[#64748B]"
                                      }`}
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="k-card text-center py-12 text-sm text-[#94A3B8]">
                      No accounts match this filter.
                    </div>
                  )}
                </div>
              </div>
    </section>
        );
};
