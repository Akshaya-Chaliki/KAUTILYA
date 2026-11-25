import React from "react";
import { Clock } from "lucide-react";
import type { WhatIfResponse } from "../../api/types";
import { formatINR } from "../../utils/format";

interface WhatIfPanelProps {
  delayHours: number;
  whatIf: WhatIfResponse | null;
  onDelayChange: (hours: number) => void;
}

export const WhatIfPanel: React.FC<WhatIfPanelProps> = ({
  delayHours,
  whatIf,
  onDelayChange,
}) => {
  const retainedPct =
    whatIf && whatIf.immediate_recoverable > 0
      ? Math.round(
          (whatIf.delayed_recoverable / whatIf.immediate_recoverable) * 100
        )
      : 100;

  return (
    <div className="rounded-xl bg-obsidian-900 border border-chrome-600/45 p-5 space-y-4 shadow-chrome">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-crimson-400">
            <Clock className="w-4 h-4" />
            <span>Golden-Hour Freeze Delay Simulator (What-If)</span>
          </div>
          <p className="text-xs text-chrome-400 mt-1">
            Simulates discrete transaction ledger replay (`what_if`) via the
            backend API when freeze orders are delayed between 0 and 8 hours.
          </p>
        </div>
        <div className="font-mono text-sm font-bold text-chrome-100 bg-obsidian-950 border border-chrome-600/50 rounded-lg px-3 py-1.5">
          Delay: {delayHours.toFixed(1)} h ({Math.round(delayHours * 60)} min)
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="what-if-delay-slider" className="sr-only">
          Simulated Freezing Delay in Hours
        </label>
        <input
          id="what-if-delay-slider"
          type="range"
          min={0}
          max={8}
          step={0.5}
          value={delayHours}
          onChange={(e) => onDelayChange(Number(e.target.value))}
          className="w-full accent-crimson-500 cursor-pointer"
        />
        <div className="flex justify-between text-[11px] font-mono text-chrome-400">
          <span>0h (Immediate)</span>
          <span>2h</span>
          <span>4h</span>
          <span>6h</span>
          <span>8h</span>
        </div>
      </div>

      {whatIf && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-3">
              <div className="text-[11px] text-chrome-400">
                Immediate Freeze (0h)
              </div>
              <div
                data-testid="whatif-immediate"
                className="text-base font-bold font-mono text-chrome-100 mt-0.5"
              >
                {formatINR(whatIf.immediate_recoverable)}
              </div>
            </div>
            <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-3">
              <div className="text-[11px] text-chrome-400">
                Delayed Recoverable ({whatIf.delay_hours.toFixed(1)}h)
              </div>
              <div
                data-testid="whatif-delayed"
                className="text-base font-bold font-mono text-chrome-200 mt-0.5"
              >
                {formatINR(whatIf.delayed_recoverable)}
              </div>
            </div>
            <div className="rounded-lg bg-obsidian-950 border border-crimson-500/40 p-3">
              <div className="text-[11px] text-chrome-400">
                Off-Ramp Leakage Loss
              </div>
              <div
                data-testid="whatif-leakage"
                className="text-base font-bold font-mono text-crimson-400 mt-0.5"
              >
                {formatINR(whatIf.leakage)} ({whatIf.leakage_pct.toFixed(1)}%)
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-chrome-400">
              <span>Retained Share of Max Recoverable</span>
              <span className="font-mono text-chrome-200">{retainedPct}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-crimson-500/25 overflow-hidden">
              <div
                className="h-full bg-chrome-200 transition-all duration-200"
                style={{ width: `${retainedPct}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
