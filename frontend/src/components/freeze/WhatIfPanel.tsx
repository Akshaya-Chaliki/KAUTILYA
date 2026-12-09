import React, { useState } from "react";
import { AlertTriangle, Clock, ShieldCheck, TrendingDown } from "lucide-react";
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

const RESPONSE_SCENARIOS = [
  { hours: 0, label: "0h", caption: "Kautilya instant" },
  { hours: 2, label: "2h", caption: "Fast nodal desk" },
  { hours: 4, label: "4h", caption: "Manual email" },
  { hours: 6, label: "6h", caption: "Shift handover" },
  { hours: 8, label: "8h", caption: "Next morning" },
];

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
  const [hoverHour, setHoverHour] = useState<number | null>(null);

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

  // SVG coordinate geometry
  const padL = 78;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const chartW = 720;
  const chartH = 240;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const xForHour = (h: number) => padL + (h / 8) * innerW;
  const yForAmt = (amt: number) =>
    padT + innerH - (amt / maxChartAmount) * innerH;

  const sorted = [...chartPoints].sort((a, b) => a.hour - b.hour);
  const linePoints = sorted.map(
    (p) => `${xForHour(p.hour)},${yForAmt(p.recoverableAfterDelay)}`
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const hasLine = sorted.length >= 2;
  const retainedArea = hasLine
    ? `${linePoints.join(" ")} ${xForHour(last.hour)},${padT + innerH} ${xForHour(first.hour)},${padT + innerH}`
    : "";
  const leakageArea = hasLine
    ? `${xForHour(first.hour)},${padT} ${xForHour(last.hour)},${padT} ${[...linePoints].reverse().join(" ")}`
    : "";
  const hovered = sorted.find((p) => p.hour === hoverHour);

  const activeHour = hoverHour !== null ? hoverHour : delayHours;
  const activeAmt =
    hovered?.recoverableAfterDelay ?? metrics?.recoverableAfterDelay ?? 0;
  const markerX = xForHour(activeHour);
  const markerY = yForAmt(activeAmt);
  const activeRetainedPct =
    maxChartAmount > 0 ? Math.round((activeAmt / maxChartAmount) * 100) : 100;

  return (
    <div className="space-y-4 tabular-nums">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
            <Clock className="w-4 h-4 text-[var(--violet)]" />
            <Tooltip term="Golden Hour">
              <span>What-if delay simulator</span>
            </Tooltip>
          </div>
          <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
            See why Supervisor SLA speed matters: simulate how waiting hours
            before freezing drains the{" "}
            <strong className="text-[var(--ink)]">
              {formatINR(totalRecoverable ?? 0)}
            </strong>{" "}
            still held in bank accounts.
          </p>
        </div>

        <span className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink)]">
          Simulated delay:{" "}
          <strong className="text-[var(--violet)]">
            {delayHours.toFixed(1)}h
          </strong>{" "}
          ({Math.round(delayHours * 60)} min)
        </span>
      </div>

      {/* Real-world Police / Bank Response Scenario Presets */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {RESPONSE_SCENARIOS.map((sc) => {
          const active = Math.abs(delayHours - sc.hours) < 0.01;
          return (
            <button
              key={sc.hours}
              type="button"
              onClick={() => onDelayChange(sc.hours)}
              className={`rounded-[var(--r-input)] border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${active
                ? "border-[var(--violet)] bg-[var(--violet-tint)]/60"
                : "border-[var(--hairline)] bg-[var(--paper)] hover:border-[var(--hairline-strong)]"
                }`}
            >
              <div
                className={`text-[13px] font-semibold ${active ? "text-[var(--violet)]" : "text-[var(--ink)]"
                  }`}
              >
                {sc.label}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                {sc.caption}
              </div>
            </button>
          );
        })}
      </div>

      {/* Delay Slider */}
      <div className="space-y-1.5">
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
        <div className="flex justify-between text-[11px] text-[var(--ink-muted)]">
          <span>0h (Now)</span>
          <span>2h</span>
          <span>4h</span>
          <span>6h</span>
          <span>8h</span>
        </div>
      </div>

      {metrics && whatIf && (
        <>
          {/* Plain-English Cost-of-Waiting Verdict Banner */}
          <div
            role="note"
            className={`rounded-[var(--r-input)] border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] ${metrics.leakageLoss > 0
              ? "border-[var(--critical-rule)] bg-[var(--critical-tint)]/60 text-[var(--ink)]"
              : "border-[var(--verified-rule)] bg-[var(--verified-tint)]/60 text-[var(--ink)]"
              }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {metrics.leakageLoss > 0 ? (
                <AlertTriangle className="w-4 h-4 text-[var(--critical-text)] shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[var(--verified-text)] shrink-0" />
              )}
              <span>
                {metrics.leakageLoss > 0 ? (
                  <>
                    Waiting <strong>{delayHours.toFixed(1)} hours</strong> lets{" "}
                    <strong className="text-[var(--critical-text)]">
                      {formatINR(metrics.leakageLoss)}
                    </strong>{" "}
                    ({metrics.leakagePct.toFixed(1)}%) slip out to off-ramps
                    before banks freeze the accounts.
                  </>
                ) : (
                  <>
                    Freezing immediately (<strong>0.0h</strong>) protects{" "}
                    <strong className="text-[var(--verified-text)]">
                      100% ({formatINR(metrics.recoverableNow)})
                    </strong>{" "}
                    of the traced bank balances.
                  </>
                )}
              </span>
            </div>
            <span className="font-semibold shrink-0 text-[var(--ink)]">
              {metrics.retainedPct}% retained
            </span>
          </div>

          {/* 3-Column Metrics Strip */}
          <div className="grid grid-cols-1 divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="px-4 py-3 space-y-0.5">
              <div className="text-[12px] text-[var(--ink-muted)]">
                Recoverable now (0h)
              </div>
              <div
                data-testid="whatif-immediate"
                className="text-[20px] font-semibold text-[var(--verified-text)]"
              >
                {formatINR(metrics.recoverableNow)}
              </div>
              <div className="text-[11px] text-[var(--verified-text)]">
                100% of current held pool
              </div>
            </div>

            <div className="px-4 py-3 space-y-1">
              <div className="text-[12px] text-[var(--ink-muted)]">
                Recoverable after delay ({delayHours.toFixed(1)}h)
              </div>
              <div
                data-testid="whatif-delayed"
                className="text-[20px] font-semibold text-[var(--ink)]"
              >
                {formatINR(metrics.recoverableAfterDelay)}
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--violet)] transition-all duration-150"
                  style={{ width: `${metrics.retainedPct}%` }}
                />
              </div>
              <div
                data-testid="whatif-retained-pct"
                className="text-[11px] font-medium text-[var(--violet)]"
              >
                {metrics.retainedPct}% retained after delay
              </div>
            </div>

            <div className="px-4 py-3 space-y-0.5">
              <div className="text-[12px] text-[var(--ink-muted)]">
                Leakage loss
              </div>
              <div
                data-testid="whatif-leakage"
                className="text-[20px] font-semibold text-[var(--critical-text)]"
              >
                {formatINR(metrics.leakageLoss)} ({metrics.leakagePct.toFixed(1)}
                %)
              </div>
              <div className="text-[11px] text-[var(--critical-text)]">
                -{metrics.leakagePct.toFixed(1)}% lost to off-ramp
              </div>
            </div>
          </div>

          {/* PeakChart + Interactive 0h–8h Decay Curve */}
          {chartPoints.length >= 2 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch pt-1">
              <div
                data-testid="whatif-peak-chart"
                className="xl:col-span-5 xl:border-r border-[var(--hairline)] xl:pr-4 flex items-center justify-center overflow-hidden min-h-[340px]"
              >
                <PeakChart
                  width={296}
                  accent="var(--violet)"
                  data={
                    peakMetricMode === "Held (₹L)"
                      ? chartPoints.map((pt) =>
                        Number(
                          (pt.recoverableAfterDelay / 100_000).toFixed(2)
                        )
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
                      ? "Golden-hour peak held"
                      : `Retained at ${delayHours.toFixed(1)}h`
                  }
                  caption={`${formatINR(metrics.recoverableAfterDelay)} of ${formatINR(metrics.recoverableNow)} held`}
                  updatedText={`Delay ${delayHours.toFixed(1)}h, peak at 0h`}
                  trend={delayHours === 0 ? "up" : "down"}
                  periods={["Retained %", "Held (₹L)"]}
                  period={peakMetricMode}
                  onPeriodChange={setPeakMetricMode}
                  formatValue={(v) =>
                    peakMetricMode === "Held (₹L)"
                      ? `₹${v.toFixed(2)}L`
                      : `${Math.round(v)}%`
                  }
                  font="'IBM Plex Sans', system-ui, sans-serif"
                />
              </div>

              <div className="relative xl:col-span-7 flex flex-col justify-between gap-3 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)]">
                    <TrendingDown className="w-4 h-4 text-[var(--violet)]" />
                    <span>Recoverable funds vs. freeze delay (0h – 8h)</span>
                  </span>
                  <div className="flex items-center gap-4 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
                      <span className="w-3 h-0.5 bg-[var(--violet)] rounded-full inline-block" />
                      <span>Retained curve</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
                      <span className="w-3 h-3 rounded-[2px] bg-[var(--critical-tint)] border border-[var(--critical-rule)] inline-block" />
                      <span>Leakage window</span>
                    </span>
                  </div>
                </div>

                <div
                  className="relative"
                  onPointerLeave={() => setHoverHour(null)}
                >
                  {hoverHour !== null && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 whitespace-nowrap rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-1.5 shadow-[var(--shadow-float)]"
                      style={{ left: `${(markerX / chartW) * 100}%` }}
                    >
                      <span className="text-[12px] font-semibold text-[var(--ink)]">
                        {formatINR(activeAmt)}
                      </span>
                      <span className="ml-2 text-[11px] text-[var(--violet)]">
                        {activeHour.toFixed(1)}h, {activeRetainedPct}% retained
                      </span>
                    </div>
                  )}

                  <svg
                    data-testid="whatif-decay-chart"
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="w-full h-[240px] cursor-crosshair select-none"
                    role="img"
                    aria-label="Recoverable balance versus freeze delay hours"
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const svgX =
                        ((e.clientX - rect.left) / rect.width) * chartW;
                      const h = ((svgX - padL) / innerW) * 8;
                      setHoverHour(
                        sorted.reduce((best, p) =>
                          Math.abs(p.hour - h) < Math.abs(best.hour - h)
                            ? p
                            : best
                        ).hour
                      );
                    }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const svgX =
                        ((e.clientX - rect.left) / rect.width) * chartW;
                      const h = Math.max(
                        0,
                        Math.min(8, ((svgX - padL) / innerW) * 8)
                      );
                      onDelayChange(Math.round(h * 2) / 2);
                    }}
                  >
                    {[0, 0.5, 1].map((frac) => (
                      <line
                        key={frac}
                        x1={padL}
                        y1={padT + innerH * (1 - frac)}
                        x2={chartW - padR}
                        y2={padT + innerH * (1 - frac)}
                        stroke="var(--hairline)"
                      />
                    ))}

                    {[1, 0.5, 0].map((frac) => {
                      const yVal = padT + innerH * (1 - frac);
                      const rupeeLabel = formatINR(
                        Math.round(maxChartAmount * frac)
                      );
                      return (
                        <text
                          key={frac}
                          x={padL - 10}
                          y={yVal + 4}
                          textAnchor="end"
                          fill="var(--ink-muted)"
                          fontSize="11"
                        >
                          {rupeeLabel}
                        </text>
                      );
                    })}

                    {hasLine && (
                      <>
                        <polygon
                          points={retainedArea}
                          fill="var(--violet)"
                          fillOpacity={0.08}
                        />
                        <polygon
                          points={leakageArea}
                          fill="var(--critical-text)"
                          fillOpacity={0.08}
                        />
                        <polyline
                          points={linePoints.join(" ")}
                          fill="none"
                          stroke="var(--violet)"
                          strokeWidth="2"
                          strokeLinejoin="round"
                        />
                      </>
                    )}

                    <line
                      x1={markerX}
                      y1={padT}
                      x2={markerX}
                      y2={padT + innerH}
                      stroke="var(--violet)"
                      strokeDasharray="3 4"
                      strokeOpacity={0.5}
                    />

                    {chartPoints.map((pt) => (
                      <circle
                        key={pt.hour}
                        cx={xForHour(pt.hour)}
                        cy={yForAmt(pt.recoverableAfterDelay)}
                        r={3.5}
                        fill="var(--violet)"
                        fillOpacity={0.8}
                        stroke="var(--surface)"
                        strokeWidth="1.5"
                      />
                    ))}

                    {(() => {
                      const drop = sorted.findIndex(
                        (p, i) =>
                          i > 0 && p.retainedPct < sorted[i - 1].retainedPct
                      );
                      if (drop < 1) return null;
                      const start = sorted[drop - 1];
                      return (
                        <text
                          x={xForHour(start.hour) + 4}
                          y={padT - 8}
                          fill="var(--high-text)"
                          fontSize="12"
                        >
                          Recoverable funds drop sharply after {start.hour}h
                        </text>
                      );
                    })()}

                    <circle
                      cx={markerX}
                      cy={markerY}
                      r={6}
                      fill="var(--violet)"
                      stroke="var(--surface)"
                      strokeWidth={2}
                    />

                    {[0, 2, 4, 6, 8].map((h) => (
                      <text
                        key={h}
                        x={xForHour(h)}
                        y={chartH - 10}
                        textAnchor="middle"
                        fill={
                          Math.abs(h - activeHour) < 0.6
                            ? "var(--violet)"
                            : "var(--ink-muted)"
                        }
                        fontSize="11"
                      >
                        {h}h
                      </text>
                    ))}
                  </svg>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--hairline)] text-[12px]">
                  <span className="text-[var(--ink-muted)]">
                    Jump to computed milestone:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {chartPoints.map((pt) => {
                      const active = Math.abs(pt.hour - delayHours) < 0.01;
                      return (
                        <button
                          key={pt.hour}
                          type="button"
                          onClick={() => onDelayChange(pt.hour)}
                          className={`h-7 rounded-[var(--r-input)] px-2.5 text-[12px] transition-colors ${active
                            ? "bg-[var(--violet-tint)] text-[var(--violet)] border border-[var(--violet)]"
                            : "bg-[var(--paper)] text-[var(--ink)] hover:text-[var(--violet)] border border-[var(--hairline)]"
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