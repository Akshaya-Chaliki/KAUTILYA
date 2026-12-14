import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Clock,
  Info,
  Minus,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  AttributionMethod,
  AttributionReportResponse,
  AttributionResponse,
  ReplayResponse,
  ReplayStep,
  Role,
  VictimAttributionItem,
} from "../../api/types";
import {
  formatIstTimestamp,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId, shouldMaskPii } from "../../utils/rbac";
import { CopyHash } from "../common/CopyHash";
import { EntityLabel } from "../common/EntityLabel";
import { Logo } from "../common/Logo";
import { ReportPdfActions } from "../common/ReportPdfActions";
import { SkeletonLoader } from "../common/SkeletonLoader";

interface VictimRefundsPanelProps {
  attribution: AttributionResponse | null;
  comparisonAttribution?: AttributionResponse | null;
  replay?: ReplayResponse | null;
  method: AttributionMethod;
  role: Role;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onMethodChange: (method: AttributionMethod) => void;
  onGenerateReport: (
    victimId: string | null,
    actor: string
  ) => Promise<AttributionReportResponse | null>;
  actorName?: string;
  onAuditUpdated?: () => Promise<void> | void;
}

/**
 * Formats an account identifier in canonical "Name (ID)" form,
 * keeping sans-serif for the name and monospace strictly for the ID.
 */
function renderCanonicalAccount(
  id: string,
  role: Role,
  isViewer: boolean,
  fallbackIndex?: number
) {
  if (isViewer || id.includes("*")) {
    const masked = id.includes("*") ? id : maskAccountId(id, role);
    return (
      <span className="inline-flex items-center gap-1.5 min-w-0">
        {typeof fallbackIndex === "number" && (
          <span className="text-[13px] font-medium text-[var(--ink,var(--text))] truncate">
            Victim #{fallbackIndex + 1}
          </span>
        )}
        <code className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-[var(--paper,var(--surface-muted))] text-[var(--ink-muted,var(--text-secondary))] shrink-0">
          {masked}
        </code>
      </span>
    );
  }

  const info = getEntityDisplay(id, role);
  if (info.isDirectoryEntry && info.displayName && info.displayName !== id) {
    return (
      <span className="inline-flex items-baseline gap-1.5 min-w-0">
        <span className="text-[13px] font-medium text-[var(--ink,var(--text))] truncate">
          {info.displayName}
        </span>
        <code className="font-mono text-[11px] text-[var(--ink-muted,var(--text-secondary))] shrink-0">
          ({id})
        </code>
      </span>
    );
  }

  return <EntityLabel accountId={id} role={role} showSecondary={false} />;
}

export const VictimRefundsPanel: React.FC<VictimRefundsPanelProps> = ({
  attribution,
  comparisonAttribution = null,
  replay = null,
  method,
  role,
  loading = false,
  error = null,
  onRetry,
  onMethodChange,
  onGenerateReport,
  actorName = "Investigator",
  onAuditUpdated,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [reportVictim, setReportVictim] =
    useState<VictimAttributionItem | null>(null);
  const [consolidatedReport, setConsolidatedReport] = useState(false);
  const [reportMeta, setReportMeta] =
    useState<AttributionReportResponse | null>(null);
  const [generating, setGenerating] = useState(false);

  const isViewer = shouldMaskPii(role);
  const victims = attribution?.victims ?? [];

  useEffect(() => {
    if (selectedIndex >= victims.length) {
      setSelectedIndex(0);
    }
  }, [victims.length, selectedIndex]);

  useEffect(() => {
    if (!reportVictim) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReportVictim(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reportVictim]);

  const selectedVictim = victims[selectedIndex] ?? null;

  const altShareByIndex = useMemo(() => {
    if (!comparisonAttribution) return new Map<number, number>();
    const map = new Map<number, number>();
    comparisonAttribution.victims.forEach((v, idx) => {
      map.set(idx, v.proposed_share);
    });
    return map;
  }, [comparisonAttribution]);

  const stepsByEdge = useMemo(() => {
    const map = new Map<string, ReplayStep[]>();
    for (const s of replay?.steps ?? []) {
      const key = `${s.from_account}->${s.to_account}`;
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [replay]);

  const formatPathNode = (node: string) =>
    isViewer || node.includes("*") ? maskAccountId(node, role) : node;

  const getLossSharePct = (v: VictimAttributionItem): number =>
    v.loss_recovery_pct ??
    (v.loss > 0 ? Math.round((v.proposed_share / v.loss) * 10000) / 100 : 0);

  if (loading && !attribution) {
    return (
      <section aria-label="Victim-wise refund attribution" className="space-y-5">
        <header className="space-y-1">
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--ink-muted,var(--text-secondary))]">
            Review proposed victim refund shares derived from estimated
            remaining ledger balances and prepare the investigating officer
            report.
          </p>
        </header>
        <SkeletonLoader />
      </section>
    );
  }

  if (error && !attribution) {
    return (
      <section aria-label="Victim-wise refund attribution" className="space-y-5">
        <header className="space-y-1">
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--ink-muted,var(--text-secondary))]">
            Review proposed victim refund shares derived from estimated
            remaining ledger balances and prepare the investigating officer
            report.
          </p>
        </header>
        <div
          data-testid="attribution-error-banner"
          role="alert"
          className="rounded-[var(--r-panel,6px)] border border-[var(--critical-rule,var(--critical-border))] bg-[var(--critical-tint,var(--critical-soft))] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-[13px] text-[var(--critical-text,var(--critical))]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--r-input,4px)] border border-[var(--hairline-strong,var(--border))] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink,var(--text))] hover:border-[var(--violet,var(--primary))] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  if (!attribution) {
    return null;
  }

  const remainingSharePct =
    attribution.total_victim_loss > 0
      ? ((attribution.total_held / attribution.total_victim_loss) * 100).toFixed(
        1
      )
      : "0.0";

  const victimsSum = attribution.victims.reduce(
    (sum, v) => sum + v.proposed_share,
    0
  );
  const roundingDelta =
    attribution.total_held - victimsSum - attribution.unattributed_amount;

  const methodExplanation =
    method === "traced"
      ? "Traced pro-rata follows each victim's actual transfer path hop-by-hop using proportional deductions on commingled estimated balances."
      : "Loss pro-rata allocates the estimated remaining ledger pool in direct proportion to each victim's reported loss.";

  const comparisonLabel =
    method === "traced" ? "loss pro-rata" : "traced pro-rata";

  const handleOpenReport = async (victim: VictimAttributionItem) => {
    setGenerating(true);
    try {
      const res = await onGenerateReport(
        isViewer ? null : victim.victim_id,
        actorName
      );
      setReportMeta(res);
      setReportVictim(victim);
    } finally {
      setGenerating(false);
    }
  };

  const activeEvidenceHash =
    reportMeta?.evidence_hash ?? attribution.evidence_hash ?? "";

  const displayEvidenceHash = isViewer
    ? maskAccountId(activeEvidenceHash, role)
    : activeEvidenceHash;

  return (
    <section
      aria-label="Victim-wise refund attribution"
      className="space-y-5 tabular-nums"
    >
      {/* Page header: title + plain decision sentence + controls */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--violet-border-30,var(--hairline))] bg-[var(--violet-tint,var(--surface-subtle))] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet,var(--primary))]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--violet,var(--primary))]" />
            <span>Stage 03 · Proposed Allocation</span>
          </div>
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--ink-muted,var(--text-secondary))] max-w-2xl">
            Compare traced and loss pro-rata proposed allocations across
            estimated remaining ledger funds, then prepare the investigating
            officer report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Attribution method"
            className="inline-flex h-8 items-center rounded-[var(--r-input,4px)] bg-[var(--surface-subtle,var(--surface-muted))] border border-[var(--hairline,var(--border))] p-0.5"
          >
            <button
              type="button"
              data-testid="method-btn-traced"
              aria-pressed={method === "traced"}
              onClick={() => onMethodChange("traced")}
              className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${method === "traced"
                ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] shadow-sm"
                : "text-[var(--ink-muted,var(--text-secondary))] hover:text-[var(--ink,var(--text))]"
                }`}
            >
              Traced pro-rata
            </button>
            <button
              type="button"
              data-testid="method-btn-loss"
              aria-pressed={method === "loss_pro_rata"}
              onClick={() => onMethodChange("loss_pro_rata")}
              className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${method === "loss_pro_rata"
                ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] shadow-sm"
                : "text-[var(--ink-muted,var(--text-secondary))] hover:text-[var(--ink,var(--text))]"
                }`}
            >
              Loss pro-rata
            </button>
          </div>

          {selectedVictim && (
            <button
              type="button"
              disabled={generating}
              data-testid={`victim-report-btn-${selectedVictim.victim_id}`}
              onClick={() => void handleOpenReport(selectedVictim)}
              className="btn-glass-primary inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[var(--r-input,4px)] bg-[var(--violet,var(--primary))] hover:bg-[var(--violet-hover,var(--primary))] text-[var(--on-violet,#fff)] text-[13px] font-semibold transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Print officer&apos;s report</span>
            </button>
          )}
        </div>
      </header>

      {/* Inline error banner (when refreshing with existing data) */}
      {error && (
        <div
          data-testid="attribution-error-banner"
          role="alert"
          className="rounded-[var(--r-panel,6px)] bg-[var(--critical-tint,var(--critical-soft))] border border-[var(--critical-rule,var(--critical-border))] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--critical-text,var(--critical))]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="h-7 px-2.5 rounded-[var(--r-input,4px)] border border-[var(--critical-rule,var(--critical-border))] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink,var(--text))]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Single Callout: human-review notice + estimate boundary + active method */}
      <div
        role="note"
        className="rounded-[var(--r-panel,6px)] border border-[var(--info-rule,var(--hairline))] bg-[var(--info-tint,var(--surface))] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Scale
            className="w-4 h-4 text-[var(--info-text,var(--primary))] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-[12px] leading-relaxed text-[var(--ink,var(--text))]">
            <span className="font-semibold">
              Proposed share, for investigating officer review.
            </span>{" "}
            <span className="text-[var(--ink-muted,var(--text-secondary))]">
              {methodExplanation} Figures are ledger-derived estimates—not
              bank-confirmed holds or completed refunds.
            </span>
          </div>
        </div>
      </div>

      {/* Compact single-strip summary bar */}
      <div className="rounded-[var(--r-panel,6px)] border border-[var(--hairline,var(--border))] bg-[var(--surface)] shadow-[var(--card-shadow)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--hairline,var(--border))]">
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted,var(--text-secondary))]">
            Reported victim loss
          </div>
          <div
            data-testid="attribution-total-loss"
            className="font-mono text-[20px] font-semibold text-[var(--ink,var(--text))] tabular-nums"
          >
            {formatINR(attribution.total_victim_loss)}
          </div>
          <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
            From supplied ledger
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted,var(--text-secondary))]">
            Estimated funds remaining
          </div>
          <div
            data-testid="attribution-total-held"
            className="font-mono text-[20px] font-semibold text-[var(--violet,var(--primary))] tabular-nums"
          >
            {formatINR(attribution.total_held)}
          </div>
          <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
            Ledger estimate · not bank-confirmed
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted,var(--text-secondary))]">
            Est. remaining share
          </div>
          <div
            data-testid="attribution-held-share"
            className="font-mono text-[20px] font-semibold text-[var(--info-text,var(--primary))] tabular-nums"
          >
            {remainingSharePct}%
          </div>
          <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
            {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"} basis
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted,var(--text-secondary))]">
            Victims and unattributed
          </div>
          <div className="flex items-baseline gap-2.5">
            <span
              data-testid="attribution-victim-count"
              className="font-mono text-[20px] font-semibold text-[var(--ink,var(--text))] tabular-nums"
            >
              {attribution.victims.length}
            </span>
            <span
              data-testid="attribution-unattributed"
              className={`font-mono text-[12px] tabular-nums ${attribution.unattributed_amount > 0
                ? "text-[var(--high-text,var(--high))] font-medium"
                : "text-[var(--ink-muted,var(--text-secondary))]"
                }`}
            >
              {formatINR(attribution.unattributed_amount)} unattributed
            </span>
          </div>
          <div
            data-testid="attribution-settlement-status"
            className="inline-flex items-center gap-1 text-[11px] text-[var(--high-text,var(--ink-muted))]"
          >
            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Settlement: Not yet refunded</span>
          </div>
        </div>
      </div>

      {/* Warnings & zero-remaining states */}
      {attribution.warnings.length > 0 && (
        <div
          data-testid="attribution-warnings"
          role="alert"
          className="rounded-[var(--r-panel,6px)] bg-[var(--high-tint,var(--high-soft))] border border-[var(--high-rule,var(--high-border))] px-4 py-3 space-y-1 text-[13px] text-[var(--high-text,var(--high))]"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Unattributed shortfall warning</span>
          </div>
          {attribution.warnings.map((w, idx) => (
            <p key={idx} className="text-[12px] leading-relaxed pl-6">
              {w}
            </p>
          ))}
        </div>
      )}

      {attribution.total_held === 0 && (
        <div
          data-testid="attribution-zero-held"
          role="note"
          className="rounded-[var(--r-panel,6px)] bg-[var(--high-tint,var(--high-soft))] border border-[var(--high-rule,var(--high-border))] px-4 py-3 flex items-center gap-2.5 text-[12px] text-[var(--high-text,var(--high))]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            No estimated intermediary funds remain in the supplied ledger (₹0
            attributable). All proposed shares are ₹0.
          </span>
        </div>
      )}

      {/* Two-column master-detail workspace */}
      {victims.length === 0 ? (
        <div
          data-testid="attribution-empty-victims"
          className="rounded-[var(--r-float,6px)] border border-[var(--hairline,var(--border))] bg-[var(--surface)] p-8 text-center text-[13px] text-[var(--ink-muted,var(--text-secondary))]"
        >
          No victim accounts are recorded for this case. Open another case or
          import a complaint ledger to calculate proposed refund shares.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Master forensic table of victims */}
          <section
            aria-label="Victims and proposed shares"
            data-testid="victim-refunds-table"
            className="lg:col-span-7 rounded-[var(--r-float,6px)] border border-[var(--hairline,var(--border))] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--hairline,var(--border))] bg-[var(--surface-subtle,var(--surface-muted))]/45 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[var(--ink,var(--text))]">
                Victims ({victims.length})
              </h2>
              <span className="text-[12px] text-[var(--ink-muted,var(--text-secondary))]">
                Select a row to inspect estimated source accounts and trail
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[var(--surface-subtle,var(--surface-muted))]/75 border-b border-[var(--hairline,var(--border))] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted,var(--text-secondary))]">
                    <th scope="col" className="text-left px-4 py-2.5">
                      Victim
                    </th>
                    <th scope="col" className="text-right px-3 py-2.5">
                      Reported loss
                    </th>
                    <th scope="col" className="text-right px-3 py-2.5">
                      Proposed share
                    </th>
                    <th scope="col" className="text-right px-3 py-2.5">
                      Est. of loss
                    </th>
                    <th scope="col" className="text-right px-4 py-2.5">
                      vs {comparisonLabel}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline,var(--border))]">
                  {victims.map((v, idx) => {
                    const isSelected = idx === selectedIndex;
                    const altShare = altShareByIndex.get(idx);
                    const diff =
                      typeof altShare === "number"
                        ? v.proposed_share - altShare
                        : null;
                    const lossSharePct = getLossSharePct(v);

                    return (
                      <tr
                        key={`${v.victim_id}-${idx}`}
                        data-testid={`victim-row-${v.victim_id}`}
                        role="button"
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedIndex(idx)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedIndex(idx);
                          }
                        }}
                        className={`cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${isSelected
                          ? "bg-[var(--violet-tint,var(--selected))] shadow-[inset_3px_0_0_var(--violet)]"
                          : "hover:bg-[var(--surface-subtle,var(--surface-muted))]/65"
                          }`}
                      >
                        <td className="px-4 py-2.5 align-middle">
                          <div className="min-w-0">
                            {renderCanonicalAccount(
                              v.victim_id,
                              role,
                              isViewer,
                              isViewer ? idx : undefined
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap font-mono text-[var(--ink,var(--text))] tabular-nums">
                          {formatINR(v.loss)}
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                          <span
                            data-testid={`victim-share-${v.victim_id}`}
                            className="font-mono font-semibold text-[var(--violet,var(--primary))]"
                          >
                            {formatINR(v.proposed_share)}
                            <span className="block text-xs text-[var(--verified-text)]">Confirmed pool share {formatINR(v.confirmed_share ?? 0)}</span>
                          </span>
                          <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
                            {v.share_pct.toFixed(1)}% of pool (estimate)
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap font-mono tabular-nums text-[var(--ink,var(--text))]">
                          {lossSharePct.toFixed(1)}%
                        </td>

                        <td className="px-4 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                          {diff !== null ? (
                            <span
                              data-testid={`victim-diff-${v.victim_id}`}
                              className={`inline-flex items-center justify-end gap-1 font-mono text-[12px] font-medium ${diff > 0
                                ? "text-[var(--verified-text,var(--safe))]"
                                : diff < 0
                                  ? "text-[var(--high-text,var(--high))]"
                                  : "text-[var(--ink-muted,var(--text-secondary))]"
                                }`}
                            >
                              {diff > 0 ? (
                                <TrendingUp
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : diff < 0 ? (
                                <TrendingDown
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Minus
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {diff > 0
                                  ? `+${formatINR(diff)}`
                                  : diff < 0
                                    ? `-${formatINR(Math.abs(diff))}`
                                    : "₹0"}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[12px] text-[var(--ink-muted,var(--text-secondary))]">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Conservation & rounding totals footer */}
            <div
              data-testid="attribution-totals-row"
              className="px-4 py-3 border-t border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] space-y-1.5 text-[12px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--ink,var(--text))]">
                  Total proposed across victims
                </span>
                <span className="font-mono font-semibold text-[var(--violet,var(--primary))] tabular-nums">
                  {formatINR(victimsSum)}
                </span>
              </div>
              {attribution.unattributed_amount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[var(--high-text,var(--high))]">
                  <span>Unattributed portion</span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatINR(attribution.unattributed_amount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 text-[var(--ink-muted,var(--text-secondary))]">
                <span>Whole-rupee rounding delta</span>
                <span
                  data-testid="attribution-rounding-delta"
                  className="font-mono font-medium text-[var(--ink,var(--text))] tabular-nums"
                >
                  {roundingDelta === 0
                    ? "₹0 (exact)"
                    : roundingDelta > 0
                      ? `+${formatINR(roundingDelta)}`
                      : `-${formatINR(Math.abs(roundingDelta))}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--hairline,var(--border))] text-[var(--ink-muted,var(--text-secondary))]">
                <span>Estimated remaining pool total (ledger)</span>
                <span className="font-mono font-semibold text-[var(--ink,var(--text))] tabular-nums">
                  {formatINR(attribution.total_held)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
                <span>Bank-confirmed pool</span>
                <strong>{formatINR(attribution.confirmed_pool ?? 0)}</strong>
              </div>
              {!!attribution.confirmed_unallocated && <p role="status">
                {formatINR(attribution.confirmed_unallocated)} of the confirmed pool needs reconciliation before allocation.
              </p>}
              <div className="flex justify-between gap-2 text-xs">
                <span>Refund settlement status</span>
                <span className="font-medium text-[var(--high-text,var(--high))]">
                  Shares are estimates. Release authorization required.
                </span>
              </div>
            </div>
          </section>

          {/* RIGHT: Sticky detail inspector */}
          <aside className="lg:col-span-5 lg:sticky lg:top-4 rounded-[var(--r-float,6px)] border border-[var(--hairline,var(--border))] bg-[var(--surface)] shadow-[var(--card-shadow)] divide-y divide-[var(--hairline,var(--border))]">
            {selectedVictim && (
              <>
                <section
                  aria-label="Estimated source accounts and officer report"
                  data-testid="victim-report-summary-panel"
                  className="p-4 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-medium text-[var(--ink-muted,var(--text-secondary))]">
                        Selected victim
                      </div>
                      <div>
                        {renderCanonicalAccount(
                          selectedVictim.victim_id,
                          role,
                          isViewer,
                          isViewer ? selectedIndex : undefined
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
                        Proposed share
                      </div>
                      <div className="font-mono text-[18px] font-semibold text-[var(--violet,var(--primary))] tabular-nums">
                        {formatINR(selectedVictim.proposed_share)}
                      </div>
                    </div>
                  </div>

                  {/* Estimated loss share progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px] text-[var(--ink-muted,var(--text-secondary))]">
                      <span>
                        {getLossSharePct(selectedVictim).toFixed(1)}% of{" "}
                        {formatINR(selectedVictim.loss)} reported loss
                      </span>
                      <span>
                        {selectedVictim.share_pct.toFixed(1)}% of est. pool
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle,var(--surface-muted))] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--violet,var(--primary))]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, getLossSharePct(selectedVictim))
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Settlement status separation */}
                  <div className="flex items-center justify-between gap-2 rounded-[var(--r-input,4px)] border border-[var(--gate-rule,var(--hairline))] bg-[var(--gate-tint,var(--paper))] px-3 py-2 text-[12px]">
                    <span className="text-[var(--ink-muted,var(--text-secondary))]">
                      Settlement status
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--gate-text,var(--high-text))]">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Proposal only · not yet refunded</span>
                    </span>
                  </div>

                  {/* Estimated remaining balance by intermediary account */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                        Estimated remaining by account (
                        {selectedVictim.holding_accounts.length})
                      </h3>
                      <span className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
                        {method === "traced"
                          ? "Traced pro-rata"
                          : "Loss pro-rata"}
                      </span>
                    </div>

                    {selectedVictim.holding_accounts.length === 0 ? (
                      <p className="text-[12px] text-[var(--ink-muted,var(--text-secondary))] py-1">
                        No estimated remaining balances attributed to this
                        victim.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--hairline,var(--border))] border-t border-b border-[var(--hairline,var(--border))]">
                        {selectedVictim.holding_accounts.map((h, hIdx) => (
                          <li
                            key={`${h.account_id}-${hIdx}`}
                            className="py-2 flex items-center justify-between gap-3 text-[13px]"
                          >
                            <div className="min-w-0">
                              {renderCanonicalAccount(
                                h.account_id,
                                role,
                                isViewer
                              )}
                            </div>
                            <span className="font-mono font-medium text-[var(--ink,var(--text))] tabular-nums whitespace-nowrap shrink-0">
                              {formatINR(h.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[11px] text-[var(--ink-muted,var(--text-secondary))]">
                      Ledger-derived balance attribution; confirm actual bank
                      holds separately in Freeze requests.
                    </p>
                  </div>
                </section>

                {/* Traced fund trail section */}
                <section
                  aria-label="Selected victim fund trail"
                  data-testid="victim-trail-panel"
                  className="p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                      Traced trail to remaining accounts
                    </h3>
                    <span className="font-mono text-[12px] text-[var(--ink-muted,var(--text-secondary))] tabular-nums">
                      {selectedVictim.paths.length}{" "}
                      {selectedVictim.paths.length === 1 ? "path" : "paths"}
                    </span>
                  </div>

                  {selectedVictim.paths.length === 0 ? (
                    <p className="text-[12px] text-[var(--ink-muted,var(--text-secondary))]">
                      No traced fund trail paths to remaining balances recorded
                      for this victim under the selected method.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {selectedVictim.paths.map((path, pIdx) => (
                        <div
                          key={pIdx}
                          className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-mono text-[var(--ink,var(--text))]">
                            {path.map((node, nIdx) => (
                              <React.Fragment key={`${node}-${nIdx}`}>
                                <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--surface)] border border-[var(--hairline,var(--border))]">
                                  {formatPathNode(node)}
                                </span>
                                {nIdx < path.length - 1 && (
                                  <ArrowRight
                                    className="w-3 h-3 text-[var(--ink-muted,var(--text-secondary))]"
                                    aria-hidden="true"
                                  />
                                )}
                              </React.Fragment>
                            ))}
                          </div>

                          <div className="space-y-1.5 pt-2 border-t border-[var(--hairline,var(--border))]">
                            {path.slice(0, -1).map((fromNode, hIdx) => {
                              const toNode = path[hIdx + 1];
                              const edgeKey = `${fromNode}->${toNode}`;
                              const matchedSteps =
                                stepsByEdge.get(edgeKey) ?? [];
                              const hopTotal = matchedSteps.reduce(
                                (acc, st) => acc + st.amount,
                                0
                              );
                              const primaryStep = matchedSteps[0];

                              return (
                                <div
                                  key={`${edgeKey}-${hIdx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 text-[12px]"
                                >
                                  <span className="font-mono text-[var(--ink,var(--text))]">
                                    {formatPathNode(fromNode)} →{" "}
                                    {formatPathNode(toNode)}
                                  </span>
                                  {matchedSteps.length > 0 ? (
                                    <span className="inline-flex items-center gap-2 tabular-nums">
                                      <span className="text-[var(--ink-muted,var(--text-secondary))]">
                                        {primaryStep.channel}, incident time{" "}
                                        {formatIstTimestamp(
                                          primaryStep.timestamp
                                        )}
                                      </span>
                                      <span className="font-mono font-medium text-[var(--ink,var(--text))]">
                                        {formatINR(hopTotal)}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-[var(--ink-muted,var(--text-secondary))]">
                                      Traced hop
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Evidence hash & audit notice */}
                <div className="p-4 space-y-2.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--ink-muted,var(--text-secondary))]">
                      Evidence hash (SHA-256)
                    </span>
                    {activeEvidenceHash ? (
                      isViewer ? (
                        <code
                          data-testid="officer-summary-evidence-hash"
                          className="font-mono text-[var(--ink,var(--text))]"
                        >
                          {displayEvidenceHash} (copy restricted)
                        </code>
                      ) : (
                        <CopyHash
                          value={activeEvidenceHash}
                          testId="officer-summary-evidence-hash"
                        />
                      )
                    ) : (
                      <span className="text-[var(--ink-muted,var(--text-secondary))]">
                        Generated on report print
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[var(--verified-text,var(--safe))]">
                    <ShieldCheck
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Report generation is recorded on the SHA-256 audit chain.
                    </span>
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Officer Report Modal */}
      {reportVictim && (
        <div
          data-testid="victim-officer-report-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Investigating Officer Victim Refund Report"
          onClick={() => setReportVictim(null)}
          className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-[var(--r-float,10px)] border border-[var(--hairline,var(--border))] bg-[var(--surface)] shadow-xl max-h-[86vh] flex flex-col overflow-hidden print:bg-white print:text-black print:shadow-none print:border-0"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--hairline,var(--border))] flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h2 className="text-[15px] font-semibold text-[var(--ink,var(--text))] pt-1">
                  Investigating officer refund attribution report
                </h2>
                <p className="text-[12px] text-[var(--ink-muted,var(--text-secondary))] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Proposed share, for investigating officer review — not a
                    bank-confirmed hold or completed refund
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportVictim(null)}
                aria-label="Close officer report"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--r-input,4px)] text-[var(--ink-muted,var(--text-secondary))] hover:text-[var(--ink,var(--text))] hover:bg-[var(--surface-subtle,var(--surface-muted))] transition-colors print:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 space-y-5 overflow-y-auto min-h-0 flex-1 text-[13px]">
              {/* Metadata grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Case ID
                  </div>
                  <div className="font-mono text-[var(--ink,var(--text))] break-all">
                    {attribution.case_id}
                  </div>
                </div>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Attribution method
                  </div>
                  <div className="font-medium text-[var(--violet,var(--primary))]">
                    {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                  </div>
                </div>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Victim account
                  </div>
                  <div>
                    {renderCanonicalAccount(
                      reportVictim.victim_id,
                      role,
                      isViewer
                    )}
                  </div>
                </div>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Settlement status &amp; logged time
                  </div>
                  <div className="font-medium text-[var(--high-text,var(--high))]">
                    Not yet refunded (proposal)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted,var(--text-secondary))] tabular-nums">
                    {formatIstTimestamp(
                      reportMeta?.generated_at ?? new Date().toISOString()
                    )}
                  </div>
                </div>
              </div>

              {/* Financial summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Reported victim loss
                  </div>
                  <div className="font-mono text-[15px] font-semibold text-[var(--ink,var(--text))] tabular-nums">
                    {formatINR(reportVictim.loss)}
                  </div>
                </div>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Proposed share (estimate)
                  </div>
                  <div className="font-mono text-[15px] font-semibold text-[var(--violet,var(--primary))] tabular-nums">
                    {formatINR(reportVictim.proposed_share)}
                  </div>
                </div>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5 tabular-nums">
                  <div className="text-[var(--ink-muted,var(--text-secondary))]">
                    Estimated share ratios
                  </div>
                  <div className="font-medium text-[var(--violet,var(--primary))]">
                    {reportVictim.share_pct.toFixed(2)}% of est. pool
                  </div>
                  <div className="text-[var(--ink,var(--text))]">
                    {getLossSharePct(reportVictim).toFixed(2)}% of reported loss
                  </div>
                </div>
              </div>

              {/* Estimated remaining by account */}
              <div className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                  Estimated remaining by account (ledger-derived)
                </h3>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] divide-y divide-[var(--hairline,var(--border))]">
                  {reportVictim.holding_accounts.length === 0 ? (
                    <div className="px-3 py-2.5 text-[12px] text-[var(--ink-muted,var(--text-secondary))]">
                      No estimated remaining balances
                    </div>
                  ) : (
                    reportVictim.holding_accounts.map((h, i) => (
                      <div
                        key={`${h.account_id}-${i}`}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                      >
                        {renderCanonicalAccount(h.account_id, role, isViewer)}
                        <span className="font-mono font-medium text-[var(--ink,var(--text))] tabular-nums">
                          {formatINR(h.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Traced trail */}
              <div className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                  Traced trail
                </h3>
                <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-1.5 font-mono text-[12px] text-[var(--ink,var(--text))]">
                  {reportVictim.paths.length === 0 ? (
                    <span className="font-sans text-[var(--ink-muted,var(--text-secondary))]">
                      No direct paths
                    </span>
                  ) : (
                    reportVictim.paths.map((p, idx) => (
                      <div key={idx}>{p.map(formatPathNode).join(" -> ")}</div>
                    ))
                  )}
                </div>
              </div>

              {/* Evidence hash */}
              <div className="rounded-[var(--r-input,4px)] border border-[var(--hairline,var(--border))] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="text-[var(--ink-muted,var(--text-secondary))]">
                  Evidence hash (SHA-256)
                </span>
                {activeEvidenceHash ? (
                  isViewer ? (
                    <code
                      data-testid="officer-report-evidence-hash"
                      className="font-mono text-[var(--ink,var(--text))]"
                    >
                      {displayEvidenceHash}
                    </code>
                  ) : (
                    <CopyHash
                      value={activeEvidenceHash}
                      testId="officer-report-evidence-hash"
                    />
                  )
                ) : (
                  <span className="text-[var(--ink-muted,var(--text-secondary))]">
                    Pending audit record
                  </span>
                )}
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-5 py-3.5 border-t border-[var(--hairline,var(--border))] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex h-8 items-center rounded-[var(--r-input,4px)] bg-[var(--surface-subtle,var(--surface-muted))] border border-[var(--hairline,var(--border))] p-0.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setConsolidatedReport(false)}
                    className={`h-7 px-2.5 rounded-[4px] font-medium transition-colors ${!consolidatedReport
                      ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] shadow-sm"
                      : "text-[var(--ink-muted,var(--text-secondary))]"
                      }`}
                  >
                    This victim PDF
                  </button>
                  <button
                    type="button"
                    data-testid="victim-report-consolidated-toggle"
                    onClick={() => setConsolidatedReport(true)}
                    className={`h-7 px-2.5 rounded-[4px] font-medium transition-colors ${consolidatedReport
                      ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] shadow-sm"
                      : "text-[var(--ink-muted,var(--text-secondary))]"
                      }`}
                  >
                    Consolidated case PDF
                  </button>
                </div>

                <ReportPdfActions
                  caseId={attribution.case_id}
                  role={role}
                  actor={actorName}
                  reportType="refund_attribution"
                  method={method}
                  victimId={consolidatedReport ? null : reportVictim.victim_id}
                  primaryLabel={
                    consolidatedReport
                      ? "Download consolidated A4 PDF"
                      : "Download victim A4 PDF"
                  }
                  primaryTestId="print-officer-report-btn"
                  onAuditUpdated={onAuditUpdated}
                />
              </div>

              <button
                type="button"
                onClick={() => setReportVictim(null)}
                className="h-8 px-3.5 rounded-[var(--r-input,4px)] border border-[var(--hairline-strong,var(--border))] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink,var(--text))] hover:border-[var(--violet,var(--primary))] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
