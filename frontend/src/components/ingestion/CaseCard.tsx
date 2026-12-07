import React from "react";
import { Download, Loader2 } from "lucide-react";
import type { CasePresetSummary, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

export interface CaseCardProps {
  preset: CasePresetSummary;
  role: Role;
  loading: boolean;
  downloading: boolean;
  onOpen: (presetId: string) => void;
  onDownload: (presetId: string) => void;
}

function getTypologyTagStyle(typology: string): string {
  const norm = typology.toLowerCase().replace(/_/g, " ");
  if (norm.includes("layering")) {
    return "bg-[var(--selected)] text-[var(--link)] border border-[var(--border)]";
  }
  if (norm.includes("circular")) {
    return "bg-[var(--high-soft)] text-[var(--high-text)] border border-[var(--high-border)]";
  }
  if (norm.includes("structuring")) {
    return "bg-[var(--info-soft)] text-[var(--info-text)] border border-[var(--info-border)]";
  }
  if (norm.includes("dormant")) {
    return "bg-[var(--critical-soft)] text-[var(--critical-text)] border border-[var(--critical-border)]";
  }
  if (norm.includes("fan")) {
    return "bg-[var(--safe-soft)] text-[var(--safe-text)] border border-[var(--success-border)]";
  }
  if (norm.includes("upi")) {
    return "bg-[var(--high-soft)] text-[var(--high-text)] border border-[var(--high-border)]";
  }
  return "bg-[var(--surface-muted)] text-[var(--text-secondary)] border border-[var(--border)]";
}

export const CaseCard: React.FC<CaseCardProps> = ({
  preset,
  role,
  loading,
  downloading,
  onOpen,
  onDownload,
}) => {
  const isCanonicalDemo = preset.preset_id === "demo_case";
  const formattedTypology = preset.typology.replace(/_/g, " ");
  const collectorDisplay = preset.top_collector
    ? maskAccountId(preset.top_collector, role)
    : "N/A";

  return (
    <article
      data-testid={`preset-card-${preset.preset_id}`}
      className="group flex h-full flex-col justify-between rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]"
      style={{ boxShadow: "var(--card-shadow)" }}
    >
      <div className="flex flex-1 flex-col">
        {/* Top typology tag row */}
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${getTypologyTagStyle(
              preset.typology
            )}`}
          >
            {formattedTypology}
          </span>
          {isCanonicalDemo && (
            <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--selected)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
              Canonical Demo
            </span>
          )}
        </div>

        {/* Title & 2-line description */}
        <h3 className="mb-1.5 text-[15px] font-semibold leading-snug text-[var(--text)]">
          {preset.title}
        </h3>
        <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {preset.description}
        </p>
      </div>

      <div className="mt-4">
        <div className="mb-3.5 border-t border-[var(--border)]" />

        {/* Stats row */}
        <div className="mb-4 grid grid-cols-3 gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-[var(--text-secondary)]">
              Accounts / Txns
            </div>
            <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-[var(--text)]">
              {preset.num_accounts} / {preset.num_transactions}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-[var(--text-secondary)]">
              Recoverable
            </div>
            <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-[var(--text)]">
              {formatINR(preset.recoverable_amount)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-[var(--text-secondary)]">
              Collector
            </div>
            <div
              className="mt-0.5 truncate font-mono text-[13px] font-semibold text-[var(--text)]"
              title={collectorDisplay}
            >
              {collectorDisplay}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onDownload(preset.preset_id)}
            disabled={downloading}
            title="Download or inspect bundle files"
            aria-label={`Download files for ${preset.title}`}
            data-testid={`download-preset-${preset.preset_id}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-control)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpen(preset.preset_id)}
            disabled={loading}
            data-testid={`open-preset-${preset.preset_id}`}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--primary)] px-3.5 text-[13px] font-medium text-[var(--on-primary)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Open
          </button>
        </div>
      </div>
    </article>
  );
};
