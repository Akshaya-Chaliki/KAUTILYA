import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/cn";
import { SegmentedControl } from "./SegmentedControl";

export type TableDensity = "comfortable" | "investigator";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  mono?: boolean;
  width?: string;
  render: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
  density?: TableDensity;
  onDensityChange?: (density: TableDensity) => void;
  showDensityToggle?: boolean;
  emptyState?: React.ReactNode;
  className?: string;
  testId?: string;
}

export const TruncatedHash: React.FC<{
  value: string;
  head?: number;
  tail?: number;
  className?: string;
}> = ({ value, head = 8, tail = 6, className }) => {
  const [copied, setCopied] = useState(false);
  const display =
    value.length > head + tail + 3
      ? `${value.slice(0, head)}…${value.slice(-tail)}`
      : value;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <span
      className={cn("inline-flex items-center gap-1.5 font-mono text-[13px]", className)}
      title={value}
    >
      <span className="text-[var(--text-primary)]">{display}</span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${value}`}
        className="rounded-sm p-1 text-[var(--text-tertiary)] hover:bg-[var(--raised)] hover:text-[var(--text-primary)] transition-colors"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.5} />
        ) : (
          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
      </button>
    </span>
  );
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  selectedKey,
  density: controlledDensity,
  onDensityChange,
  showDensityToggle = false,
  emptyState,
  className,
  testId,
}: DataTableProps<T>) {
  const [internalDensity, setInternalDensity] = useState<TableDensity>("comfortable");
  const density = controlledDensity ?? internalDensity;
  const setDensity = onDensityChange ?? setInternalDensity;

  const cellPadding = density === "investigator" ? "px-3 py-2" : "px-4 py-3";

  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div
      data-testid={testId}
      className={cn("glass-solid overflow-hidden", className)}
    >
      {showDensityToggle && (
        <div className="flex items-center justify-end border-b border-[var(--border)] px-4 py-2 bg-[var(--surface)]">
          <SegmentedControl
            size="sm"
            value={density}
            onChange={(v) => setDensity(v as TableDensity)}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "investigator", label: "Investigator" },
            ]}
          />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-[var(--raised)] border-b border-[var(--border)]">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={cn(
                    "font-medium text-[12px] text-[var(--text-secondary)] whitespace-nowrap",
                    cellPadding,
                    col.align === "right" ? "text-right" : "text-left"
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.map((row, idx) => {
              const key = rowKey(row, idx);
              const isSelected = selectedKey === key;
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "transition-colors duration-150",
                    onRowClick && "cursor-pointer",
                    isSelected
                      ? "bg-[var(--accent-subtle)]"
                      : "hover:bg-[var(--raised)]"
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        cellPadding,
                        "text-[var(--text-primary)] whitespace-nowrap",
                        col.align === "right" && "text-right",
                        col.mono && "font-mono tabular-nums"
                      )}
                    >
                      {col.render(row, idx)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
