import React from "react";
import { cn } from "../../lib/cn";

export interface KeyValueItem {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

export interface KeyValueProps {
  items: KeyValueItem[];
  columns?: 1 | 2;
  className?: string;
}

export const KeyValue: React.FC<KeyValueProps> = ({
  items,
  columns = 1,
  className,
}) => (
  <dl
    className={cn(
      "grid gap-x-6 gap-y-3",
      columns === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
      className
    )}
  >
    {items.map((item) => (
      <div
        key={item.label}
        className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] pb-2"
      >
        <dt className="text-[12px] text-[var(--text-secondary)] shrink-0">
          {item.label}
        </dt>
        <dd
          className={cn(
            "text-[13px] text-[var(--text-primary)] text-right break-all",
            item.mono && "font-mono tabular-nums"
          )}
        >
          {item.value}
        </dd>
      </div>
    ))}
  </dl>
);
