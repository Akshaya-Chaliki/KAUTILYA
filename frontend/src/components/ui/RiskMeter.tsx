import React from "react";
import { cn } from "../../lib/cn";

export interface RiskMeterProps {
  /** Risk score 0..100 */
  score: number;
  className?: string;
  showScore?: boolean;
  scoreTestId?: string;
}

export const RiskMeter: React.FC<RiskMeterProps> = ({
  score,
  className,
  showScore = true,
  scoreTestId,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const filledTicks = Math.round(clamped / 10);

  const activeColor =
    clamped >= 90
      ? "bg-[var(--critical-text)]"
      : clamped >= 70
        ? "bg-[var(--high-text)]"
        : "bg-[var(--text-secondary)]";

  const scoreTextColor =
    clamped >= 90
      ? "text-[var(--critical-text)]"
      : clamped >= 70
        ? "text-[var(--high-text)]"
        : "text-[var(--text-secondary)]";

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <div
        className="inline-flex items-center gap-0.5"
        role="img"
        aria-label={`Risk score ${clamped.toFixed(1)} out of 100`}
      >
        {Array.from({ length: 10 }, (_, idx) => (
          <span
            key={idx}
            className={cn(
              "h-2.5 w-1.5 rounded-[1px] transition-colors duration-150",
              idx < filledTicks ? activeColor : "bg-[var(--border)]"
            )}
          />
        ))}
      </div>
      {showScore && (
        <span
          data-testid={scoreTestId}
          className={cn(
            "font-sans tabular-nums text-[14px] font-semibold",
            scoreTextColor
          )}
        >
          {clamped.toFixed(1)}
        </span>
      )}
    </div>
  );
};
