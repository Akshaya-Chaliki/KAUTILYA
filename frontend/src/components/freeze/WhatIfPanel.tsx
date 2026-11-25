import React, { useState } from "react";
import { Clock, TrendingDown } from "lucide-react";
import type { WhatIfResponse } from "../../api/types";
import { formatINR } from "../../utils/format";
import { Tooltip } from "../common/Tooltip";
import { PeakChart } from "@/components/ui/peak-chart";

interface WhatIfPanelProps {
  delayHours: number;
  whatIf: WhatIfResponse | null;
  whatIfCurve?: WhatIfResponse[];
  totalRecoverable?: number;
  onDelayChange: (hours: number) => void;
}

export function normalizeWhatIfPoint(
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
  const [peakMetricMode, setPeakMetricMode] = useState<string>("Retained %");

  const metrics = whatIf
    ? normalizeWhatIfPoint(whatIf, totalRecoverable)
    : null;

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

  // Full-width 240px SVG coordinate geometry
  const padL = 78;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const chartW = 720;
  const chartH = 240;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const xForHour = (h: number) => padL + (h / 8) * innerW;
  const yForAmt = (amt: number) =>
    padT + innerH - (amt / maxChartAmount) * innerH;

  const linePoints = chartPoints
    .map(
      (pt) =>
        `${xForHour(pt.hour).toFixed(1)},${yForAmt(pt.recoverableAfterDelay).toFixed(1)}`
    )
    .join(" ");

  // Shaded leakage polygon between top baseline (y = padT) and the decay line
  const leakagePolygonPoints =
    chartPoints.length >= 2
      ? [
        `${xForHour(chartPoints[0].hour).toFixed(1)},${padT}`,
        `${xForHour(chartPoints[chartPoints.length - 1].hour).toFixed(1)},${padT}`,
        ...[...chartPoints]
          .reverse()
          .map(
            (pt) =>
              `${xForHour(pt.hour).toFixed(1)},${yForAmt(pt.recoverableAfterDelay).toFixed(1)}`
          ),
      ].join(" ")
      : "";

  const markerX = xForHour(delayHours);
  const markerY = metrics ? yForAmt(metrics.recoverableAfterDelay) : padT;

  return (
    <div className="k-card space-y-6 tabular-nums">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-[#F1F5F9]">
            <Clock className="w-4 h-4 text-[#22D3EE]" />
            <Tooltip term="Golden Hour">
              <span>What-If Delay Simulator</span>
            </Tooltip>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            Models fund leakage across 0–8 hours capped cleanly at current
            Recoverable Held ({formatINR(totalRecoverable ?? 0)}).
          </p>
        </div>

        <span className="font-mono text-sm font-semibold text-[#22D3EE] bg-[#1A2233] rounded-xl px-3.5 py-2">
          Delay: {delayHours.toFixed(1)}h ({Math.round(delayHours * 60)} min)
        </span>
      </div>

      {/* Styled Dark Slider */}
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
          <span>0h (Now)</span>
          <span>2h</span>
          <span>4h</span>
          <span>6h</span>
          <span>8h</span>
        </div>
      </div>

      {metrics && whatIf && (
        <>
          {/* 3 Result Cards — Filled Tiles */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="k-tile p-4 space-y-1">
              <div className="text-xs font-medium text-[#94A3B8]">
                Recoverable now (0h)
              </div>
              <div
                data-testid="whatif-immediate"
                className="text-xl font-bold font-mono text-[#10B981]"
              >
                {formatINR(metrics.recoverableNow)}
              </div>
              <div className="text-xs font-medium text-[#10B981]">
                100% of current held pool
              </div>
            </div>

            <div className="k-tile p-4 space-y-1">
              <div className="text-xs font-medium text-[#94A3B8]">
                Recoverable after delay ({delayHours.toFixed(1)}h)
              </div>
              <div
                data-testid="whatif-delayed"
                className="text-xl font-bold font-mono text-[#F1F5F9]"
              >
                {formatINR(metrics.recoverableAfterDelay)}
              </div>
              <div
                data-testid="whatif-retained-pct"
                className="text-xs font-medium text-[#22D3EE]"
              >
                {metrics.retainedPct}% Retained after delay
              </div>
            </div>

            <div className="k-tile p-4 space-y-1">
              <div className="text-xs font-medium text-[#94A3B8]">
                Leakage loss
              </div>
              <div
                data-testid="whatif-leakage"
                className="text-xl font-bold font-mono text-[#EF4444]"
              >
                {formatINR(metrics.leakageLoss)} ({metrics.leakagePct.toFixed(1)}
                %)
              </div>
              <div className="text-xs font-medium text-[#EF4444]">
                -{metrics.leakagePct.toFixed(1)}% lost to off-ramp
              </div>
            </div>
          </div>

          {/* PeakChart + Interactive 0h–8h Delay Decay Graph */}
          {chartPoints.length >= 2 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <div
                data-testid="whatif-peak-chart"
                className="xl:col-span-5 rounded-2xl bg-[#08101a] border border-white/[0.06] p-4 flex items-center justify-center overflow-hidden min-h-[420px]"
              >
                <PeakChart
                  width={296}
                  accent="#22D3EE"
                  data={
                    peakMetricMode === "Held (₹L)"
                      ? chartPoints.map((pt) =>
                          Number((pt.recoverableAfterDelay / 100_000).toFixed(2))
                        )
                      : chartPoints.map((pt) => pt.retainedPct)
                  }
                  labels={chartPoints.map((pt) => `${pt.hour}h delay`)}
                  value={
                    peakMetricMode === "Held (₹L)"
                      ? Number(
                          (metrics.recoverableAfterDelay / 100_000).toFixed(2)
                        )
                      : metrics.retainedPct
                  }
                  valueSuffix={peakMetricMode === "Held (₹L)" ? "L" : "%"}
                  decimals={peakMetricMode === "Held (₹L)" ? 2 : 0}
                  title={
                    delayHours === 0
                      ? "Golden-Hour Peak Held"
                      : `Retained at ${delayHours.toFixed(1)}h`
                  }
                  caption={`${formatINR(metrics.recoverableAfterDelay)} of ${formatINR(metrics.recoverableNow)} held`}
                  updatedText={`Delay ${delayHours.toFixed(1)}h · Peak 0h`}
                  trend={delayHours === 0 ? "up" : "down"}
                  periods={["Retained %", "Held (₹L)"]}
                  period={peakMetricMode}
                  onPeriodChange={setPeakMetricMode}
                  formatValue={(v) =>
                    peakMetricMode === "Held (₹L)"
                      ? `₹${v.toFixed(2)}L`
                      : `${Math.round(v)}%`
                  }
                  font="Inter, system-ui, -apple-system, sans-serif"
                />
              </div>

              <div className="xl:col-span-7 rounded-2xl bg-[#0B0F17] border border-white/[0.06] p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                    <TrendingDown className="w-4 h-4 text-[#22D3EE]" />
                    <span>Recoverable Funds vs. Freeze Delay (0h – 8h)</span>
                  </span>
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#22D3EE] inline-block" />
                      <span>Retained balance</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-sm bg-[#EF4444]/25 border border-[#EF4444]/60 inline-block" />
                      <span>Shaded leakage loss</span>
                    </span>
                  </div>
                </div>

                <svg
                  data-testid="whatif-decay-chart"
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-[240px]"
                  role="img"
                  aria-label="Recoverable balance versus freeze delay hours"
                >
                  {/* Y-axis gridlines & labels */}
                  {[1, 0.5, 0].map((frac) => {
                    const yVal = padT + innerH * (1 - frac);
                    const rupeeLabel = formatINR(
                      Math.round(maxChartAmount * frac)
                    );
                    return (
                      <g key={frac}>
                        <line
                          x1={padL}
                          y1={yVal}
                          x2={chartW - padR}
                          y2={yVal}
                          stroke="rgba(255,255,255,0.08)"
                          strokeDasharray={frac === 0 ? undefined : "4 4"}
                        />
                        <text
                          x={padL - 8}
                          y={yVal + 4}
                          textAnchor="end"
                          fill="#94A3B8"
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {rupeeLabel}
                        </text>
                      </g>
                    );
                  })}

                  {/* Y-axis line */}
                  <line
                    x1={padL}
                    y1={padT}
                    x2={padL}
                    y2={padT + innerH}
                    stroke="rgba(255,255,255,0.12)"
                  />

                  {/* Shaded Leakage Area between baseline max and curve */}
                  {leakagePolygonPoints && (
                    <polygon
                      points={leakagePolygonPoints}
                      fill="rgba(239, 68, 68, 0.16)"
                      className="k-chart-area-fade"
                    />
                  )}

                  {/* Decay Line */}
                  <polyline
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={linePoints}
                    className="k-chart-line-draw"
                  />

                  {/* Vertical marker at current selected delay */}
                  <line
                    x1={markerX}
                    y1={padT}
                    x2={markerX}
                    y2={padT + innerH}
                    stroke="#22D3EE"
                    strokeDasharray="3 3"
                    strokeOpacity={0.65}
                  />

                  {chartPoints.map((pt) => (
                    <circle
                      key={pt.hour}
                      cx={xForHour(pt.hour)}
                      cy={yForAmt(pt.recoverableAfterDelay)}
                      r={4}
                      fill="#22D3EE"
                      stroke="#0B0F17"
                      strokeWidth="2"
                    />
                  ))}

                  {/* Current Delay Marker */}
                  <circle
                    cx={markerX}
                    cy={markerY}
                    r={6}
                    fill="#F1F5F9"
                    stroke="#22D3EE"
                    strokeWidth="3"
                  />

                  {/* X-axis tick labels */}
                  {[0, 2, 4, 6, 8].map((h) => (
                    <text
                      key={h}
                      x={xForHour(h)}
                      y={chartH - 10}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {h}h
                    </text>
                  ))}
                </svg>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
                  <span className="text-[#94A3B8]">
                    Jump to Golden-Hour milestone:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {chartPoints.map((pt) => {
                      const active = Math.abs(pt.hour - delayHours) < 0.01;
                      return (
                        <button
                          key={pt.hour}
                          type="button"
                          onClick={() => onDelayChange(pt.hour)}
                          className={`px-2.5 py-1 rounded-lg font-mono text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                            active
                              ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]"
                              : "bg-[#1A2233] text-[#CBD5E1] hover:text-[#22D3EE] border border-transparent"
                          }`}
                        >
                          {pt.hour}h ({pt.retainedPct}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
