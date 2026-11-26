import React, { useMemo } from "react";
import { Scale, ShieldAlert } from "lucide-react";
import type { RuleFlag, ShapReason } from "../../api/types";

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
          <span>Fired Rules ({rules.length})</span>
        </div>
        {rules.length === 0 ? (
          <div className="k-tile !p-3 text-xs text-[#94A3B8]">
            No deterministic rules triggered for this entity.
          </div>
        ) : (
          <ul className="space-y-2">
            {rules.map((r) => (
              <li key={r.name} className="k-tile !p-3 text-sm space-y-0.5">
                <span className="font-mono text-xs font-semibold text-[#F87171]">
                  {r.name}
                </span>
                <p className="text-xs text-[#CBD5E1] leading-snug">{r.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* SHAP Feature Attributions */}
      <div className="space-y-2.5 tabular-nums pt-1">
        <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
          <Scale className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>SHAP Feature Attributions</span>
        </div>
        {sortedShap.length === 0 ? (
          <div className="k-tile !p-3 text-xs text-[#94A3B8]">
            No SHAP attributions available.
          </div>
        ) : (
          <div className="k-tile !p-3 space-y-2.5">
            {sortedShap.map((s) => (
              <div key={s.feature} className="text-xs space-y-1">
                <div className="flex justify-between font-mono text-[#E2E8F0]">
                  <span>{s.feature}</span>
                  <span>{s.contribution_pct.toFixed(1)}%</span>
                </div>
                <div className="h-2 w-full bg-[#0B0F17]/75 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      s.shap_value >= 0 ? "bg-[#EF4444]" : "bg-[#64748B]"
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(4, s.contribution_pct)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
