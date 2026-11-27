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
        (a, b) => b.contribution_pct - a.contribution_pct
      ),
    [shapReasons]
  );

  return (
    <section
      aria-label="Why It Was Flagged"
      className="k-inspector-col flex flex-col gap-3.5 min-h-0"
    >
      <div className="pb-2 border-b border-white/[0.08] shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#94A3B8]">
          Reasoning · Why It Was Flagged
        </div>
      </div>

      {/* Fired Rules */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
          <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444]" />
          <span>Suspicious Behavior Signals ({rules.length})</span>
        </div>
        {rules.length === 0 ? (
          <div className="k-tile !p-3 text-xs text-[#94A3B8]">
            No deterministic rules triggered for this entity.
          </div>
        ) : (
          <ul className="space-y-2">
            {rules.map((r) => {
              const desc = describeRule(r.name, r.reason);
              return (
                <li key={r.name} className="k-tile !p-3 text-sm space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F1F5F9]">
                      {desc.title}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#EF4444]/15 text-[#FCA5A5]">
                      {desc.category}
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] leading-snug">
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
        <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
          <Scale className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Why AI Scored This Risk (SHAP)</span>
        </div>
        {sortedShap.length === 0 ? (
          <div className="k-tile !p-3 text-xs text-[#94A3B8]">
            No SHAP attributions available.
          </div>
        ) : (
          <div className="k-tile !p-3 space-y-3">
            {sortedShap.map((s) => {
              const desc = describeShapFeature(s);
              return (
                <div key={s.feature} className="text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[#E2E8F0]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold truncate">{desc.label}</span>
                      <span className="font-mono text-[11px] text-[#8A9BB3]">
                        ({desc.formattedValue})
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono font-semibold shrink-0 ${
                        desc.increasesRisk ? "text-[#FCA5A5]" : "text-[#CBD5E1]"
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
                  <div className="h-2 w-full bg-[#0B0F17]/75 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        desc.increasesRisk ? "bg-[#EF4444]" : "bg-[#64748B]"
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(4, desc.contributionPct)
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#94A3B8] leading-snug">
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
