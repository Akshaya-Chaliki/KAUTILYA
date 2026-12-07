import React from "react";
import { cn } from "../../lib/cn";

export interface SegmentedOption {
  value: string;
  label: string;
  count?: number;
}

export interface SegmentedControlProps {
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
}

export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  options,
  value,
  onChange,
  size = "md",
  className,
  ariaLabel,
}) => (
  <div
    role="tablist"
    aria-label={ariaLabel}
    className={cn(
      "inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5",
      className
    )}
  >
    {options.map((opt) => {
      const active = opt.value === value;
      return (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onChange(opt.value)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[6px] font-medium transition-colors duration-150 whitespace-nowrap",
            size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]",
            active
              ? "bg-[var(--raised)] text-[var(--text-primary)] border border-[var(--border-strong)]"
              : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
          )}
        >
          <span>{opt.label}</span>
          {opt.count !== undefined && (
            <span className="font-mono tabular-nums text-[12px] text-[var(--text-tertiary)]">
              {opt.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
