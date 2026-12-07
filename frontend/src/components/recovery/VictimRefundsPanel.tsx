import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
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
import { formatIstTimestamp } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId, shouldMaskPii } from "../../utils/rbac";
import { CopyHash } from "../common/CopyHash";
import { EntityLabel } from "../common/EntityLabel";
import { Logo } from "../common/Logo";
import { ReportPdfActions } from "../common/ReportPdfActions";
import { PageHeader, SkeletonLoader } from "../common/SkeletonLoader";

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

  if (loading && !attribution) {
    return (
      <section aria-label="Victim-wise refund attribution" className="space-y-6">
        <PageHeader
          eyebrow="Step 3 · Exact Rational Attribution"
          title="Victim Refunds"
          description="Proposed share, for investigating officer review."
        />
        <SkeletonLoader />
      </section>
    );
  }

  if (error && !attribution) {
    return (
      <section aria-label="Victim-wise refund attribution" className="space-y-6">
        <PageHeader
          eyebrow="Step 3 · Exact Rational Attribution"
          title="Victim Refunds"
          description="Proposed share, for investigating officer review."
        />
        <div
          data-testid="attribution-error-banner"
          role="alert"
          className="k-card border-[var(--critical-border)] bg-[var(--critical-soft)] flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 text-sm text-[var(--critical)]">
            <AlertCircle className="w-5 h-5 text-[var(--critical)] shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="k-btn-secondary px-4 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--link)]" />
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
      ? "Traced pro-rata follows each victim's actual path hop-by-hop using proportional deductions on commingled balances."
      : "Loss pro-rata splits the total held pool in direct proportion to each victim's reported loss.";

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

  const renderAccountRef = (id: string, fallbackIndex?: number) => {
    if (isViewer || id.includes("*")) {
      const masked = id.includes("*") ? id : maskAccountId(id, role);
      return (
        <span className="inline-flex items-center gap-1.5">
          {typeof fallbackIndex === "number" && (
            <span className="text-xs font-medium text-[var(--text)]">
              Victim #{fallbackIndex + 1}
            </span>
          )}
          <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--text)]">
            {masked}
          </code>
        </span>
      );
    }
    return <EntityLabel accountId={id} role={role} showSecondary={false} />;
  };

  const formatPathNode = (node: string) =>
    isViewer || node.includes("*") ? maskAccountId(node, role) : node;

  const activeEvidenceHash =
    reportMeta?.evidence_hash ?? attribution.evidence_hash ?? "";

  const displayEvidenceHash = isViewer
    ? maskAccountId(activeEvidenceHash, role)
    : activeEvidenceHash;

  return (
    <section
      aria-label="Victim-wise refund attribution"
      className="space-y-6 tabular-nums"
    >
      <PageHeader
        eyebrow="Step 3 · Exact Rational Attribution"
        title="Victim Refunds"
        description={methodExplanation}
        badge={
          <span className="k-chip-accent text-xs font-medium px-2.5 py-1 rounded-full">
            Proposed share, for investigating officer review
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Attribution method"
              className="inline-flex rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] p-1 gap-1"
            >
              <button
                type="button"
                data-testid="method-btn-traced"
                aria-pressed={method === "traced"}
                onClick={() => onMethodChange("traced")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  method === "traced"
                    ? "bg-[var(--primary)]/18 text-[var(--link)] border border-[var(--primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                }`}
              >
                Traced pro-rata
              </button>
              <button
                type="button"
                data-testid="method-btn-loss"
                aria-pressed={method === "loss_pro_rata"}
                onClick={() => onMethodChange("loss_pro_rata")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  method === "loss_pro_rata"
                    ? "bg-[var(--primary)]/18 text-[var(--link)] border border-[var(--primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text)]"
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
                className="k-btn-primary px-4 text-xs"
              >
                <Printer className="w-4 h-4" />
                <span>Print officer&apos;s report</span>
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div
          data-testid="attribution-error-banner"
          role="alert"
          className="rounded-2xl bg-[var(--critical-soft)] border border-[var(--critical-border)] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--critical)]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[var(--critical)]" />
            <span>{error}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="k-btn-secondary !h-8 px-3 text-xs"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Total Lost</div>
          <div
            data-testid="attribution-total-loss"
            className="text-2xl font-bold font-mono text-[var(--text)]"
          >
            {formatINR(attribution.total_victim_loss)}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Total Held (Proposed share)
          </div>
          <div
            data-testid="attribution-total-held"
            className="text-2xl font-bold font-mono text-[var(--safe)]"
          >
            {formatINR(attribution.total_held)}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Held Share</div>
          <div
            data-testid="attribution-held-share"
            className="text-2xl font-bold font-mono text-[var(--link)]"
          >
            {heldSharePct}%
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Victims · Unattributed
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="attribution-victim-count"
              className="text-2xl font-bold font-mono text-[var(--text)]"
            >
              {attribution.victims.length}
            </span>
            <span
              data-testid="attribution-unattributed"
              className={`text-xs font-mono ${
                attribution.unattributed_amount > 0
                  ? "text-[var(--high)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {formatINR(attribution.unattributed_amount)} unattributed
            </span>
          </div>
        </div>
      </div>

      {attribution.warnings.length > 0 && (
        <div
          data-testid="attribution-warnings"
          role="alert"
          className="rounded-2xl bg-[var(--high-soft)] border border-[var(--high-border)] px-5 py-3.5 space-y-1 text-sm text-[#FDE68A]"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-[var(--high)]" />
            <span>Unattributed Shortfall Warning</span>
          </div>
          {attribution.warnings.map((w, idx) => (
            <p key={idx} className="text-xs text-[#FDE68A]/90">
              {w}
            </p>
          ))}
        </div>
      )}

      {attribution.total_held === 0 && (
        <div
          data-testid="attribution-zero-held"
          className="k-tile p-4 flex items-center gap-3 text-xs text-[var(--high)] border border-[var(--high-border)]"
        >
          <AlertTriangle className="w-4 h-4 text-[var(--high)] shrink-0" />
          <span>
            No held intermediary funds remain in this case (₹0 recoverable). All
            proposed shares are ₹0.
          </span>
        </div>
      )}

      {victims.length === 0 ? (
        <div
          data-testid="attribution-empty-victims"
          className="k-card p-8 text-center text-sm text-[var(--text-secondary)]"
        >
          No victim accounts are recorded for this case.
        </div>
      ) : (
        <div className="k-inspector-grid items-start">
          <section
            aria-label="Victims and proposed shares"
            data-testid="victim-refunds-table"
            className="k-glass-2 p-5 space-y-3"
          >
            <div className="pb-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                1. Victims ({victims.length})
              </div>
              <span className="text-[11px] text-[var(--text-secondary)]">
                Click to inspect trail
              </span>
            </div>

            <div className="space-y-2.5">
              {victims.map((v, idx) => {
                const isSelected = idx === selectedIndex;
                const altShare = altShareByIndex.get(idx);
                const diff =
                  typeof altShare === "number"
                    ? v.proposed_share - altShare
                    : null;
                const barWidth =
                  attribution.total_held > 0
                    ? Math.min(
                        100,
                        Math.max(
                          4,
                          (v.proposed_share / attribution.total_held) * 100
                        )
                      )
                    : 0;

                return (
                  <button
                    key={`${v.victim_id}-${idx}`}
                    type="button"
                    data-testid={`victim-row-${v.victim_id}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedIndex(idx)}
                    className={`w-full text-left rounded-xl p-3.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
                      isSelected
                        ? "k-selected-glass"
                        : "bg-[var(--surface-muted)] hover:bg-[var(--surface-muted)] border border-[var(--border)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {renderAccountRef(
                        v.victim_id,
                        isViewer ? idx : undefined
                      )}
                      <div className="text-right font-mono text-[11px] shrink-0 space-y-0.5">
                        <div className="text-[var(--link)]">
                          {v.share_pct.toFixed(2)}% share of held pool
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          {(
                            v.loss_recovery_pct ??
                            (v.loss > 0
                              ? Math.round((v.proposed_share / v.loss) * 10000) /
                                100
                              : 0)
                          ).toFixed(2)}
                          % share of victim&apos;s loss
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Loss:{" "}
                        <span className="font-mono text-[var(--text)]">
                          {formatINR(v.loss)}
                        </span>
                      </span>
                      <span
                        data-testid={`victim-share-${v.victim_id}`}
                        className="font-mono font-bold text-sm text-[var(--safe)]"
                      >
                        {formatINR(v.proposed_share)}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--primary)]"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="text-[var(--text-secondary)]">
                        Proposed share, for investigating officer review
                      </span>
                      {diff !== null && (
                        <span
                          data-testid={`victim-diff-${v.victim_id}`}
                          className={`font-mono ${
                            diff > 0
                              ? "text-[var(--safe)]"
                              : diff < 0
                                ? "text-[var(--high)]"
                                : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {diff > 0
                            ? `+${formatINR(diff)}`
                            : diff < 0
                              ? `-${formatINR(Math.abs(diff))}`
                              : "₹0"}{" "}
                          vs {method === "traced" ? "loss pro-rata" : "traced"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              data-testid="attribution-totals-row"
              className="pt-3 border-t border-[var(--border)] space-y-1 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text)]">
                  Total allocated across victims
                </span>
                <span className="font-mono font-bold text-[var(--safe)]">
                  {formatINR(victimsSum)}
                </span>
              </div>
              {attribution.unattributed_amount > 0 && (
                <div className="flex items-center justify-between text-[var(--high)]">
                  <span>Unattributed pool</span>
                  <span className="font-mono">
                    {formatINR(attribution.unattributed_amount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>Matches held pool total</span>
                <span className="font-mono font-semibold text-[var(--text)]">
                  {formatINR(attribution.total_held)}
                </span>
              </div>
            </div>
          </section>

          <section
            aria-label="Selected victim fund trail"
            data-testid="victim-trail-panel"
            className="k-glass-2 p-5 space-y-3.5"
          >
            <div className="pb-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                2. Trail to Holding Accounts
              </div>
              {selectedVictim && (
                <span className="text-xs font-mono text-[var(--link)]">
                  {selectedVictim.paths.length}{" "}
                  {selectedVictim.paths.length === 1 ? "path" : "paths"}
                </span>
              )}
            </div>

            {!selectedVictim ? null : selectedVictim.paths.length === 0 ? (
              <div className="k-tile p-4 text-xs text-[var(--text-secondary)]">
                No held fund trail paths recorded for this victim under the
                selected method.
              </div>
            ) : (
              <div className="space-y-3">
                {selectedVictim.paths.map((path, pIdx) => (
                  <div key={pIdx} className="k-tile p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[var(--text)]">
                      {path.map((node, nIdx) => (
                        <React.Fragment key={`${node}-${nIdx}`}>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--border)]">
                            {formatPathNode(node)}
                          </span>
                          {nIdx < path.length - 1 && (
                            <ArrowRight className="w-3.5 h-3.5 text-[var(--link)]" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-1.5 border-t border-[var(--border)]">
                      {path.slice(0, -1).map((fromNode, hIdx) => {
                        const toNode = path[hIdx + 1];
                        const edgeKey = `${fromNode}->${toNode}`;
                        const matchedSteps = stepsByEdge.get(edgeKey) ?? [];
                        const hopTotal = matchedSteps.reduce(
                          (acc, st) => acc + st.amount,
                          0
                        );
                        const primaryStep = matchedSteps[0];

                        return (
                          <div
                            key={`${edgeKey}-${hIdx}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-mono text-[var(--text)]">
                              {formatPathNode(fromNode)} →{" "}
                              {formatPathNode(toNode)}
                            </span>
                            {matchedSteps.length > 0 ? (
                              <span className="font-mono text-[var(--text)]">
                                {formatINR(hopTotal)}
                                <span className="text-[var(--text-secondary)] ml-1.5">
                                  ({primaryStep.channel} ·{" "}
                                  {formatIstTimestamp(primaryStep.timestamp)})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[var(--text-secondary)]">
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

          <section
            aria-label="Custody holding accounts and officer report"
            data-testid="victim-report-summary-panel"
            className="k-glass-2 k-inspector-col-law p-5 space-y-4"
          >
            <div className="pb-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                3. Report &amp; Holding Accounts
              </div>
              <Scale className="w-3.5 h-3.5 text-[var(--link)]" />
            </div>

            {selectedVictim && (
              <>
                <div className="k-tile p-3.5 space-y-1">
                  <div className="text-xs text-[var(--text-secondary)]">
                    Proposed share, for investigating officer review
                  </div>
                  <div className="text-xl font-bold font-mono text-[var(--safe)]">
                    {formatINR(selectedVictim.proposed_share)}
                  </div>
                  <div className="text-xs text-[var(--text)]">
                    Method:{" "}
                    <span className="font-mono text-[var(--link)]">
                      {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[var(--text-secondary)]">
                    Holding Accounts ({selectedVictim.holding_accounts.length})
                  </div>
                  {selectedVictim.holding_accounts.length === 0 ? (
                    <div className="k-tile p-3 text-xs text-[var(--text-secondary)]">
                      No held balances for this victim.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedVictim.holding_accounts.map((h, hIdx) => (
                        <div
                          key={`${h.account_id}-${hIdx}`}
                          className="k-tile p-3 flex items-center justify-between gap-3 text-xs"
                        >
                          {renderAccountRef(h.account_id)}
                          <span className="font-mono font-semibold text-[var(--text)]">
                            {formatINR(h.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="k-tile p-3 space-y-1 text-xs">
                  <div className="text-[var(--text-secondary)]">Evidence Hash (SHA-256)</div>
                  {activeEvidenceHash ? (
                    isViewer ? (
                      <code
                        data-testid="officer-summary-evidence-hash"
                        className="font-mono text-[var(--text)]"
                      >
                        {displayEvidenceHash} (Copy restricted for Viewer)
                      </code>
                    ) : (
                      <CopyHash
                        value={activeEvidenceHash}
                        testId="officer-summary-evidence-hash"
                      />
                    )
                  ) : (
                    <span className="font-mono text-[var(--text-secondary)]">
                      Generated on report print
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-[var(--safe)]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Report generation is logged to SHA-256 hash chain</span>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {reportVictim && (
        <div
          data-testid="victim-officer-report-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Investigating Officer Victim Refund Report"
          onClick={() => setReportVictim(null)}
          className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl k-glass-3 k-modal-enter p-6 space-y-5 max-h-[85vh] overflow-y-auto print:bg-white print:text-black"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--border)]">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h3 className="text-lg font-bold text-[var(--text)] pt-1">
                  Investigating Officer Refund Attribution Report
                </h3>
                <p className="text-xs text-[var(--link)]">
                  Proposed share, for investigating officer review
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportVictim(null)}
                aria-label="Close officer report"
                className="text-[var(--text-secondary)] hover:text-[var(--text)] p-1.5 rounded-lg print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Case ID</div>
                <div className="font-mono text-[var(--text)] break-all">
                  {attribution.case_id}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Attribution Method</div>
                <div className="font-mono font-semibold text-[var(--link)]">
                  {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Victim Account</div>
                <div>{renderAccountRef(reportVictim.victim_id)}</div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Generated Timestamp</div>
                <div className="font-mono text-[var(--text)]">
                  {formatIstTimestamp(
                    reportMeta?.generated_at ?? new Date().toISOString()
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Victim Loss</div>
                <div className="font-mono font-bold text-[var(--text)] text-sm">
                  {formatINR(reportVictim.loss)}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">
                  Proposed share, for investigating officer review
                </div>
                <div className="font-mono font-bold text-[var(--safe)] text-sm">
                  {formatINR(reportVictim.proposed_share)}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Refund Shares</div>
                <div className="font-mono font-bold text-[var(--link)] text-xs">
                  {reportVictim.share_pct.toFixed(2)}% share of held pool
                </div>
                <div className="font-mono text-[var(--text)] text-xs">
                  {(
                    reportVictim.loss_recovery_pct ??
                    (reportVictim.loss > 0
                      ? Math.round(
                          (reportVictim.proposed_share / reportVictim.loss) *
                            10000
                        ) / 100
                      : 0)
                  ).toFixed(2)}
                  % share of victim&apos;s loss
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[var(--text-secondary)]">
                Holding Accounts
              </div>
              <div className="k-tile p-3 space-y-1.5">
                {reportVictim.holding_accounts.length === 0 ? (
                  <span className="text-[var(--text-secondary)]">No held balances</span>
                ) : (
                  reportVictim.holding_accounts.map((h, i) => (
                    <div
                      key={`${h.account_id}-${i}`}
                      className="flex items-center justify-between gap-2"
                    >
                      {renderAccountRef(h.account_id)}
                      <span className="font-mono text-[var(--text)]">
                        {formatINR(h.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[var(--text-secondary)]">Traced Trail</div>
              <div className="k-tile p-3 space-y-1.5 font-mono text-[var(--text)]">
                {reportVictim.paths.length === 0 ? (
                  <span className="text-[var(--text-secondary)]">No direct paths</span>
                ) : (
                  reportVictim.paths.map((p, idx) => (
                    <div key={idx}>{p.map(formatPathNode).join(" -> ")}</div>
                  ))
                )}
              </div>
            </div>

            <div className="k-tile p-3 space-y-1 text-xs">
              <div className="text-[var(--text-secondary)]">Evidence Hash (SHA-256)</div>
              {activeEvidenceHash ? (
                isViewer ? (
                  <code
                    data-testid="officer-report-evidence-hash"
                    className="font-mono text-[var(--text)]"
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
                <span className="font-mono text-[var(--text-secondary)]">
                  Pending audit record
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--border)]">
              <div className="space-y-2">
                <div className="inline-flex rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setConsolidatedReport(false)}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      !consolidatedReport
                        ? "bg-[var(--selected)] text-[var(--link)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    This Victim PDF
                  </button>
                  <button
                    type="button"
                    data-testid="victim-report-consolidated-toggle"
                    onClick={() => setConsolidatedReport(true)}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      consolidatedReport
                        ? "bg-[var(--selected)] text-[var(--link)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Consolidated Case PDF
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
                      ? "Download Consolidated A4 PDF"
                      : "Download Victim A4 PDF"
                  }
                  primaryTestId="print-officer-report-btn"
                  onAuditUpdated={onAuditUpdated}
                />
              </div>
              <button
                type="button"
                onClick={() => setReportVictim(null)}
                className="k-btn-secondary px-4"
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
