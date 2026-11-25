import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, Filter, ShieldAlert } from "lucide-react";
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
      className: "bg-gold-500/20 text-gold-400 border-gold-500/40",
    };
  }
  switch (item.role) {
    case "mule":
      return {
        label: "Mule",
        className: "bg-red-500/20 text-red-300 border-red-500/40",
      };
    case "company":
      return {
        label: "Shell / Mixer",
        className: "bg-amber-500/20 text-amber-300 border-amber-500/40",
      };
    case "victim":
      return {
        label: "Victim",
        className: "bg-sky-500/20 text-sky-300 border-sky-500/40",
      };
    case "offramp":
      return {
        label: "Off-Ramp",
        className: "bg-purple-500/20 text-purple-300 border-purple-500/40",
      };
    default:
      return {
        label: item.role,
        className: "bg-slate-700/50 text-slate-300 border-slate-600",
      };
  }
}

function riskBadgeClass(level: string): string {
  if (level === "HIGH") {
    return "bg-risk-high/20 text-red-300 border-risk-high/50";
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

  return (
    <section aria-label="Alert queue and case overview" className="space-y-5">
      {/* Case Overview Banner */}
      <div className="rounded-xl bg-navy-900/80 border border-navy-700/80 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-400">
            <ShieldAlert className="w-4 h-4" />
            <span>Ranked Suspicious Account Queue</span>
          </div>
          <h2 className="text-lg font-bold text-white">
            {highRiskAlerts.length} High-Risk Accounts Flagged across{" "}
            {alerts.length} Entities
          </h2>
          <p className="text-xs text-slate-400">
            Accounts ranked descending by risk score. Every score and SHAP
            feature contribution is computed by the backend ML/logistic core.
          </p>
        </div>

        {/* Role / Severity Filters */}
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter alerts">
          <Filter className="w-4 h-4 text-slate-400 mr-1" />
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
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                filter === key
                  ? "bg-teal-500/20 border-teal-500 text-teal-300"
                  : "bg-navy-950/70 border-navy-700 text-slate-300 hover:bg-navy-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Alert Cards */}
      <div className="space-y-3" data-testid="alert-queue-list">
        {filtered.map((item, idx) => {
          const roleBadge = displayAccountRole(item, topCollector);
          const maskedId = maskAccountId(item.account_id, role);
          const isSelected = selectedAccountId === item.account_id;

          return (
            <article
              key={item.account_id}
              data-testid={`alert-card-${item.account_id}`}
              className={`rounded-xl border p-5 transition-colors ${
                isSelected
                  ? "bg-navy-800/90 border-teal-500"
                  : "bg-navy-900/75 border-navy-700/80 hover:border-navy-600"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-mono text-slate-400">
                      #{idx + 1}
                    </span>
                    <h3 className="text-base font-bold font-mono text-white">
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
                  </div>

                  {/* HIGH RISK Alert Text from backend */}
                  <p
                    data-testid={`alert-text-${item.account_id}`}
                    className={`text-sm flex items-start gap-2 ${
                      item.risk_level === "HIGH"
                        ? "text-red-200 font-medium"
                        : "text-slate-300"
                    }`}
                  >
                    {item.risk_level === "HIGH" && (
                      <AlertTriangle className="w-4 h-4 text-risk-high shrink-0 mt-0.5" />
                    )}
                    <span>{item.alert_text}</span>
                  </p>

                  {/* Metrics Row */}
                  <div className="flex flex-wrap gap-5 pt-1 text-xs text-slate-300">
                    <div>
                      <span className="text-slate-400">Inflow: </span>
                      <span className="font-mono font-semibold text-white">
                        {formatINR(item.inflow)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Outflow: </span>
                      <span className="font-mono font-semibold text-white">
                        {formatINR(item.outflow)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">PTR: </span>
                      <span className="font-mono font-semibold text-teal-400">
                        {formatPtr(item.ptr)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Dwell: </span>
                      <span className="font-mono text-slate-200">
                        {item.dwell_minutes !== null
                          ? `${item.dwell_minutes} min`
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Risk Score + Inspect button */}
                <div className="flex flex-col items-end gap-3">
                  <div className="text-right">
                    <div className="text-[11px] uppercase tracking-wide text-slate-400">
                      Risk Score
                    </div>
                    <div
                      data-testid={`alert-score-${item.account_id}`}
                      className={`text-2xl font-bold font-mono ${
                        item.risk_level === "HIGH"
                          ? "text-risk-high"
                          : item.risk_level === "MEDIUM"
                            ? "text-gold-400"
                            : "text-emerald-400"
                      }`}
                    >
                      {formatScore(item.risk_score)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectAccount(item.account_id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-navy-950 hover:bg-teal-500/15 border border-navy-600 hover:border-teal-500 text-xs font-medium text-teal-300 px-3 py-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <span>Inspect in Graph</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* SHAP Top Reasons (Percent Contribution Bars) */}
              {item.shap_reasons.length > 0 && (
                <div className="mt-4 pt-3 border-t border-navy-700/70">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    SHAP Top Feature Attributions (% contribution)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {item.shap_reasons.map((reason) => {
                      const isPositive = reason.shap_value >= 0;
                      const widthPct = Math.min(100, Math.max(2, reason.contribution_pct));
                      return (
                        <div
                          key={reason.feature}
                          className="rounded-lg bg-navy-950/75 border border-navy-700/60 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono text-slate-200">
                              {reason.feature}
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                isPositive ? "text-risk-high" : "text-teal-400"
                              }`}
                            >
                              {reason.contribution_pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-navy-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isPositive ? "bg-risk-high" : "bg-teal-500"
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between text-[10px] text-slate-400 font-mono">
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
