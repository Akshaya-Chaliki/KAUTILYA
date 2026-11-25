import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Filter,
  Scale,
  ShieldAlert,
} from "lucide-react";
import type { AlertItem, Role } from "../../api/types";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { Tooltip } from "../common/Tooltip";
import { PageHeader } from "../common/SkeletonLoader";

interface AlertQueueProps {
  alerts: AlertItem[];
  topCollector: string;
  role: Role;
  selectedAccountId: string | null;
  onInspectAccount: (accountId: string) => void;
}

type FilterKind = "all" | "high" | "mule" | "company" | "control" | "offramp";

function displayAccountRole(
  item: AlertItem,
  topCollector: string
): { label: string; className: string } {
  if (item.account_id === topCollector || item.role === "control") {
    return {
      label: item.account_id === topCollector ? "Top Collector" : "Collector",
      className: "bg-chrome-200/15 text-chrome-100 border-chrome-300/50",
    };
  }
  switch (item.role) {
    case "mule":
      return {
        label: "Mule",
        className: "bg-crimson-500/20 text-crimson-300 border-crimson-500/55",
      };
    case "company":
      return {
        label: "Shell / Mixer",
        className: "bg-amber-500/15 text-amber-300 border-amber-500/45",
      };
    case "victim":
      return {
        label: "Victim",
        className: "bg-chrome-500/20 text-chrome-200 border-chrome-400/45",
      };
    case "offramp":
      return {
        label: "Off-Ramp",
        className: "bg-crimson-600/20 text-red-200 border-crimson-400/45",
      };
    default:
      return {
        label: item.role,
        className: "bg-obsidian-800 text-chrome-300 border-chrome-600/50",
      };
  }
}

function riskBadgeClass(level: string): string {
  if (level === "HIGH") {
    return "bg-crimson-500/20 text-crimson-300 border-crimson-500/65";
  }
  if (level === "MEDIUM") {
    return "bg-amber-500/20 text-amber-300 border-amber-500/50";
  }
  return "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
}

export const AlertQueue: React.FC<AlertQueueProps> = ({
  alerts,
  topCollector,
  role,
  selectedAccountId,
  onInspectAccount,
}) => {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [focusedId, setFocusedId] = useState<string | null>(
    selectedAccountId ?? alerts[0]?.account_id ?? null
  );

  const filtered = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === "all") return true;
      if (filter === "high") return a.risk_level === "HIGH";
      return a.role === filter;
    });
  }, [alerts, filter]);

  useEffect(() => {
    if (
      !focusedId ||
      !filtered.some((item) => item.account_id === focusedId)
    ) {
      setFocusedId(filtered[0]?.account_id ?? null);
    }
  }, [filtered, focusedId]);

  const activeAlert =
    filtered.find((a) => a.account_id === focusedId) ?? filtered[0] ?? null;

  const highRiskAlerts = useMemo(
    () => alerts.filter((a) => a.risk_level === "HIGH"),
    [alerts]
  );

  return (
    <section aria-label="Alert queue and case overview" className="space-y-6">
      <PageHeader
        title="Alert Queue & XAI Triage"
        description="Ranked risk leaderboard with behavioural telemetry and explainable SHAP contribution breakdowns."
        badge={<Tooltip term="SHAP" />}
      />

      {/* Compact Filter Strip */}
      <div className="k-card !p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-[#F1F5F9]">
            {highRiskAlerts.length} High-Risk Accounts Flagged across{" "}
            {alerts.length} Entities
          </h2>
        </div>

        <div
          className="flex items-center gap-1.5 flex-wrap"
          role="group"
          aria-label="Filter alerts"
        >
          <Filter className="w-4 h-4 text-[#94A3B8] mr-1" />
          {(
            [
              ["all", `All (${alerts.length})`],
              ["high", `High Risk (${highRiskAlerts.length})`],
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
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE] ${
                filter === key
                  ? "bg-[#22D3EE]/15 border-[#22D3EE]/60 text-[#22D3EE]"
                  : "bg-[#0B0F17] border-[#263045] text-[#CBD5E1] hover:border-[#22D3EE]/40"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Two-Pane Hackathon Triage Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Ranked Queue */}
        <div
          className="xl:col-span-6 space-y-2.5 max-h-[640px] overflow-y-auto pr-1"
          data-testid="alert-queue-list"
        >
          {filtered.map((item, idx) => {
            const roleBadge = displayAccountRole(item, topCollector);
            const maskedId = maskAccountId(item.account_id, role);
            const isFocused = activeAlert?.account_id === item.account_id;

            return (
              <article
                key={item.account_id}
                data-testid={`alert-card-${item.account_id}`}
                onClick={() => setFocusedId(item.account_id)}
                className={`cursor-pointer rounded-2xl border p-4 transition-all duration-150 bg-[#121826] ${
                  isFocused
                    ? "border-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                    : "border-[#263045] hover:border-[#22D3EE]/50"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono tabular-nums text-chrome-500">
                        #{idx + 1}
                      </span>
                      <h3 className="text-sm font-bold font-mono text-chrome-100">
                        {maskedId}
                      </h3>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${roleBadge.className}`}
                      >
                        {roleBadge.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${riskBadgeClass(
                          item.risk_level
                        )}`}
                      >
                        {item.risk_level}
                      </span>
                    </div>

                    <p
                      data-testid={`alert-text-${item.account_id}`}
                      className={`text-xs flex items-start gap-1.5 ${
                        item.risk_level === "HIGH"
                          ? "text-red-200 font-medium"
                          : "text-chrome-300"
                      }`}
                    >
                      {item.risk_level === "HIGH" && (
                        <AlertTriangle className="w-3.5 h-3.5 text-crimson-400 shrink-0 mt-0.5" />
                      )}
                      <span>{item.alert_text}</span>
                    </p>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-[10px] uppercase text-chrome-500">
                      Risk
                    </div>
                    <div
                      data-testid={`alert-score-${item.account_id}`}
                      className={`text-xl font-black font-mono ${
                        item.risk_level === "HIGH"
                          ? "text-crimson-400"
                          : item.risk_level === "MEDIUM"
                            ? "text-amber-400"
                            : "text-chrome-200"
                      }`}
                    >
                      {formatScore(item.risk_score)}
                    </div>
                  </div>
                </div>

                {/* Compact Footer Metrics */}
                <div className="mt-2.5 pt-2 border-t border-chrome-600/25 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-chrome-400">
                  <div className="flex items-center gap-3">
                    <span>
                      In{" "}
                      <strong className="font-mono text-chrome-200">
                        {formatINR(item.inflow)}
                      </strong>
                    </span>
                    <span>
                      Out{" "}
                      <strong className="font-mono text-chrome-200">
                        {formatINR(item.outflow)}
                      </strong>
                    </span>
                    <span>
                      PTR{" "}
                      <strong className="font-mono text-crimson-300">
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
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Right Pane: XAI Forensic Spotlight */}
        <div className="xl:col-span-6">
          {activeAlert ? (
            <div className="rounded-2xl chrome-card border border-chrome-600/45 p-6 space-y-5 sticky top-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-chrome-600/35 pb-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-crimson-400 font-bold">
                    Explainable AI Spotlight
                  </div>
                  <div className="flex items-center gap-2.5 mt-1">
                    <h3 className="text-2xl font-black font-mono text-white">
                      {maskAccountId(activeAlert.account_id, role)}
                    </h3>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                        displayAccountRole(activeAlert, topCollector).className
                      }`}
                    >
                      {displayAccountRole(activeAlert, topCollector).label}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onInspectAccount(activeAlert.account_id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-500 hover:bg-crimson-400 text-white text-xs font-bold px-4 py-2.5 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
                >
                  <span>Inspect in Graph</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              {/* Risk & Telemetry Bars */}
              <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3">
                  <div className="text-chrome-400 text-[10px] uppercase">
                    Inflow
                  </div>
                  <div className="font-mono font-bold text-chrome-100 text-sm mt-1">
                    {formatINR(activeAlert.inflow)}
                  </div>
                </div>
                <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3">
                  <div className="text-chrome-400 text-[10px] uppercase">
                    Outflow
                  </div>
                  <div className="font-mono font-bold text-chrome-100 text-sm mt-1">
                    {formatINR(activeAlert.outflow)}
                  </div>
                </div>
                <div className="rounded-xl bg-obsidian-950 border border-crimson-500/40 p-3">
                  <div className="text-chrome-400 text-[10px] uppercase">
                    Dwell Latency
                  </div>
                  <div className="font-mono font-bold text-crimson-300 text-sm mt-1">
                    {activeAlert.dwell_minutes !== null
                      ? `${activeAlert.dwell_minutes} min`
                      : "No fast outflow"}
                  </div>
                </div>
              </div>

              {/* Fired Rules */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-chrome-400">
                  Fired Deterministic Rules ({activeAlert.rules.length})
                </div>
                {activeAlert.rules.length === 0 ? (
                  <p className="text-xs text-chrome-500 italic">
                    No deterministic heuristic flags triggered for this node.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeAlert.rules.map((r) => (
                      <div
                        key={r.name}
                        className="rounded-lg bg-obsidian-950 border border-crimson-500/35 px-3 py-2 text-xs flex items-start justify-between gap-3"
                      >
                        <span className="font-mono font-bold text-crimson-300 shrink-0">
                          {r.name}
                        </span>
                        <span className="text-chrome-300 text-right">
                          {r.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Full SHAP Feature Waterfall */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-chrome-400">
                  <span className="flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-crimson-400" />
                    <span>SHAP Feature Attributions (% contribution)</span>
                  </span>
                  <span className="font-normal normal-case text-chrome-500">
                    Red adds risk · Silver reduces risk
                  </span>
                </div>

                <div className="space-y-2.5 tabular-nums">
                  {activeAlert.shap_reasons.map((reason) => {
                    const isPositive = reason.shap_value >= 0;
                    const widthPct = Math.min(
                      100,
                      Math.max(3, reason.contribution_pct)
                    );
                    return (
                      <div
                        key={reason.feature}
                        className="rounded-lg bg-obsidian-950 border border-chrome-600/35 px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-chrome-100">
                              {reason.feature}
                            </span>
                            <span className="font-mono text-[10px] text-chrome-400">
                              val={reason.value.toFixed(3)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            <span className="text-[10px] text-chrome-400">
                              φ={reason.shap_value >= 0 ? "+" : ""}
                              {reason.shap_value.toFixed(3)}
                            </span>
                            <span
                              className={`font-bold ${
                                isPositive
                                  ? "text-crimson-400"
                                  : "text-chrome-200"
                              }`}
                            >
                              {reason.contribution_pct.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2 w-full rounded-full bg-obsidian-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isPositive ? "bg-crimson-500" : "bg-chrome-300"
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
            <div className="rounded-2xl chrome-card border border-chrome-600/40 p-10 text-center text-sm text-chrome-400">
              No accounts match this filter.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
