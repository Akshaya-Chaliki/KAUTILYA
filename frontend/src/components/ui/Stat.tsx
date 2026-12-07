import React from "react";
import { cn } from "../../lib/cn";
import { Panel } from "./Panel";

export interface StatProps {
  label: string;
  value: React.ReactNode;
  delta?: string;
  tone?: "default" | "accent" | "critical" | "high" | "success";
  sparkline?: number[];
  mono?: boolean;
  className?: string;
  testId?: string;
}

const TONE_TEXT: Record<NonNullable<StatProps["tone"]>, string> = {
  default: "text-[var(--text-primary)]",
  accent: "text-[var(--accent)]",
  critical: "text-[var(--critical)]",
  high: "text-[var(--high)]",
  success: "text-[var(--success)]",
};

export const Stat: React.FC<StatProps> = ({
  label,
  value,
  delta,
  tone = "default",
  sparkline,
  mono = true,
  className,
  testId,
}) => {
  const sparkPath = React.useMemo(() => {
    if (!sparkline || sparkline.length < 2) return null;
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const span = max - min || 1;
    const w = 64;
    const h = 20;
    return sparkline
      .map((v, i) => {
        const x = (i / (sparkline.length - 1)) * w;
        const y = h - ((v - min) / span) * (h - 4) - 2;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [sparkline]);

  return (
    <Panel className={cn("p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        {sparkPath && (
          <svg
            width="64"
            height="20"
            viewBox="0 0 64 20"
            className="shrink-0 overflow-visible"
            aria-hidden="true"
          >
            <path
              d={sparkPath}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
      <div
        data-testid={testId}
        className={cn(
          "mt-2 text-[28px] font-semibold leading-tight tracking-normal",
          mono && "font-mono tabular-nums",
          TONE_TEXT[tone]
        )}
      >
        {value}
      </div>
      {delta && (
        <p className="mt-1.5 text-[12px] text-[var(--text-tertiary)] truncate">
          {delta}
        </p>
      )}
    </Panel>
  );
};
