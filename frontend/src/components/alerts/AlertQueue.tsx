import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Filter,
  Info,
  ShieldAlert,
} from "lucide-react";
import type { AlertItem, Role } from "../../api/types";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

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
  const [expandedShap, setExpandedShap] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === "all") return true;
      if (filter === "high") return a.risk_level === "HIGH";
      return a.role === filter;
    });
  }, [alerts, filter]);

  const highRiskAlerts = useMemo(
    () => alerts.filter((a) => a.risk_level === "HIGH"),
    [alerts]
  );

  const toggleShapExpand = (aid: string) => {
    setExpandedShap((prev) => ({ ...prev, [aid]: !prev[aid] }));
  };

  return (
    <section aria-label="Alert queue and case overview" className="space-y-4">
      {/* Case Overview Banner */}
      <div className="rounded-xl obsidian-glass border border-chrome-600/45 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-crimson-400">
              <ShieldAlert className="w-4 h-4" />
              <span>Ranked Suspicious Account Queue</span>
            </div>
            <h2 className="text-lg font-bold text-chrome-100">
              {highRiskAlerts.length} High-Risk Accounts Flagged across{" "}
              {alerts.length} Entities
            </h2>
            <p className="text-xs text-chrome-400">
              Ordered descending by backend risk score. Top 3 SHAP feature
              attributions are shown inline for rapid investigator triage.
            </p>
          </div>

          {/* Role / Severity Filters */}
          <div
            className="flex items-center gap-1.5 flex-wrap"
            role="group"
            aria-label="Filter alerts"
          >
            <Filter className="w-4 h-4 text-chrome-400 mr-1" />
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
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                  filter === key
                    ? "bg-crimson-500/20 border-crimson-500 text-crimson-300"
                    : "bg-obsidian-950 border-chrome-600/45 text-chrome-300 hover:bg-obsidian-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Plain-English Score Guide */}
        <div className="pt-3 border-t border-chrome-600/30 flex flex-wrap items-center justify-between gap-3 text-[11px] text-chrome-400">
          <div className="flex items-center gap-2">
            <Info className="w-3.5 h-3.5 text-chrome-300 shrink-0" />
            <span>
              Score bands: <strong className="text-emerald-300">0–30 Low</strong>{" "}
              · <strong className="text-amber-300">30–50 Watch</strong> ·{" "}
              <strong className="text-crimson-300">50+ High Risk Flagged</strong>
            </span>
          </div>
          <span>
            SHAP bars: <strong className="text-crimson-400">Red</strong>{" "}
            increases fraud risk ·{" "}
            <strong className="text-chrome-200">Silver</strong> reduces risk
          </span>
        </div>
      </div>

      {/* Neat Alert Cards */}
      <div className="space-y-3" data-testid="alert-queue-list">
        {filtered.map((item, idx) => {
          const roleBadge = displayAccountRole(item, topCollector);
          const maskedId = maskAccountId(item.account_id, role);
          const isSelected = selectedAccountId === item.account_id;
          const isExpanded = Boolean(expandedShap[item.account_id]);
          const shownShap = isExpanded
            ? item.shap_reasons
            : item.shap_reasons.slice(0, 3);

          return (
            <article
              key={item.account_id}
              data-testid={`alert-card-${item.account_id}`}
              className={`rounded-xl border p-4 transition-all obsidian-glass ${
                isSelected
                  ? "border-crimson-500 shadow-laser"
                  : item.risk_level === "HIGH"
                    ? "border-crimson-500/35 hover:border-crimson-500/70"
                    : "border-chrome-600/35 hover:border-chrome-400/50"
              }`}
            >
              {/* Top Row: Identity, Alert Summary, Score & Inspect */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-[280px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-chrome-500 w-6">
                      #{idx + 1}
                    </span>
                    <h3 className="text-base font-bold font-mono text-chrome-100">
                      {maskedId}
                    </h3>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${roleBadge.className}`}
                    >
                      {roleBadge.label}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${riskBadgeClass(
                        item.risk_level
                      )}`}
                    >
                      {item.risk_level}
                    </span>
                    {item.rules.map((r) => (
                      <span
                        key={r.name}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-obsidian-950 border border-chrome-600/45 text-chrome-300"
                      >
                        {r.name}
                      </span>
                    ))}
                  </div>

                  {/* HIGH RISK Alert Text from backend */}
                  <p
                    data-testid={`alert-text-${item.account_id}`}
                    className={`text-xs sm:text-sm flex items-start gap-2 ${
                      item.risk_level === "HIGH"
                        ? "text-red-200 font-medium"
                        : "text-chrome-300"
                    }`}
                  >
                    {item.risk_level === "HIGH" && (
                      <AlertTriangle className="w-4 h-4 text-crimson-400 shrink-0 mt-0.5" />
                    )}
                    <span>{item.alert_text}</span>
                  </p>

                  {/* Uniform 4-Metric Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs tabular-nums">
                    <div className="rounded-md bg-obsidian-950/90 border border-chrome-600/30 px-2.5 py-1.5">
                      <div className="text-[10px] uppercase text-chrome-500">
                        Inflow
                      </div>
                      <div className="font-mono font-semibold text-chrome-100">
                        {formatINR(item.inflow)}
                      </div>
                    </div>
                    <div className="rounded-md bg-obsidian-950/90 border border-chrome-600/30 px-2.5 py-1.5">
                      <div className="text-[10px] uppercase text-chrome-500">
                        Outflow
                      </div>
                      <div className="font-mono font-semibold text-chrome-100">
                        {formatINR(item.outflow)}
                      </div>
                    </div>
                    <div className="rounded-md bg-obsidian-950/90 border border-chrome-600/30 px-2.5 py-1.5">
                      <div className="text-[10px] uppercase text-chrome-500">
                        Pass-Through (PTR)
                      </div>
                      <div className="font-mono font-semibold text-crimson-300">
                        {formatPtr(item.ptr)}
                      </div>
                    </div>
                    <div className="rounded-md bg-obsidian-950/90 border border-chrome-600/30 px-2.5 py-1.5">
                      <div className="text-[10px] uppercase text-chrome-500">
                        Dwell Time
                      </div>
                      <div className="font-mono text-chrome-200">
                        {item.dwell_minutes !== null
                          ? `${item.dwell_minutes} min`
                          : "—"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Risk Score + Inspect button */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="text-[10px] uppercase tracking-wider text-chrome-400">
                      Risk Score
                    </div>
                    <div
                      data-testid={`alert-score-${item.account_id}`}
                      className={`text-2xl font-extrabold font-mono leading-tight ${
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

                  <button
                    type="button"
                    onClick={() => onInspectAccount(item.account_id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian-950 hover:bg-crimson-500/20 border border-chrome-600/60 hover:border-crimson-500 text-xs font-medium text-chrome-200 hover:text-crimson-300 px-3 py-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  >
                    <span>Inspect in Graph</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* SHAP Top Reasons (Uniform 3-Column Grid) */}
              {shownShap.length > 0 && (
                <div className="mt-3.5 pt-3 border-t border-chrome-600/30">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-chrome-400">
                      SHAP Feature Attributions (% contribution)
                    </span>
                    {item.shap_reasons.length > 3 && (
                      <button
                        type="button"
                        onClick={() => toggleShapExpand(item.account_id)}
                        className="inline-flex items-center gap-1 text-[11px] text-chrome-300 hover:text-white focus:outline-none focus:ring-2 focus:ring-crimson-500 rounded px-1"
                      >
                        <span>
                          {isExpanded
                            ? "Show top 3"
                            : `Show all ${item.shap_reasons.length}`}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {shownShap.map((reason) => {
                      const isPositive = reason.shap_value >= 0;
                      const widthPct = Math.min(
                        100,
                        Math.max(2, reason.contribution_pct)
                      );
                      return (
                        <div
                          key={reason.feature}
                          className="rounded-lg bg-obsidian-950 border border-chrome-600/35 px-3 py-2 tabular-nums"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono text-chrome-200">
                              {reason.feature}
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                isPositive
                                  ? "text-crimson-400"
                                  : "text-chrome-300"
                              }`}
                            >
                              {reason.contribution_pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-obsidian-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isPositive ? "bg-crimson-500" : "bg-chrome-300"
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between text-[10px] text-chrome-400 font-mono">
                            <span>val={reason.value.toFixed(3)}</span>
                            <span>
                              φ={reason.shap_value >= 0 ? "+" : ""}
                              {reason.shap_value.toFixed(3)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
