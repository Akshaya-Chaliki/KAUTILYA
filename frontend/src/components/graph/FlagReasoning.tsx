import React, { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, Scale, ShieldAlert } from "lucide-react";
import type { RuleFlag, ShapReason } from "../../api/types";
import { describeRule, describeShapFeature } from "../../utils/xaiExplainer";

interface FlagReasoningProps {
  rules: RuleFlag[];
  shapReasons: ShapReason[];
  modelName?: string;
  explanationMethod?: string;
  fallbackUsed?: boolean;
}

export const FlagReasoning: React.FC<FlagReasoningProps> = ({
  rules,
  shapReasons,
  modelName,
  explanationMethod,
  fallbackUsed = false,
}) => {
  const sortedShap = useMemo(
    () =>
      [...shapReasons].sort(
        (a, b) => Math.abs(b.contribution_pct) - Math.abs(a.contribution_pct)
      ),
    [shapReasons]
  );

  const methodLabel = explanationMethod || "logistic contribution";

  return (
    <section
      aria-label="Why It Was Flagged"
      className="flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] pb-1.5">
        <h3 className="text-[13px] font-semibold text-[var(--ink)]">
          Why it was flagged
        </h3>
        {modelName && (
          <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
            {modelName}
            {fallbackUsed ? " · fallback" : ""}
          </span>
        )}
      </div>

      {/* Deterministic Rules */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--critical-text)]" />
            <span>Suspicious Behavior Signals ({rules.length})</span>
          </span>
        </div>

        {rules.length === 0 ? (
          <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/55 px-3 py-2 text-[12px] text-[var(--ink-muted)]">
            No deterministic rules triggered for this entity.
          </div>
        ) : (
          <ul className="space-y-2">
            {rules.map((r) => {
              const desc = describeRule(r.name, r.reason);
              return (
                <li
                  key={r.name}
                  className="rounded-[var(--r-input)] border border-[var(--critical-rule)] bg-[var(--critical-tint)]/35 border-l-[3px] border-l-[var(--critical-text)] px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--ink)]">
                      {desc.title}
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-[var(--critical-rule)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--critical-text)]">
                      {desc.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                    <span className="text-[var(--ink)]">{desc.plainSummary}</span>{" "}
                    ({desc.evidenceDetail})
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Model Feature Attributions */}
      <div className="space-y-2.5 tabular-nums pt-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
          <Scale className="w-3.5 h-3.5 text-[var(--violet)] shrink-0" />
          <span>What raised or lowered the score ({methodLabel})</span>
        </div>

        {sortedShap.length === 0 ? (
          <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/55 px-3 py-2 text-[12px] text-[var(--ink-muted)]">
            No {methodLabel} attributions available.
          </div>
        ) : (
          <div className="space-y-2">
            {sortedShap.map((s) => {
              const desc = describeShapFeature(s);
              const barWidth = Math.min(100, desc.contributionPct);
              return (
                <div
                  key={s.feature}
                  className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/45 px-2.5 py-2 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[var(--ink)]">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="font-semibold text-[12px] truncate">
                        {desc.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                        ({desc.formattedValue})
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold shrink-0 ${desc.increasesRisk
                        ? "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]"
                        : "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
                        }`}
                    >
                      {s.shap_value === 0 ? null : desc.increasesRisk ? (
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{desc.contributionPct.toFixed(1)}%</span>
                    </span>
                  </div>

                  <div className="h-1.5 w-full bg-[var(--surface)] rounded-full overflow-hidden border border-[var(--hairline)]/60">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${desc.increasesRisk
                        ? "bg-[var(--critical-text)]"
                        : "bg-[var(--verified-text)]"
                        }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                    {s.method === "xgboost_tree_shap" && <strong>SHAP {desc.shapDeltaFormatted} · </strong>}{desc.plainExplanation}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};