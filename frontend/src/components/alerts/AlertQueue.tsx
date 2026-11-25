import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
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
              Sorted descending by risk score. Click{" "}
              <strong className="text-chrome-200">Inspect in Graph</strong> on
              any account to jump directly to its node and legal citations.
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
            increases fraud risk · <strong className="text-chrome-200">Silver</strong>{" "}
            reduces risk
          </span>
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
              className={`rounded-xl border p-5 transition-all obsidian-glass ${
                isSelected
                  ? "border-crimson-500 shadow-laser"
                  : "border-chrome-600/40 hover:border-chrome-400/55"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-mono text-chrome-500">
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
                    className={`text-sm flex items-start gap-2 ${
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

                  {/* Metrics Row */}
                  <div className="flex flex-wrap gap-5 pt-1 text-xs text-chrome-300">
                    <div>
                      <span className="text-chrome-400">Inflow: </span>
                      <span className="font-mono font-semibold text-chrome-100">
                        {formatINR(item.inflow)}
                      </span>
                    </div>
                    <div>
                      <span className="text-chrome-400">Outflow: </span>
                      <span className="font-mono font-semibold text-chrome-100">
                        {formatINR(item.outflow)}
                      </span>
                    </div>
                    <div>
                      <span className="text-chrome-400">PTR: </span>
                      <span className="font-mono font-semibold text-crimson-300">
                        {formatPtr(item.ptr)}
                      </span>
                    </div>
                    <div>
                      <span className="text-chrome-400">Dwell: </span>
                      <span className="font-mono text-chrome-200">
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
                    <div className="text-[11px] uppercase tracking-wide text-chrome-400">
                      Risk Score
                    </div>
                    <div
                      data-testid={`alert-score-${item.account_id}`}
                      className={`text-2xl font-extrabold font-mono ${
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

              {/* SHAP Top Reasons (Percent Contribution Bars) */}
              {item.shap_reasons.length > 0 && (
                <div className="mt-4 pt-3 border-t border-chrome-600/35">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-chrome-400 mb-2">
                    SHAP Top Feature Attributions (% contribution)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {item.shap_reasons.map((reason) => {
                      const isPositive = reason.shap_value >= 0;
                      const widthPct = Math.min(
                        100,
                        Math.max(2, reason.contribution_pct)
                      );
                      return (
                        <div
                          key={reason.feature}
                          className="rounded-lg bg-obsidian-950 border border-chrome-600/35 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono text-chrome-200">
                              {reason.feature}
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                isPositive ? "text-crimson-400" : "text-chrome-300"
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
