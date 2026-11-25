import React from "react";
import { Clock, TrendingDown } from "lucide-react";
import type { WhatIfResponse } from "../../api/types";
import { formatINR } from "../../utils/format";
import { Tooltip } from "../common/Tooltip";

interface WhatIfPanelProps {
  delayHours: number;
  whatIf: WhatIfResponse | null;
  whatIfCurve?: WhatIfResponse[];
  totalRecoverable?: number;
  onDelayChange: (hours: number) => void;
}

function normalizeWhatIfPoint(
  point: WhatIfResponse,
  totalRecoverable?: number
): {
  recoverableNow: number;
  recoverableAfterDelay: number;
  leakageLoss: number;
  leakagePct: number;
  retainedPct: number;
} {
  const cap =
    typeof totalRecoverable === "number" && totalRecoverable >= 0
      ? totalRecoverable
      : point.immediate_recoverable;
  const recoverableNow = Math.min(point.immediate_recoverable, cap);
  const ratio =
    point.immediate_recoverable > 0
      ? point.delayed_recoverable / point.immediate_recoverable
      : 1;
  const recoverableAfterDelay = Math.min(
    recoverableNow,
    Math.max(0, Math.round(recoverableNow * ratio))
  );
  const leakageLoss = Math.max(0, recoverableNow - recoverableAfterDelay);
  const leakagePct =
    recoverableNow > 0
      ? Math.round((leakageLoss / recoverableNow) * 1000) / 10
      : 0;
  const retainedPct =
    recoverableNow > 0
      ? Math.round((recoverableAfterDelay / recoverableNow) * 100)
      : 100;

  return {
    recoverableNow,
    recoverableAfterDelay,
    leakageLoss,
    leakagePct,
    retainedPct,
  };
}

export const WhatIfPanel: React.FC<WhatIfPanelProps> = ({
  delayHours,
  whatIf,
  whatIfCurve,
  totalRecoverable,
  onDelayChange,
}) => {
  const metrics = whatIf
    ? normalizeWhatIfPoint(whatIf, totalRecoverable)
    : null;

  // Build SVG line chart points across 0..8h
  const chartPoints = (() => {
    const sourcePoints =
      whatIfCurve && whatIfCurve.length >= 2
        ? whatIfCurve
        : whatIf
          ? [whatIf]
          : [];
    if (sourcePoints.length === 0) return [];
    return sourcePoints.map((pt) => ({
      hour: pt.delay_hours,
      ...normalizeWhatIfPoint(pt, totalRecoverable),
    }));
  })();

  const maxChartAmount = Math.max(
    1,
    metrics?.recoverableNow ?? totalRecoverable ?? 1
  );

  const svgPoints = chartPoints
    .map((pt) => {
      const x = 16 + (pt.hour / 8) * 268;
      const y = 76 - (pt.recoverableAfterDelay / maxChartAmount) * 60;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="k-card space-y-5 tabular-nums">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-[#F1F5F9]">
            <Clock className="w-4 h-4 text-[#22D3EE]" />
            <Tooltip term="Golden Hour">
              <span>What-If Delay Simulator</span>
            </Tooltip>
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">
            Capped at current Held Balance ({formatINR(totalRecoverable ?? 0)});
            post-delay retention mirrors backend ledger replay.
          </p>
        </div>

        <span className="font-mono text-sm font-semibold text-[#22D3EE] bg-[#0B0F17] border border-[#263045] rounded-xl px-3 py-1.5">
          {delayHours.toFixed(1)}h ({Math.round(delayHours * 60)}m)
        </span>
      </div>

      {/* Styled Dark Range Slider */}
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
          className="kautilya-slider"
        />
        <div className="flex justify-between text-xs font-mono text-[#94A3B8]">
          <span>0h</span>
          <span>2h</span>
          <span>4h</span>
          <span>6h</span>
          <span>8h</span>
        </div>
      </div>

      {metrics && whatIf && (
        <div className="space-y-4">
          {/* 3 Result Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#0B0F17] border border-[#263045] p-3.5 space-y-1">
              <div className="text-xs text-[#94A3B8]">Recoverable now</div>
              <div
                data-testid="whatif-immediate"
                className="text-base font-bold font-mono text-[#10B981]"
              >
                {formatINR(metrics.recoverableNow)}
              </div>
              <div className="text-xs font-mono text-[#10B981]">Baseline 100%</div>
            </div>

            <div className="rounded-xl bg-[#0B0F17] border border-[#263045] p-3.5 space-y-1">
              <div className="text-xs text-[#94A3B8]">
                Recoverable after delay
              </div>
              <div
                data-testid="whatif-delayed"
                className="text-base font-bold font-mono text-[#F1F5F9]"
              >
                {formatINR(metrics.recoverableAfterDelay)}
              </div>
              <div className="text-xs font-mono text-[#22D3EE]">
                {metrics.retainedPct}% retained
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F17] border border-[#EF4444]/40 p-3.5 space-y-1">
              <div className="text-xs text-[#94A3B8]">Leakage loss</div>
              <div
                data-testid="whatif-leakage"
                className="text-base font-bold font-mono text-[#EF4444]"
              >
                {formatINR(metrics.leakageLoss)} ({metrics.leakagePct.toFixed(1)}
                %)
              </div>
              <div className="text-xs font-mono text-[#EF4444]">
                -{metrics.leakagePct.toFixed(1)}% delta
              </div>
            </div>
          </div>

          {/* Consistent Retained Share Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[#94A3B8]">
              <span>Retained Share of Recoverable Balance</span>
              <span
                data-testid="whatif-retained-pct"
                className="font-mono font-semibold text-[#F1F5F9]"
              >
                {metrics.retainedPct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#EF4444]/25 overflow-hidden">
              <div
                className="h-full bg-[#22D3EE] transition-all duration-200"
                style={{ width: `${metrics.retainedPct}%` }}
              />
            </div>
          </div>

          {/* Small Line Chart of Recoverable vs Delay Hours */}
          {chartPoints.length >= 2 && (
            <div className="rounded-xl bg-[#0B0F17] border border-[#263045] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#CBD5E1]">
                  <TrendingDown className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>Recoverable Curve (0h – 8h)</span>
                </span>
                <span className="font-mono">
                  Peak {formatINR(metrics.recoverableNow)}
                </span>
              </div>
              <svg
                data-testid="whatif-decay-chart"
                viewBox="0 0 300 92"
                className="w-full h-24 overflow-visible"
                role="img"
                aria-label="Recoverable balance versus freeze delay hours"
              >
                <line
                  x1="16"
                  y1="16"
                  x2="284"
                  y2="16"
                  stroke="#263045"
                  strokeDasharray="3 3"
                />
                <line
                  x1="16"
                  y1="46"
                  x2="284"
                  y2="46"
                  stroke="#263045"
                  strokeDasharray="3 3"
                />
                <line x1="16" y1="76" x2="284" y2="76" stroke="#263045" />
                <polyline
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={svgPoints}
                />
                {chartPoints.map((pt) => {
                  const cx = 16 + (pt.hour / 8) * 268;
                  const cy =
                    76 - (pt.recoverableAfterDelay / maxChartAmount) * 60;
                  return (
                    <circle
                      key={pt.hour}
                      cx={cx}
                      cy={cy}
                      r={Math.abs(pt.hour - delayHours) < 0.3 ? 4.5 : 3}
                      fill={
                        Math.abs(pt.hour - delayHours) < 0.3
                          ? "#F1F5F9"
                          : "#22D3EE"
                      }
                      stroke="#0B0F17"
                      strokeWidth="1.5"
                    />
                  );
                })}
                <text x="16" y="89" fill="#94A3B8" fontSize="10">
                  0h
                </text>
                <text x="145" y="89" fill="#94A3B8" fontSize="10">
                  4h
                </text>
                <text x="272" y="89" fill="#94A3B8" fontSize="10">
                  8h
                </text>
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
