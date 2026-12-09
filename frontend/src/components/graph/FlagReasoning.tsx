import React, { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, Scale, ShieldAlert } from "lucide-react";
import type { RuleFlag, ShapReason } from "../../api/types";
import { describeRule, describeShapFeature } from "../../utils/xaiExplainer";

interface FlagReasoningProps {
  rules: RuleFlag[];
  shapReasons: ShapReason[];
}

export const FlagReasoning: React.FC<FlagReasoningProps> = ({
  rules,
  shapReasons,
}) => {
  const sortedShap = useMemo(
    () =>
      [...shapReasons].sort(
        (a, b) => Math.abs(b.contribution_pct) - Math.abs(a.contribution_pct)
      ),
    [shapReasons]
  );

  return (
    <section
      aria-label="Why It Was Flagged"
      className="flex flex-col gap-2"
    >
      <h3 className="border-b border-[var(--hairline)] pb-1 text-[13px] font-semibold text-[var(--ink)]">
        Why it was flagged
      </h3>

      {/* Fired Rules */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
          <ShieldAlert className="w-3.5 h-3.5 text-[var(--critical-text)]" />
          <span>Suspicious Behavior Signals ({rules.length})</span>
        </div>
        {rules.length === 0 ? (
          <div className="border-b border-[var(--hairline)] pb-2 text-xs text-[var(--ink-muted)]">
            No deterministic rules triggered for this entity.
          </div>
        ) : (
          <ul className="space-y-2">
            {rules.map((r) => {
              const desc = describeRule(r.name, r.reason);
              return (
                <li key={r.name} className="border-b border-[var(--hairline)] pb-2 text-sm space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {desc.title}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-[var(--r-input)] bg-[var(--critical-tint)] text-[var(--critical-text)]">
                      {desc.category}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink)] leading-snug">
                    {desc.plainSummary} ({desc.evidenceDetail})
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* SHAP Feature Attributions */}
      <div className="space-y-2.5 tabular-nums pt-1">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
          <Scale className="w-3.5 h-3.5 text-[var(--violet)]" />
          <span>What raised or lowered the score (SHAP)</span>
        </div>
        {sortedShap.length === 0 ? (
          <div className="border-b border-[var(--hairline)] pb-2 text-xs text-[var(--ink-muted)]">
            No SHAP attributions available.
          </div>
        ) : (
          <div className="border-b border-[var(--hairline)] pb-2 space-y-3">
            {sortedShap.map((s) => {
              const desc = describeShapFeature(s);
              return (
                <div key={s.feature} className="text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[var(--ink)]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold truncate">{desc.label}</span>
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        ({desc.formattedValue})
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${desc.increasesRisk ? "text-[var(--critical-text)]" : "text-[var(--ink)]"
                        }`}
                    >
                      {desc.increasesRisk ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      <span>{desc.contributionPct.toFixed(1)}%</span>
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${desc.increasesRisk ? "bg-[var(--critical-text)]" : "bg-[var(--ink-muted)]"
                        }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(4, desc.contributionPct)
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                    {desc.plainExplanation}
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