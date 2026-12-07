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

  // Full-width 240px SVG coordinate geometry
  const padL = 78;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const chartW = 720;
  const chartH = 246;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const xForHour = (h: number) => padL + (h / 8) * innerW;
  const yForAmt = (amt: number) =>
    padT + innerH - (amt / maxChartAmount) * innerH;

  // Monotone Steffen cubic spline matching PeakChart's smooth non-overshooting curve
  const spline = (() => {
    if (chartPoints.length < 2) {
      return {
        linePath: "",
        retainedAreaPath: "",
        leakageAreaPath: "",
        evalAmtAtHour: (_h: number) => metrics?.recoverableAfterDelay ?? 0,
      };
    }
    const pts = [...chartPoints].sort((a, b) => a.hour - b.hour);
    const n = pts.length;
    const xs = pts.map((p) => xForHour(p.hour));
    const ys = pts.map((p) => yForAmt(p.recoverableAfterDelay));
    const amts = pts.map((p) => p.recoverableAfterDelay);

    const slY: number[] = [];
    const slA: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = xs[i + 1] - xs[i] || 1;
      const dh = pts[i + 1].hour - pts[i].hour || 1;
      slY.push((ys[i + 1] - ys[i]) / dx);
      slA.push((amts[i + 1] - amts[i]) / dh);
    }
    const steffen = (sl: number[]) => {
      const m: number[] = [sl[0]];
      for (let i = 1; i < n - 1; i++) {
        const a = sl[i - 1];
        const b = sl[i];
        m.push(
          (Math.sign(a) + Math.sign(b)) *
            Math.min(Math.abs(a), Math.abs(b), 0.25 * Math.abs(a + b))
        );
      }
      m.push(sl[n - 2]);
      return m;
    };
    const mY = steffen(slY);
    const mA = steffen(slA);

    const segs: string[] = [`M ${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`];
    for (let i = 0; i < n - 1; i++) {
      const h = xs[i + 1] - xs[i];
      const cp1x = xs[i] + h / 3;
      const cp1y = ys[i] + (mY[i] * h) / 3;
      const cp2x = xs[i + 1] - h / 3;
      const cp2y = ys[i + 1] - (mY[i + 1] * h) / 3;
      segs.push(
        `C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${xs[i + 1].toFixed(2)} ${ys[i + 1].toFixed(2)}`
      );
    }
    const linePath = segs.join(" ");
    const baseBottom = padT + innerH;
    const retainedAreaPath = `${linePath} L ${xs[n - 1].toFixed(2)} ${baseBottom} L ${xs[0].toFixed(2)} ${baseBottom} Z`;
    const leakageAreaPath = `M ${xs[0].toFixed(2)} ${padT} L ${xs[n - 1].toFixed(2)} ${padT} L ${xs[n - 1].toFixed(2)} ${ys[n - 1].toFixed(2)} ${segs
      .slice(1)
      .reverse()
      .map((_, rIdx) => {
        const i = n - 2 - rIdx;
        const h = xs[i + 1] - xs[i];
        const cp1x = xs[i] + h / 3;
        const cp1y = ys[i] + (mY[i] * h) / 3;
        const cp2x = xs[i + 1] - h / 3;
        const cp2y = ys[i + 1] - (mY[i + 1] * h) / 3;
        return `C ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${xs[i].toFixed(2)} ${ys[i].toFixed(2)}`;
      })
      .join(" ")} Z`;

    const evalAmtAtHour = (hour: number) => {
      if (hour <= pts[0].hour) return amts[0];
      if (hour >= pts[n - 1].hour) return amts[n - 1];
      let idx = 0;
      while (idx < n - 2 && pts[idx + 1].hour < hour) idx += 1;
      const dh = pts[idx + 1].hour - pts[idx].hour || 1;
      const t = (hour - pts[idx].hour) / dh;
      const t2 = t * t;
      const t3 = t2 * t;
      const val =
        (2 * t3 - 3 * t2 + 1) * amts[idx] +
        (t3 - 2 * t2 + t) * dh * mA[idx] +
        (-2 * t3 + 3 * t2) * amts[idx + 1] +
        (t3 - t2) * dh * mA[idx + 1];
      return Math.max(0, Math.min(maxChartAmount, Math.round(val)));
    };

    return { linePath, retainedAreaPath, leakageAreaPath, evalAmtAtHour };
  })();

  const activeHour = hoverHour !== null ? hoverHour : delayHours;
  const activeAmt =
    hoverHour !== null
      ? spline.evalAmtAtHour(hoverHour)
      : (metrics?.recoverableAfterDelay ?? 0);
  const markerX = xForHour(activeHour);
  const markerY = yForAmt(activeAmt);
  const activeRetainedPct =
    maxChartAmount > 0 ? Math.round((activeAmt / maxChartAmount) * 100) : 100;

  return (
    <div className="k-card space-y-6 tabular-nums">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <Clock className="w-4 h-4 text-[var(--link)]" />
            <Tooltip term="Golden Hour">
              <span>What-If Delay Simulator</span>
            </Tooltip>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Models fund leakage across 0–8 hours capped cleanly at current
            Traced Remaining Funds ({formatINR(totalRecoverable ?? 0)}).
          </p>
        </div>

        <span className="font-mono text-sm font-semibold text-[var(--link)] bg-[var(--surface-muted)] rounded-xl px-3.5 py-2">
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
        <div className="flex justify-between text-xs font-mono text-[var(--text-secondary)]">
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
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Recoverable now (0h)
              </div>
              <div
                data-testid="whatif-immediate"
                className="text-xl font-bold font-mono text-[var(--safe)]"
              >
                {formatINR(metrics.recoverableNow)}
              </div>
              <div className="text-xs font-medium text-[var(--safe)]">
                100% of current held pool
              </div>
            </div>

            <div className="k-tile p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Recoverable after delay ({delayHours.toFixed(1)}h)
              </div>
              <div
                data-testid="whatif-delayed"
                className="text-xl font-bold font-mono text-[var(--text)]"
              >
                {formatINR(metrics.recoverableAfterDelay)}
              </div>
              <div
                data-testid="whatif-retained-pct"
                className="text-xs font-medium text-[var(--link)]"
              >
                {metrics.retainedPct}% Retained after delay
              </div>
            </div>

            <div className="k-tile p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Leakage loss
              </div>
              <div
                data-testid="whatif-leakage"
                className="text-xl font-bold font-mono text-[var(--critical)]"
              >
                {formatINR(metrics.leakageLoss)} ({metrics.leakagePct.toFixed(1)}
                %)
              </div>
              <div className="text-xs font-medium text-[var(--critical)]">
                -{metrics.leakagePct.toFixed(1)}% lost to off-ramp
              </div>
            </div>
          </div>

          {/* PeakChart + Interactive 0h–8h Delay Decay Graph */}
          {chartPoints.length >= 2 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <div
                data-testid="whatif-peak-chart"
                className="xl:col-span-5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4 flex items-center justify-center overflow-hidden min-h-[380px]"
              >
                <PeakChart
                  width={296}
                  accent="var(--primary)"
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

              <div
                className="relative xl:col-span-7 k-glass-2 p-5 flex flex-col justify-between gap-3 overflow-hidden"
              >
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                    <TrendingDown className="w-4 h-4 text-[var(--link)]" />
                    <span>Recoverable Funds vs. Freeze Delay (0h – 8h)</span>
                  </span>
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                      <span className="w-3 h-0.5 bg-[var(--primary)] rounded-full inline-block " />
                      <span>Retained curve</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                      <span className="w-3 h-3 rounded-sm bg-[var(--critical-soft)] border border-[var(--critical-border)] inline-block" />
                      <span>Leakage window</span>
                    </span>
                  </div>
                </div>

                {/* Interactive Spline Canvas with Floating Glass Readout */}
                <div
                  className="relative z-10"
                  onPointerLeave={() => setHoverHour(null)}
                >
                  {hoverHour !== null && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 rounded-xl px-3 py-1.5 whitespace-nowrap tabular-nums"
                      style={{
                        left: `${(markerX / chartW) * 100}%`,
                        background: "rgba(18, 36, 72, 0.72)",
                        border: "1px solid rgba(160, 195, 255, 0.22)",
                        backdropFilter: "blur(10px)",
                        WebkitBackdropFilter: "blur(10px)",
                        boxShadow: "0 10px 26px -8px rgba(0, 0, 0, 0.55)",
                      }}
                    >
                      <span className="text-xs font-mono font-bold text-[var(--text)]">
                        {formatINR(activeAmt)}
                      </span>
                      <span className="ml-2 text-[11px] font-mono text-[var(--link)]">
                        {activeHour.toFixed(1)}h · {activeRetainedPct}%
                      </span>
                    </div>
                  )}

                  <svg
                    data-testid="whatif-decay-chart"
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="w-full h-[246px] cursor-crosshair select-none"
                    role="img"
                    aria-label="Recoverable balance versus freeze delay hours"
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const svgX = ((e.clientX - rect.left) / rect.width) * chartW;
                      const h = ((svgX - padL) / innerW) * 8;
                      setHoverHour(Math.max(0, Math.min(8, h)));
                    }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const svgX = ((e.clientX - rect.left) / rect.width) * chartW;
                      const h = Math.max(0, Math.min(8, ((svgX - padL) / innerW) * 8));
                      onDelayChange(Math.round(h * 2) / 2);
                    }}
                  >
                    <defs>
                      {/* Perspective grid radial fade mask matching PeakChart */}
                      <radialGradient id="kWhatIfGridFade" cx="52%" cy="62%" r="54%">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
                        <stop offset="65%" stopColor="#ffffff" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                      </radialGradient>
                      <mask id="kWhatIfGridMask">
                        <rect
                          x={padL}
                          y={padT}
                          width={innerW}
                          height={innerH}
                          fill="url(#kWhatIfGridFade)"
                        />
                      </mask>

                      {/* Smooth red leakage gradient above spline */}
                      <linearGradient id="kWhatIfLeakageGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--critical)" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="var(--critical)" stopOpacity="0.04" />
                      </linearGradient>

                      {/* Smooth cyan under-curve glow gradient */}
                      <linearGradient id="kWhatIfRetainedGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.24" />
                        <stop offset="70%" stopColor="var(--primary)" stopOpacity="0.08" />
                        <stop offset="100%" stopColor="var(--canvas)" stopOpacity="0" />
                      </linearGradient>

                      {/* Tapered line gradient like PeakChart */}
                      <linearGradient id="kWhatIfLineGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.98" />
                        <stop offset="55%" stopColor="var(--primary)" stopOpacity="1" />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.55" />
                      </linearGradient>

                      {/* Glowing orb radial halo + vertical 3-stop sphere gradient */}
                      <radialGradient id="kWhatIfOrbHalo" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.6" />
                        <stop offset="50%" stopColor="var(--primary)" stopOpacity="0.26" />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                      </radialGradient>
                      <linearGradient id="kWhatIfOrbBody" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" />
                        <stop offset="48%" stopColor="var(--primary)" />
                        <stop offset="100%" stopColor="var(--primary)" />
                      </linearGradient>
                    </defs>

                    {/* Soft 6% white grid inside plot frame */}
                    <g mask="url(#kWhatIfGridMask)">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
                        <line
                          key={`vx-${h}`}
                          x1={xForHour(h)}
                          y1={padT}
                          x2={xForHour(h)}
                          y2={padT + innerH}
                          stroke="var(--border)"
                          strokeWidth="1"
                        />
                      ))}
                      {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
                        <line
                          key={`hy-${frac}`}
                          x1={padL}
                          y1={padT + innerH * (1 - frac)}
                          x2={chartW - padR}
                          y2={padT + innerH * (1 - frac)}
                          stroke="var(--border)"
                          strokeWidth="1"
                        />
                      ))}
                    </g>

                    {/* Y-axis labels */}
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
                          fill="var(--text-secondary)"
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {rupeeLabel}
                        </text>
                      );
                    })}

                    {/* Subtle retained glow area beneath curve */}
                    {spline.retainedAreaPath && (
                      <path
                        d={spline.retainedAreaPath}
                        fill="url(#kWhatIfRetainedGrad)"
                        className="k-chart-area-fade"
                      />
                    )}

                    {/* Smooth Shaded Leakage Area between baseline and curve */}
                    {spline.leakageAreaPath && (
                      <path
                        d={spline.leakageAreaPath}
                        fill="url(#kWhatIfLeakageGrad)"
                        className="k-chart-area-fade"
                      />
                    )}

                    {/* Glowing Monotone Cubic Curve (drop-shadow on stroke only) */}
                    {spline.linePath && (
                      <path
                        d={spline.linePath}
                        fill="none"
                        stroke="url(#kWhatIfLineGrad)"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="k-chart-line-draw"
                        style={{
                          filter: "drop-shadow(0 0 8px rgba(47, 107, 255, 0.55))",
                        }}
                      />
                    )}

                    {/* Vertical marker hairline at active delay / hover */}
                    <line
                      x1={markerX}
                      y1={padT}
                      x2={markerX}
                      y2={padT + innerH}
                      stroke="var(--primary)"
                      strokeDasharray="3 4"
                      strokeOpacity={0.5}
                    />

                    {/* Subtle node dots along spline */}
                    {chartPoints.map((pt) => (
                      <circle
                        key={pt.hour}
                        cx={xForHour(pt.hour)}
                        cy={yForAmt(pt.recoverableAfterDelay)}
                        r={3.5}
                        fill="var(--primary)"
                        fillOpacity={0.8}
                        stroke="var(--canvas)"
                        strokeWidth="1.5"
                      />
                    ))}

                    {/* Data-driven Golden-Hour cliff & off-ramp callout badges */}
                    {(() => {
                      const sorted = [...chartPoints].sort((a, b) => a.hour - b.hour);
                      const cliffIdx = sorted.findIndex(
                        (p, idx) => idx > 0 && p.retainedPct < sorted[idx - 1].retainedPct
                      );
                      const cliffStart = cliffIdx > 0 ? sorted[cliffIdx - 1] : null;
                      const lastPt = sorted[sorted.length - 1];
                      return (
                        <>
                          {cliffStart && (
                            <g transform={`translate(${xForHour(cliffStart.hour)}, ${padT + 12})`}>
                              <rect
                                x={-44}
                                y={0}
                                width={88}
                                height={20}
                                rx={6}
                                fill="var(--high-soft)"
                                stroke="var(--high-soft)"
                                strokeWidth={1}
                              />
                              <text
                                x={0}
                                y={13}
                                textAnchor="middle"
                                fill="var(--high)"
                                fontSize="10"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {cliffStart.hour}h cliff starts
                              </text>
                            </g>
                          )}
                          {lastPt && lastPt.leakagePct > 0 && (
                            <g
                              transform={`translate(${xForHour(lastPt.hour) - 6}, ${Math.min(
                                padT + innerH - 26,
                                yForAmt(lastPt.recoverableAfterDelay) + 12
                              )})`}
                            >
                              <rect
                                x={-96}
                                y={0}
                                width={96}
                                height={20}
                                rx={6}
                                fill="var(--critical-soft)"
                                stroke="var(--critical-soft)"
                                strokeWidth={1}
                              />
                              <text
                                x={-48}
                                y={13}
                                textAnchor="middle"
                                fill="var(--critical)"
                                fontSize="10"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                -{lastPt.leakagePct.toFixed(0)}% at {lastPt.hour}h
                              </text>
                            </g>
                          )}
                        </>
                      );
                    })()}

                    {/* PeakChart-style Glowing Delay Orb */}
                    <g transform={`translate(${markerX}, ${markerY})`}>
                      <circle r={22} fill="url(#kWhatIfOrbHalo)" />
                      <circle
                        r={12}
                        fill="none"
                        stroke="var(--primary)"
                        strokeOpacity={0.4}
                        strokeWidth={1.5}
                      />
                      <circle r={7} fill="url(#kWhatIfOrbBody)" />
                    </g>

                    {/* X-axis tick labels */}
                    {[0, 2, 4, 6, 8].map((h) => (
                      <text
                        key={h}
                        x={xForHour(h)}
                        y={chartH - 10}
                        textAnchor="middle"
                        fill={
                          Math.abs(h - activeHour) < 0.6 ? "var(--primary)" : "var(--text-secondary)"
                        }
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {h}h
                      </text>
                    ))}
                  </svg>
                </div>

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)] text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Click chart or jump to milestone:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {chartPoints.map((pt) => {
                      const active = Math.abs(pt.hour - delayHours) < 0.01;
                      return (
                        <button
                          key={pt.hour}
                          type="button"
                          onClick={() => onDelayChange(pt.hour)}
                          className={`px-3 py-1 rounded-full font-mono text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
                            active
                              ? "bg-[var(--selected)] text-[var(--link)] border border-[var(--primary)] "
                              : "bg-[var(--surface-muted)] text-[var(--text)] hover:bg-[var(--surface-muted)] hover:text-[var(--link)] border border-[var(--border)]"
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
