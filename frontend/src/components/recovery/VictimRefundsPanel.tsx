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
          className="k-card border-[#EF4444]/45 bg-[#EF4444]/10 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 text-sm text-[#FCA5A5]">
            <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="k-btn-secondary px-4 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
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
            <span className="text-xs font-medium text-[#CBD5E1]">
              Victim #{fallbackIndex + 1}
            </span>
          )}
          <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#162033] text-[#CBD5E1]">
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
              className="inline-flex rounded-xl bg-[#080C14]/85 border border-white/[0.1] p-1 gap-1"
            >
              <button
                type="button"
                data-testid="method-btn-traced"
                aria-pressed={method === "traced"}
                onClick={() => onMethodChange("traced")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  method === "traced"
                    ? "bg-[#22D3EE]/18 text-[#22D3EE] border border-[#22D3EE]/50"
                    : "text-[#B6C4D8] hover:text-[#F1F5F9]"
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
                    ? "bg-[#22D3EE]/18 text-[#22D3EE] border border-[#22D3EE]/50"
                    : "text-[#B6C4D8] hover:text-[#F1F5F9]"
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
          className="rounded-2xl bg-[#EF4444]/12 border border-[#EF4444]/45 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#FCA5A5]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#EF4444]" />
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
          <div className="text-xs font-medium text-[#B6C4D8]">Total Lost</div>
          <div
            data-testid="attribution-total-loss"
            className="text-2xl font-bold font-mono text-[#F1F5F9]"
          >
            {formatINR(attribution.total_victim_loss)}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">
            Total Held (Proposed share)
          </div>
          <div
            data-testid="attribution-total-held"
            className="text-2xl font-bold font-mono text-[#10B981]"
          >
            {formatINR(attribution.total_held)}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">Held Share</div>
          <div
            data-testid="attribution-held-share"
            className="text-2xl font-bold font-mono text-[#22D3EE]"
          >
            {heldSharePct}%
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">
            Victims · Unattributed
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="attribution-victim-count"
              className="text-2xl font-bold font-mono text-[#F1F5F9]"
            >
              {attribution.victims.length}
            </span>
            <span
              data-testid="attribution-unattributed"
              className={`text-xs font-mono ${
                attribution.unattributed_amount > 0
                  ? "text-[#F59E0B]"
                  : "text-[#8A9BB3]"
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
          className="rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/45 px-5 py-3.5 space-y-1 text-sm text-[#FDE68A]"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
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
          className="k-tile p-4 flex items-center gap-3 text-xs text-[#FCD34D] border border-[#F59E0B]/35"
        >
          <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span>
            No held intermediary funds remain in this case (₹0 recoverable). All
            proposed shares are ₹0.
          </span>
        </div>
      )}

      {victims.length === 0 ? (
        <div
          data-testid="attribution-empty-victims"
          className="k-card p-8 text-center text-sm text-[#8A9BB3]"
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
            <div className="pb-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#CBD5E1]">
                1. Victims ({victims.length})
              </div>
              <span className="text-[11px] text-[#8A9BB3]">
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
                    className={`w-full text-left rounded-xl p-3.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                      isSelected
                        ? "k-selected-glass"
                        : "bg-[#111827]/75 hover:bg-[#162033] border border-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {renderAccountRef(
                        v.victim_id,
                        isViewer ? idx : undefined
                      )}
                      <div className="text-right font-mono text-[11px] shrink-0 space-y-0.5">
                        <div className="text-[#22D3EE]">
                          {v.share_pct.toFixed(2)}% share of held pool
                        </div>
                        <div className="text-[#8A9BB3]">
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
                      <span className="text-[#8A9BB3]">
                        Loss:{" "}
                        <span className="font-mono text-[#F1F5F9]">
                          {formatINR(v.loss)}
                        </span>
                      </span>
                      <span
                        data-testid={`victim-share-${v.victim_id}`}
                        className="font-mono font-bold text-sm text-[#10B981]"
                      >
                        {formatINR(v.proposed_share)}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full rounded-full bg-[#080C14]/85 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#22D3EE]"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="text-[#8A9BB3]">
                        Proposed share, for investigating officer review
                      </span>
                      {diff !== null && (
                        <span
                          data-testid={`victim-diff-${v.victim_id}`}
                          className={`font-mono ${
                            diff > 0
                              ? "text-[#6EE7B7]"
                              : diff < 0
                                ? "text-[#FCD34D]"
                                : "text-[#8A9BB3]"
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
              className="pt-3 border-t border-white/[0.08] space-y-1 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F1F5F9]">
                  Total allocated across victims
                </span>
                <span className="font-mono font-bold text-[#10B981]">
                  {formatINR(victimsSum)}
                </span>
              </div>
              {attribution.unattributed_amount > 0 && (
                <div className="flex items-center justify-between text-[#F59E0B]">
                  <span>Unattributed pool</span>
                  <span className="font-mono">
                    {formatINR(attribution.unattributed_amount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-[#8A9BB3]">
                <span>Matches held pool total</span>
                <span className="font-mono font-semibold text-[#F1F5F9]">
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
            <div className="pb-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#CBD5E1]">
                2. Trail to Holding Accounts
              </div>
              {selectedVictim && (
                <span className="text-xs font-mono text-[#22D3EE]">
                  {selectedVictim.paths.length}{" "}
                  {selectedVictim.paths.length === 1 ? "path" : "paths"}
                </span>
              )}
            </div>

            {!selectedVictim ? null : selectedVictim.paths.length === 0 ? (
              <div className="k-tile p-4 text-xs text-[#8A9BB3]">
                No held fund trail paths recorded for this victim under the
                selected method.
              </div>
            ) : (
              <div className="space-y-3">
                {selectedVictim.paths.map((path, pIdx) => (
                  <div key={pIdx} className="k-tile p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#F1F5F9]">
                      {path.map((node, nIdx) => (
                        <React.Fragment key={`${node}-${nIdx}`}>
                          <span className="px-1.5 py-0.5 rounded bg-[#080C14]/85 border border-white/[0.06]">
                            {formatPathNode(node)}
                          </span>
                          {nIdx < path.length - 1 && (
                            <ArrowRight className="w-3.5 h-3.5 text-[#22D3EE]" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-1.5 border-t border-white/[0.07]">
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
                            <span className="font-mono text-[#CBD5E1]">
                              {formatPathNode(fromNode)} →{" "}
                              {formatPathNode(toNode)}
                            </span>
                            {matchedSteps.length > 0 ? (
                              <span className="font-mono text-[#F1F5F9]">
                                {formatINR(hopTotal)}
                                <span className="text-[#8A9BB3] ml-1.5">
                                  ({primaryStep.channel} ·{" "}
                                  {formatIstTimestamp(primaryStep.timestamp)})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#8A9BB3]">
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
            <div className="pb-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#CBD5E1]">
                3. Report &amp; Holding Accounts
              </div>
              <Scale className="w-3.5 h-3.5 text-[#22D3EE]" />
            </div>

            {selectedVictim && (
              <>
                <div className="k-tile p-3.5 space-y-1">
                  <div className="text-xs text-[#8A9BB3]">
                    Proposed share, for investigating officer review
                  </div>
                  <div className="text-xl font-bold font-mono text-[#10B981]">
                    {formatINR(selectedVictim.proposed_share)}
                  </div>
                  <div className="text-xs text-[#CBD5E1]">
                    Method:{" "}
                    <span className="font-mono text-[#22D3EE]">
                      {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#8A9BB3]">
                    Holding Accounts ({selectedVictim.holding_accounts.length})
                  </div>
                  {selectedVictim.holding_accounts.length === 0 ? (
                    <div className="k-tile p-3 text-xs text-[#8A9BB3]">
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
                          <span className="font-mono font-semibold text-[#F1F5F9]">
                            {formatINR(h.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="k-tile p-3 space-y-1 text-xs">
                  <div className="text-[#8A9BB3]">Evidence Hash (SHA-256)</div>
                  {activeEvidenceHash ? (
                    isViewer ? (
                      <code
                        data-testid="officer-summary-evidence-hash"
                        className="font-mono text-[#CBD5E1]"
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
                    <span className="font-mono text-[#8A9BB3]">
                      Generated on report print
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-[#6EE7B7]">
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
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl k-glass-3 k-modal-enter p-6 space-y-5 max-h-[85vh] overflow-y-auto print:bg-white print:text-black"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-white/[0.08]">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h3 className="text-lg font-bold text-[#F1F5F9] pt-1">
                  Investigating Officer Refund Attribution Report
                </h3>
                <p className="text-xs text-[#22D3EE]">
                  Proposed share, for investigating officer review
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportVictim(null)}
                aria-label="Close officer report"
                className="text-[#8A9BB3] hover:text-[#F1F5F9] p-1.5 rounded-lg print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Case ID</div>
                <div className="font-mono text-[#F1F5F9] break-all">
                  {attribution.case_id}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Attribution Method</div>
                <div className="font-mono font-semibold text-[#22D3EE]">
                  {method === "traced" ? "Traced pro-rata" : "Loss pro-rata"}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Victim Account</div>
                <div>{renderAccountRef(reportVictim.victim_id)}</div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Generated Timestamp</div>
                <div className="font-mono text-[#F1F5F9]">
                  {formatIstTimestamp(
                    reportMeta?.generated_at ?? new Date().toISOString()
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Victim Loss</div>
                <div className="font-mono font-bold text-[#F1F5F9] text-sm">
                  {formatINR(reportVictim.loss)}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">
                  Proposed share, for investigating officer review
                </div>
                <div className="font-mono font-bold text-[#10B981] text-sm">
                  {formatINR(reportVictim.proposed_share)}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#8A9BB3]">Refund Shares</div>
                <div className="font-mono font-bold text-[#22D3EE] text-xs">
                  {reportVictim.share_pct.toFixed(2)}% share of held pool
                </div>
                <div className="font-mono text-[#CBD5E1] text-xs">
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
              <div className="font-semibold text-[#8A9BB3]">
                Holding Accounts
              </div>
              <div className="k-tile p-3 space-y-1.5">
                {reportVictim.holding_accounts.length === 0 ? (
                  <span className="text-[#8A9BB3]">No held balances</span>
                ) : (
                  reportVictim.holding_accounts.map((h, i) => (
                    <div
                      key={`${h.account_id}-${i}`}
                      className="flex items-center justify-between gap-2"
                    >
                      {renderAccountRef(h.account_id)}
                      <span className="font-mono text-[#F1F5F9]">
                        {formatINR(h.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[#8A9BB3]">Traced Trail</div>
              <div className="k-tile p-3 space-y-1.5 font-mono text-[#CBD5E1]">
                {reportVictim.paths.length === 0 ? (
                  <span className="text-[#8A9BB3]">No direct paths</span>
                ) : (
                  reportVictim.paths.map((p, idx) => (
                    <div key={idx}>{p.map(formatPathNode).join(" -> ")}</div>
                  ))
                )}
              </div>
            </div>

            <div className="k-tile p-3 space-y-1 text-xs">
              <div className="text-[#8A9BB3]">Evidence Hash (SHA-256)</div>
              {activeEvidenceHash ? (
                isViewer ? (
                  <code
                    data-testid="officer-report-evidence-hash"
                    className="font-mono text-[#CBD5E1]"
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
                <span className="font-mono text-[#8A9BB3]">
                  Pending audit record
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/[0.08]">
              <div className="space-y-2">
                <div className="inline-flex rounded-lg bg-[#080C14]/85 border border-white/[0.08] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setConsolidatedReport(false)}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      !consolidatedReport
                        ? "bg-[#22D3EE]/20 text-[#22D3EE]"
                        : "text-[#B6C4D8]"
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
                        ? "bg-[#22D3EE]/20 text-[#22D3EE]"
                        : "text-[#B6C4D8]"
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
