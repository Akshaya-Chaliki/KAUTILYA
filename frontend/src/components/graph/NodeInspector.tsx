import { ScoreBreakdown } from "../common/ScoreBreakdown";
import React, { useEffect, useRef } from "react";
import { Cpu, Star, X } from "lucide-react";
import type { AccountDetailResponse, Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { EntitySnapshot } from "./EntitySnapshot";
import { FlagReasoning } from "./FlagReasoning";
import { LegalCitations } from "./LegalCitations";

interface NodeInspectorProps {
  detail: AccountDetailResponse | null;
  loading: boolean;
  role: Role;
  isTopCollector: boolean;
  onClose: () => void;
}

type DetailWithScoringMeta = AccountDetailResponse & {
  risk_score?: number;
  score?: number;
  model_name?: string;
  scoring_model?: string;
  model_version?: string;
  explanation_method?: string;
  explanation_source?: string;
  threshold?: number;
  fallback_used?: boolean;
  is_fallback?: boolean;
};

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  detail,
  loading,
  role,
  isTopCollector,
  onClose,
}) => {
  const isOpen = loading || Boolean(detail);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        closeRef.current();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (prevFocus?.isConnected) prevFocus.focus();
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const extendedDetail = detail as DetailWithScoringMeta | null;
  const entityInfo = detail ? getEntityDisplay(detail.account_id, role) : null;
  const ready = !loading && Boolean(detail) && Boolean(entityInfo);

  const riskAccentBar =
    detail?.risk_level === "HIGH"
      ? "bg-[var(--critical-text)]"
      : detail?.risk_level === "MEDIUM"
        ? "bg-[var(--high-text)]"
        : "bg-[var(--violet)]";

  const riskBadgeClass =
    detail?.risk_level === "HIGH"
      ? "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]"
      : detail?.risk_level === "MEDIUM"
        ? "border-[var(--high-rule)] bg-[var(--high-tint)] text-[var(--high-text)]"
        : "border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]";

  const numericScore =
    typeof extendedDetail?.risk_score === "number"
      ? extendedDetail.risk_score
      : typeof extendedDetail?.score === "number"
        ? extendedDetail.score
        : null;

  const modelName =
    extendedDetail?.model_name || extendedDetail?.scoring_model || null;
  const modelVersion = extendedDetail?.model_version || null;
  const explanationMethod =
    extendedDetail?.explanation_method ||
    extendedDetail?.explanation_source ||
    null;
  const fallbackUsed = Boolean(
    extendedDetail?.fallback_used || extendedDetail?.is_fallback
  );
  const threshold =
    typeof extendedDetail?.threshold === "number"
      ? extendedDetail.threshold
      : null;

  return (
    <aside
      role="dialog"
      aria-label="Node forensic inspector"
      data-testid="node-inspector-panel"
      className="k-float-glass absolute bottom-2.5 right-2.5 top-2.5 z-20 flex w-[348px] max-w-[calc(100%-20px)] flex-col overflow-hidden"
    >
      {/* Risk Severity Top Accent Line */}
      <div aria-hidden="true" className={`h-[3px] w-full shrink-0 ${riskAccentBar}`} />

      {/* Inspector Header */}
      <div className="flex shrink-0 items-start justify-between gap-2.5 border-b border-[var(--hairline)] bg-[var(--surface)]/95 px-3.5 py-3">
        {!ready || !detail || !entityInfo ? (
          <div className="space-y-2 flex-1" aria-label="Loading account">
            <div className="h-4 w-40 rounded bg-[var(--surface-subtle)] k-shimmer" />
            <div className="h-3 w-52 rounded bg-[var(--surface-subtle)] k-shimmer" />
          </div>
        ) : (
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="truncate text-[15px] font-semibold text-[var(--ink)]">
                  {entityInfo.displayName}
                </h2>
                <code className="shrink-0 rounded-[4px] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                  {entityInfo.idTag}
                </code>
              </div>
              {numericScore !== null && (
                <span
                  title="Model risk score"
                  className={`shrink-0 rounded-[5px] border px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums ${riskBadgeClass}`}
                >
                  {numericScore.toFixed(1)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`rounded-[4px] border px-1.5 py-0.5 font-semibold tracking-wide ${riskBadgeClass}`}
              >
                {detail.risk_level} RISK
              </span>
              <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 capitalize text-[var(--ink-muted)]">
                {detail.role}
              </span>
              {isTopCollector && (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-1.5 py-0.5 font-medium text-[var(--violet)]">
                  <Star className="h-3 w-3" fill="currentColor" aria-hidden="true" />
                  <span>Suspected Collector</span>
                </span>
              )}
            </div>

            {entityInfo.secondaryLine && (
              <div className="truncate text-[12px] text-[var(--ink-muted)]">
                {entityInfo.secondaryLine}
              </div>
            )}

            {(modelName || explanationMethod) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-mono text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--ink)]">
                  <Cpu className="h-3 w-3 text-[var(--violet)]" aria-hidden="true" />
                  <span>
                    {modelName ?? "Active scorer"}
                    {modelVersion ? ` v${modelVersion}` : ""}
                  </span>
                </span>
                {threshold !== null && (
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5">
                    thr {threshold}
                  </span>
                )}
                {fallbackUsed && (
                  <span className="rounded-[4px] border border-[var(--high-rule)] bg-[var(--high-tint)] px-1.5 py-0.5 text-[var(--high-text)]">
                    fallback
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Inspector Content */}
      {ready && detail && entityInfo ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[var(--surface)]/90 px-3.5 py-3.5">
          <EntitySnapshot detail={detail} entityInfo={entityInfo} />
          <ScoreBreakdown data={detail} />
          <FlagReasoning
            rules={detail.rules}
            shapReasons={detail.shap_reasons}
            modelName={modelName ?? undefined}
            explanationMethod={detail.score_breakdown ? "XGBoost SHAP" : explanationMethod ?? undefined}
            fallbackUsed={fallbackUsed}
          />
          <LegalCitations citations={detail.legal_citations} />
        </div>
      ) : (
        <div className="space-y-3 p-3.5 bg-[var(--surface)]/90 flex-1">
          <div className="h-32 rounded-[var(--r-panel)] bg-[var(--surface-subtle)] k-shimmer" />
          <div className="h-28 rounded-[var(--r-panel)] bg-[var(--surface-subtle)] k-shimmer" />
          <div className="h-24 rounded-[var(--r-panel)] bg-[var(--surface-subtle)] k-shimmer" />
        </div>
      )}
    </aside>
  );
};