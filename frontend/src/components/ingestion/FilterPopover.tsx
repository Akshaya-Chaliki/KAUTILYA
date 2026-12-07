import React, { useEffect, useRef, useState } from "react";
import { Filter } from "lucide-react";

export type SourceFilterType = "all" | "pdf" | "fir" | "csv";

export const SOURCE_FILTER_OPTIONS: ReadonlyArray<{
  value: SourceFilterType;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "pdf", label: "PDF" },
  { value: "fir", label: "FIR" },
  { value: "csv", label: "CSV" },
];

export const TYPOLOGY_FILTER_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: "circular", label: "circular" },
  { value: "layering", label: "layering" },
  { value: "structuring", label: "structuring" },
  { value: "dormant activation", label: "dormant activation" },
  { value: "fan in out", label: "fan in out" },
];

export interface FilterPopoverProps {
  sourceFilter: SourceFilterType;
  typologyFilters: string[];
  onApply: (source: SourceFilterType, typologies: string[]) => void;
  onClear: () => void;
}

export const FilterPopover: React.FC<FilterPopoverProps> = ({
  sourceFilter,
  typologyFilters,
  onApply,
  onClear,
}) => {
  const [open, setOpen] = useState(false);
  const [draftSource, setDraftSource] = useState<SourceFilterType>(sourceFilter);
  const [draftTypologies, setDraftTypologies] =
    useState<string[]>(typologyFilters);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraftSource(sourceFilter);
      setDraftTypologies(typologyFilters);
    }
  }, [open, sourceFilter, typologyFilters]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const activeCount =
    (sourceFilter !== "all" ? 1 : 0) + typologyFilters.length;

  const toggleTypology = (value: string) => {
    setDraftTypologies((prev) =>
      prev.includes(value)
        ? prev.filter((item) => item !== value)
        : [...prev, value]
    );
  };

  const handleClear = () => {
    setDraftSource("all");
    setDraftTypologies([]);
    onClear();
    setOpen(false);
  };

  const handleApply = () => {
    onApply(draftSource, draftTypologies);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="filter-popover-trigger"
        className={`inline-flex h-10 items-center gap-2 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
          open || activeCount > 0
            ? "border-[var(--primary)] bg-[var(--surface)] text-[var(--text)]"
            : "border-[var(--border-control)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)]"
        }`}
      >
        <span className="relative inline-flex items-center">
          <Filter className="h-4 w-4 text-[var(--text-secondary)]" />
          {activeCount > 0 && (
            <span
              data-testid="filter-active-indicator"
              className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[var(--primary)]"
              aria-hidden="true"
            />
          )}
        </span>
        <span>Filter</span>
        {activeCount > 0 && (
          <span
            data-testid="filter-active-count"
            className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[10.5px] font-semibold text-[var(--on-primary)] tabular-nums"
          >
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Filter cases"
          data-testid="filter-popover-panel"
          className="absolute right-0 top-12 z-30 w-72 rounded-[10px] border border-[var(--border)] bg-[var(--overlay)] p-4 sm:w-80"
          style={{ boxShadow: "var(--shadow-overlay)" }}
        >
          {/* Source type */}
          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Source type
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {SOURCE_FILTER_OPTIONS.map((opt) => {
                const selected = draftSource === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftSource(opt.value)}
                    aria-pressed={selected}
                    className={`rounded-[8px] border px-2 py-1.5 text-[12px] font-medium transition-colors ${
                      selected
                        ? "border-[var(--primary)] bg-[var(--selected)] text-[var(--link)]"
                        : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-control)] hover:text-[var(--text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Typology */}
          <div className="mt-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Typology
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TYPOLOGY_FILTER_OPTIONS.map((opt) => {
                const selected = draftTypologies.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleTypology(opt.value)}
                    aria-pressed={selected}
                    className={`rounded-full border px-2.5 py-1 text-[12px] font-medium capitalize transition-colors ${
                      selected
                        ? "border-[var(--primary)] bg-[var(--selected)] text-[var(--link)]"
                        : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-control)] hover:text-[var(--text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer */}
          <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={handleClear}
              className="rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded-[8px] bg-[var(--primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--on-primary)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
