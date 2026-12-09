import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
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
        <code className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-[var(--paper,var(--surface-muted))] text-[var(--muted-ink,var(--text-secondary))] shrink-0">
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
        <code className="font-mono text-[11px] text-[var(--muted-ink,var(--text-secondary))] shrink-0">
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

  const getLossRecoveryPct = (v: VictimAttributionItem): number =>
    v.loss_recovery_pct ??
    (v.loss > 0 ? Math.round((v.proposed_share / v.loss) * 10000) / 100 : 0);

  if (loading && !attribution) {
    return (
      <section aria-label="Victim-wise refund attribution" className="space-y-5">
        <header className="space-y-1">
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--muted-ink,var(--text-secondary))]">
            Review proposed victim refund shares and prepare the investigating
            officer report.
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
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--muted-ink,var(--text-secondary))]">
            Review proposed victim refund shares and prepare the investigating
            officer report.
          </p>
        </header>
        <div
          data-testid="attribution-error-banner"
          role="alert"
          className="rounded-[6px] border border-[var(--critical-border)] bg-[var(--critical-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-[13px] text-[var(--critical)]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[var(--hairline-strong,var(--border))] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink,var(--text))] hover:bg-[var(--violet-hover-4,var(--surface-muted))] transition-colors"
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

  const heldSharePct =
    attribution.total_victim_loss > 0
      ? ((attribution.total_held / attribution.total_victim_loss) * 100).toFixed(
        1
      )
      : "0.0";

  const victimsSum = attribution.victims.reduce(
    (sum, v) => sum + v.proposed_share,
    0
  );

  const methodExplanation =
    method === "traced"
      ? "Traced pro-rata follows each victim's actual transfer path hop-by-hop using proportional deductions on commingled balances."
      : "Loss pro-rata allocates the held bank pool in direct proportion to each victim's reported loss.";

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
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--ink,var(--text))]">
            Refund shares
          </h1>
          <p className="text-[13px] text-[var(--muted-ink,var(--text-secondary))] max-w-2xl">
            Compare traced and loss pro-rata allocations across held bank
            balances, then print the investigating officer report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Attribution method"
            className="inline-flex h-8 items-center rounded-[4px] bg-[var(--paper,var(--surface-muted))] border border-[var(--hairline,var(--border))] p-0.5"
          >
            <button
              type="button"
              data-testid="method-btn-traced"
              aria-pressed={method === "traced"}
              onClick={() => onMethodChange("traced")}
              className={`h-7 px-2.5 rounded-[3px] text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${method === "traced"
                ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] border border-[var(--violet-border-30,var(--border))]"
                : "text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--ink,var(--text))] border border-transparent"
                }`}
            >
              Traced pro-rata
            </button>
            <button
              type="button"
              data-testid="method-btn-loss"
              aria-pressed={method === "loss_pro_rata"}
              onClick={() => onMethodChange("loss_pro_rata")}
              className={`h-7 px-2.5 rounded-[3px] text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${method === "loss_pro_rata"
                ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] border border-[var(--violet-border-30,var(--border))]"
                : "text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--ink,var(--text))] border border-transparent"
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
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[4px] bg-[var(--violet,var(--primary))] hover:bg-[var(--violet-hover,var(--primary))] text-white text-[13px] font-medium transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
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
          className="rounded-[6px] bg-[var(--critical-soft)] border border-[var(--critical-border)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--critical)]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="h-7 px-2.5 rounded-[4px] border border-[var(--critical-border)] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink,var(--text))]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Single Callout: human-review notice + active method explanation */}
      <div
        role="note"
        className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Scale
            className="w-4 h-4 text-[var(--violet,var(--primary))] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-[12px] leading-relaxed text-[var(--ink,var(--text))]">
            <span className="font-semibold">
              Proposed share, for investigating officer review.
            </span>{" "}
            <span className="text-[var(--muted-ink,var(--text-secondary))]">
              {methodExplanation}
            </span>
          </div>
        </div>
      </div>

      {/* Compact single-strip summary bar (hairline divided, tabular sans) */}
      <div className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[var(--hairline,var(--border))]">
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Total victim loss
          </div>
          <div
            data-testid="attribution-total-loss"
            className="text-[20px] font-semibold text-[var(--ink,var(--text))] tabular-nums"
          >
            {formatINR(attribution.total_victim_loss)}
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Held in bank accounts
          </div>
          <div
            data-testid="attribution-total-held"
            className="text-[20px] font-semibold text-[var(--safe)] tabular-nums"
          >
            {formatINR(attribution.total_held)}
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Recoverable share
          </div>
          <div
            data-testid="attribution-held-share"
            className="text-[20px] font-semibold text-[var(--violet,var(--primary))] tabular-nums"
          >
            {heldSharePct}%
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Victims and unattributed
          </div>
          <div className="flex items-baseline gap-2.5">
            <span
              data-testid="attribution-victim-count"
              className="text-[20px] font-semibold text-[var(--ink,var(--text))] tabular-nums"
            >
              {attribution.victims.length}
            </span>
            <span
              data-testid="attribution-unattributed"
              className={`text-[12px] tabular-nums ${attribution.unattributed_amount > 0
                ? "text-[var(--high-text,var(--high))] font-medium"
                : "text-[var(--muted-ink,var(--text-secondary))]"
                }`}
            >
              {formatINR(attribution.unattributed_amount)} unattributed
            </span>
          </div>
        </div>
      </div>

      {/* Warnings & zero-held states (tokenised, no hard-coded hex) */}
      {attribution.warnings.length > 0 && (
        <div
          data-testid="attribution-warnings"
          role="alert"
          className="rounded-[6px] bg-[var(--high-soft)] border border-[var(--high-border)] px-4 py-3 space-y-1 text-[13px] text-[var(--high-text,var(--high))]"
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
          className="rounded-[6px] bg-[var(--high-soft)] border border-[var(--high-border)] px-4 py-3 flex items-center gap-2.5 text-[12px] text-[var(--high-text,var(--high))]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            No held intermediary funds remain in this case (₹0 recoverable). All
            proposed shares are ₹0.
          </span>
        </div>
      )}

      {/* Two-column master-detail workspace */}
      {victims.length === 0 ? (
        <div
          data-testid="attribution-empty-victims"
          className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] p-8 text-center text-[13px] text-[var(--muted-ink,var(--text-secondary))]"
        >
          No victim accounts are recorded for this case. Open another case or
          import a complaint ledger to calculate refund shares.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Master forensic table of victims */}
          <section
            aria-label="Victims and proposed shares"
            data-testid="victim-refunds-table"
            className="lg:col-span-7 rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--hairline,var(--border))] flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--ink,var(--text))]">
                Victims ({victims.length})
              </h2>
              <span className="text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                Select a row to inspect holding accounts and trail
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[var(--paper,var(--surface-muted))] border-b border-[var(--hairline,var(--border))] text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
                    <th scope="col" className="text-left px-4 py-2 font-medium">
                      Victim
                    </th>
                    <th scope="col" className="text-right px-3 py-2 font-medium">
                      Reported loss
                    </th>
                    <th scope="col" className="text-right px-3 py-2 font-medium">
                      Proposed share
                    </th>
                    <th scope="col" className="text-right px-3 py-2 font-medium">
                      Recovery
                    </th>
                    <th scope="col" className="text-right px-4 py-2 font-medium">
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
                    const recoveryPct = getLossRecoveryPct(v);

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
                          ? "bg-[var(--violet-hover-4,var(--selected))]"
                          : "hover:bg-[var(--violet-hover-4,var(--surface-muted))]"
                          }`}
                      >
                        <td className="px-4 py-2.5 align-middle">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-5 rounded-full shrink-0 transition-colors ${isSelected
                                ? "bg-[var(--violet,var(--primary))]"
                                : "bg-transparent"
                                }`}
                            />
                            <div className="min-w-0">
                              {renderCanonicalAccount(
                                v.victim_id,
                                role,
                                isViewer,
                                isViewer ? idx : undefined
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap text-[var(--ink,var(--text))] tabular-nums">
                          {formatINR(v.loss)}
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                          <span
                            data-testid={`victim-share-${v.victim_id}`}
                            className="font-semibold text-[var(--safe)]"
                          >
                            {formatINR(v.proposed_share)}
                          </span>
                          <div className="text-[11px] text-[var(--muted-ink,var(--text-secondary))]">
                            {v.share_pct.toFixed(1)}% of pool
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums text-[var(--ink,var(--text))]">
                          {recoveryPct.toFixed(1)}%
                        </td>

                        <td className="px-4 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                          {diff !== null ? (
                            <span
                              data-testid={`victim-diff-${v.victim_id}`}
                              className={`inline-flex items-center justify-end gap-1 text-[12px] font-medium ${diff > 0
                                ? "text-[var(--safe)]"
                                : diff < 0
                                  ? "text-[var(--high-text,var(--high))]"
                                  : "text-[var(--muted-ink,var(--text-secondary))]"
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
                            <span className="text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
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

            {/* Conservation totals footer */}
            <div
              data-testid="attribution-totals-row"
              className="px-4 py-3 border-t border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] space-y-1.5 text-[12px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--ink,var(--text))]">
                  Total allocated across victims
                </span>
                <span className="font-semibold text-[var(--safe)] tabular-nums">
                  {formatINR(victimsSum)}
                </span>
              </div>
              {attribution.unattributed_amount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[var(--high-text,var(--high))]">
                  <span>Unattributed pool</span>
                  <span className="font-medium tabular-nums">
                    {formatINR(attribution.unattributed_amount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 text-[var(--muted-ink,var(--text-secondary))]">
                <span>Matches held bank pool total</span>
                <span className="font-medium text-[var(--ink,var(--text))] tabular-nums">
                  {formatINR(attribution.total_held)}
                </span>
              </div>
            </div>
          </section>

          {/* RIGHT: Sticky detail inspector (Summary, Holding Accounts, Traced Paths, Audit) */}
          <aside className="lg:col-span-5 lg:sticky lg:top-4 rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] divide-y divide-[var(--hairline,var(--border))]">
            {selectedVictim && (
              <>
                {/* Selected victim summary & holding accounts */}
                <section
                  aria-label="Custody holding accounts and officer report"
                  data-testid="victim-report-summary-panel"
                  className="p-4 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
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
                      <div className="text-[11px] text-[var(--muted-ink,var(--text-secondary))]">
                        Proposed share
                      </div>
                      <div className="text-[18px] font-semibold text-[var(--safe)] tabular-nums">
                        {formatINR(selectedVictim.proposed_share)}
                      </div>
                    </div>
                  </div>

                  {/* Recovery progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                      <span>
                        {getLossRecoveryPct(selectedVictim).toFixed(1)}% of{" "}
                        {formatINR(selectedVictim.loss)} loss
                      </span>
                      <span>
                        {selectedVictim.share_pct.toFixed(1)}% of held pool
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--paper,var(--surface-muted))] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--violet,var(--primary))]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, getLossRecoveryPct(selectedVictim))
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Holding accounts list */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                        Holding accounts (
                        {selectedVictim.holding_accounts.length})
                      </h3>
                      <span className="text-[11px] text-[var(--muted-ink,var(--text-secondary))]">
                        {method === "traced"
                          ? "Traced pro-rata"
                          : "Loss pro-rata"}
                      </span>
                    </div>

                    {selectedVictim.holding_accounts.length === 0 ? (
                      <p className="text-[12px] text-[var(--muted-ink,var(--text-secondary))] py-1">
                        No held balances attributed to this victim.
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
                            <span className="font-medium text-[var(--ink,var(--text))] tabular-nums whitespace-nowrap shrink-0">
                              {formatINR(h.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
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
                      Trail to holding accounts
                    </h3>
                    <span className="text-[12px] text-[var(--muted-ink,var(--text-secondary))] tabular-nums">
                      {selectedVictim.paths.length}{" "}
                      {selectedVictim.paths.length === 1 ? "path" : "paths"}
                    </span>
                  </div>

                  {selectedVictim.paths.length === 0 ? (
                    <p className="text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                      No held fund trail paths recorded for this victim under
                      the selected method.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {selectedVictim.paths.map((path, pIdx) => (
                        <div
                          key={pIdx}
                          className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-mono text-[var(--ink,var(--text))]">
                            {path.map((node, nIdx) => (
                              <React.Fragment key={`${node}-${nIdx}`}>
                                <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--surface)] border border-[var(--hairline,var(--border))]">
                                  {formatPathNode(node)}
                                </span>
                                {nIdx < path.length - 1 && (
                                  <ArrowRight
                                    className="w-3 h-3 text-[var(--muted-ink,var(--text-secondary))]"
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
                                      <span className="text-[var(--muted-ink,var(--text-secondary))]">
                                        {primaryStep.channel}, incident time{" "}
                                        {formatIstTimestamp(
                                          primaryStep.timestamp
                                        )}
                                      </span>
                                      <span className="font-medium text-[var(--ink,var(--text))]">
                                        {formatINR(hopTotal)}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-[var(--muted-ink,var(--text-secondary))]">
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
                    <span className="font-medium text-[var(--muted-ink,var(--text-secondary))]">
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
                      <span className="text-[var(--muted-ink,var(--text-secondary))]">
                        Generated on report print
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[var(--safe)]">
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

      {/* Officer Report Modal (solid 10px surface, opacity-only scrim, sticky footer) */}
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
            className="w-full max-w-2xl rounded-[10px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] shadow-xl max-h-[86vh] flex flex-col overflow-hidden print:bg-white print:text-black print:shadow-none print:border-0"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--hairline,var(--border))] flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h2 className="text-[15px] font-semibold text-[var(--ink,var(--text))] pt-1">
                  Investigating officer refund attribution report
                </h2>
                <p className="text-[12px] text-[var(--muted-ink,var(--text-secondary))] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Proposed share, for investigating officer review</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportVictim(null)}
                aria-label="Close officer report"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[4px] text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--ink,var(--text))] hover:bg-[var(--violet-hover-4,var(--surface-muted))] transition-colors print:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 space-y-5 overflow-y-auto flex-1 text-[13px]">
              {/* Metadata grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Case ID
                  </div>
                  <div className="font-mono text-[var(--ink,var(--text))] break-all">
                    {attribution.case_id}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Attribution method
                  </div>
                  <div className="font-medium text-[var(--violet,var(--primary))]">
                    {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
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
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Logged at
                  </div>
                  <div className="text-[var(--ink,var(--text))] tabular-nums">
                    {formatIstTimestamp(
                      reportMeta?.generated_at ?? new Date().toISOString()
                    )}
                  </div>
                </div>
              </div>

              {/* Financial summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Victim loss
                  </div>
                  <div className="text-[15px] font-semibold text-[var(--ink,var(--text))] tabular-nums">
                    {formatINR(reportVictim.loss)}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Proposed share
                  </div>
                  <div className="text-[15px] font-semibold text-[var(--safe)] tabular-nums">
                    {formatINR(reportVictim.proposed_share)}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] px-3 py-2.5 space-y-0.5 tabular-nums">
                  <div className="text-[var(--muted-ink,var(--text-secondary))]">
                    Recovery ratios
                  </div>
                  <div className="font-medium text-[var(--violet,var(--primary))]">
                    {reportVictim.share_pct.toFixed(2)}% of held pool
                  </div>
                  <div className="text-[var(--ink,var(--text))]">
                    {getLossRecoveryPct(reportVictim).toFixed(2)}% of loss
                  </div>
                </div>
              </div>

              {/* Holding accounts */}
              <div className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                  Holding accounts
                </h3>
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] divide-y divide-[var(--hairline,var(--border))]">
                  {reportVictim.holding_accounts.length === 0 ? (
                    <div className="px-3 py-2.5 text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                      No held balances
                    </div>
                  ) : (
                    reportVictim.holding_accounts.map((h, i) => (
                      <div
                        key={`${h.account_id}-${i}`}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                      >
                        {renderCanonicalAccount(h.account_id, role, isViewer)}
                        <span className="font-medium text-[var(--ink,var(--text))] tabular-nums">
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
                <div className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2.5 space-y-1.5 font-mono text-[12px] text-[var(--ink,var(--text))]">
                  {reportVictim.paths.length === 0 ? (
                    <span className="font-sans text-[var(--muted-ink,var(--text-secondary))]">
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
              <div className="rounded-[4px] border border-[var(--hairline,var(--border))] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="text-[var(--muted-ink,var(--text-secondary))]">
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
                  <span className="text-[var(--muted-ink,var(--text-secondary))]">
                    Pending audit record
                  </span>
                )}
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="sticky bottom-0 px-5 py-3.5 border-t border-[var(--hairline,var(--border))] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex h-8 items-center rounded-[4px] bg-[var(--paper,var(--surface-muted))] border border-[var(--hairline,var(--border))] p-0.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setConsolidatedReport(false)}
                    className={`h-7 px-2.5 rounded-[3px] font-medium transition-colors ${!consolidatedReport
                      ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] border border-[var(--violet-border-30,var(--border))]"
                      : "text-[var(--muted-ink,var(--text-secondary))] border border-transparent"
                      }`}
                  >
                    This victim PDF
                  </button>
                  <button
                    type="button"
                    data-testid="victim-report-consolidated-toggle"
                    onClick={() => setConsolidatedReport(true)}
                    className={`h-7 px-2.5 rounded-[3px] font-medium transition-colors ${consolidatedReport
                      ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] border border-[var(--violet-border-30,var(--border))]"
                      : "text-[var(--muted-ink,var(--text-secondary))] border border-transparent"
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
                className="h-8 px-3.5 rounded-[4px] border border-[var(--hairline-strong,var(--border))] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink,var(--text))] hover:bg-[var(--violet-hover-4,var(--surface-muted))] transition-colors"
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