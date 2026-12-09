import React, { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type TableDensity = "compact" | "comfortable";

export interface ForensicColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  widthClass?: string;
  colStyle?: React.CSSProperties;
  sortValue?: (row: T) => string | number;
  render: (row: T, index: number) => React.ReactNode;
}

export interface ForensicTableProps<T> {
  columns: ForensicColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  getRowTestId?: (row: T) => string;
  /** Extra classes for one row, e.g. to pin or emphasise the canonical case */
  getRowClassName?: (row: T) => string;
  selectedId?: string | null;
  onSelectRow?: (row: T) => void;
  onActivateRow?: (row: T) => void;
  loading?: boolean;
  skeletonCount?: number;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  /**
   * "compact" = 32px, "comfortable" = 40px. Leave undefined to follow the
   * --row-h token, so a data-density attribute on any ancestor controls the table.
   */
  density?: TableDensity;
  defaultSortKey?: string;
  defaultSortDir?: "asc" | "desc";
  ariaLabel: string;
  maxHeightClass?: string;
}

export function ForensicTable<T>({
  columns,
  rows,
  getRowId,
  getRowTestId,
  getRowClassName,
  selectedId = null,
  onSelectRow,
  onActivateRow,
  loading = false,
  skeletonCount = 6,
  emptyMessage = "No matching records. Adjust the filters to continue.",
  emptyAction,
  density,
  defaultSortKey,
  defaultSortDir = "desc",
  ariaLabel,
  maxHeightClass = "",
}: ForensicTableProps<T>): React.ReactElement {
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey ?? null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(defaultSortDir);

  const sortedRows = React.useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const fn = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = fn(a);
      const vb = fn(b);
      if (typeof va === "number" && typeof vb === "number") {
        return sortDir === "asc" ? va - vb : vb - va;
      }
      return sortDir === "asc"
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
  }, [rows, columns, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const rowHeight =
    density === "comfortable"
      ? "var(--row-h-comfortable)"
      : density === "compact"
        ? "32px"
        : "var(--row-h)";
  const activate = onActivateRow ?? onSelectRow;

  const handleRowKeyDown = (
    e: React.KeyboardEvent<HTMLTableRowElement>,
    idx: number,
    row: T
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      if (activate) {
        e.preventDefault();
        activate(row);
      }
    } else if (e.key === "ArrowDown" && idx < sortedRows.length - 1) {
      e.preventDefault();
      onSelectRow?.(sortedRows[idx + 1]);
      (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
    } else if (e.key === "ArrowUp" && idx > 0) {
      e.preventDefault();
      onSelectRow?.(sortedRows[idx - 1]);
      (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
    }
  };

  return (
    <div className="w-full min-w-0">
      <div className={`overflow-x-auto ${maxHeightClass}`}>
        <table
          aria-label={ariaLabel}
          aria-busy={loading || undefined}
          className="w-full table-fixed border-separate border-spacing-0 text-left font-sans text-[13px]"
        >
          <colgroup>
            {columns.map((col) => (
              <col key={col.key} style={col.colStyle} className={col.widthClass} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[var(--paper)]">
            <tr style={{ height: "32px" }}>
              {columns.map((col) => {
                const sortable = Boolean(col.sortValue);
                const isSorted = sortKey === col.key;
                const ariaSort: React.AriaAttributes["aria-sort"] = sortable
                  ? isSorted
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                  : undefined;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    style={{ height: "32px" }}
                    className={`group/th box-border whitespace-nowrap border-b border-[var(--hairline)] bg-[var(--paper)] px-3 py-0 font-sans text-[12px] font-medium text-[var(--ink-muted)] ${col.align === "right" ? "text-right" : "text-left"
                      }`}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        aria-label={`Sort by ${col.header}`}
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 rounded-[2px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${col.align === "right" ? "ml-auto flex-row-reverse" : ""
                          }`}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="h-3 w-3 shrink-0 text-[var(--violet)]" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3 w-3 shrink-0 text-[var(--violet)]" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown
                            className="h-3 w-3 shrink-0 opacity-0 transition-opacity duration-150 group-hover/th:opacity-70 group-focus-within/th:opacity-70"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              Array.from({ length: skeletonCount }).map((_, idx) => (
                <tr key={`skel-${idx}`} style={{ height: rowHeight }}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      style={{ height: rowHeight }}
                      className="box-border border-b border-[var(--hairline)] px-3 py-0"
                    >
                      <div className="h-3 w-2/3 rounded-[2px] bg-[var(--surface-subtle)]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : sortedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="border-b border-[var(--hairline)] px-4 py-8 text-center font-sans text-[13px] text-[var(--ink-muted)]"
                >
                  <div className="mx-auto max-w-md space-y-2">
                    <p>{emptyMessage}</p>
                    {emptyAction && <div>{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              sortedRows.map((row, idx) => {
                const id = getRowId(row);
                const selected = selectedId !== null && selectedId === id;
                const interactive = Boolean(onSelectRow || onActivateRow);

                return (
                  <tr
                    key={id}
                    data-testid={getRowTestId ? getRowTestId(row) : undefined}
                    tabIndex={interactive ? 0 : undefined}
                    aria-selected={interactive ? selected : undefined}
                    style={{ height: rowHeight }}
                    onClick={
                      interactive
                        ? () => {
                          onSelectRow?.(row);
                          if (onActivateRow && !onSelectRow) {
                            onActivateRow(row);
                          }
                        }
                        : undefined
                    }
                    onDoubleClick={
                      onActivateRow ? () => onActivateRow(row) : undefined
                    }
                    onKeyDown={
                      interactive
                        ? (e) => handleRowKeyDown(e, idx, row)
                        : undefined
                    }
                    className={`group/row transition-colors duration-150 ${interactive ? "cursor-pointer" : ""
                      } ${selected
                        ? "bg-[var(--violet-tint)]"
                        : interactive
                          ? "hover:bg-[var(--violet-hover-4)] focus-within:bg-[var(--violet-hover-4)]"
                          : ""
                      } focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--violet)] ${getRowClassName ? getRowClassName(row) : ""
                      }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        style={{ height: rowHeight }}
                        className={`box-border border-b border-[var(--hairline)] px-3 py-0 align-middle font-sans text-[13px] leading-5 tabular-nums [font-variant-numeric:lining-nums_tabular-nums] ${col.align === "right" ? "text-right" : "text-left"
                          }`}
                      >
                        {col.render(row, idx)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}