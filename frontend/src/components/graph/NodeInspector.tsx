import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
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

  const entityInfo = detail ? getEntityDisplay(detail.account_id, role) : null;

  const riskBadgeClass =
    detail?.risk_level === "HIGH"
      ? "bg-[var(--critical-tint)] text-[var(--critical-text)]"
      : detail?.risk_level === "MEDIUM"
        ? "bg-[var(--high-tint)] text-[var(--high-text)]"
        : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]";

  const ready = !loading && detail && entityInfo;

  return (
    <aside
      role="dialog"
      aria-label="Node forensic inspector"
      data-testid="node-inspector-panel"
      className="k-float-glass absolute bottom-2 right-2 top-2 z-20 flex w-[320px] max-w-[calc(100%-16px)] flex-col overflow-hidden"
    >
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-[var(--hairline)] px-3 py-2.5">
        {!ready ? (
          <div className="space-y-1.5" aria-label="Loading account">
            <div className="h-4 w-40 rounded bg-[var(--surface-subtle)] k-shimmer" />
            <div className="h-3 w-52 rounded bg-[var(--surface-subtle)] k-shimmer" />
          </div>
        ) : (
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                {entityInfo.displayName}
              </h2>
              <code className="font-mono text-[12px] text-[var(--ink-muted)]">
                {entityInfo.idTag}
              </code>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className={`rounded-[var(--r-input)] px-1.5 py-0.5 font-semibold ${riskBadgeClass}`}>
                {detail.risk_level} RISK
              </span>
              <span className="capitalize text-[var(--ink-muted)]">{detail.role}</span>
              {isTopCollector && (
                <span className="rounded-[var(--r-input)] bg-[var(--violet-tint)] px-1.5 py-0.5 font-medium text-[var(--ink)]">
                  Suspected Collector
                </span>
              )}
            </div>
            {entityInfo.secondaryLine && (
              <div className="text-[12px] text-[var(--ink-muted)]">
                {entityInfo.secondaryLine}
              </div>
            )}
          </div>
        )}

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {ready ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
          <EntitySnapshot detail={detail} entityInfo={entityInfo} />
          <FlagReasoning rules={detail.rules} shapReasons={detail.shap_reasons} />
          <LegalCitations citations={detail.legal_citations} />
        </div>
      ) : (
        <div className="space-y-3 p-3">
          <div className="h-32 rounded-[var(--r-panel)] bg-[var(--surface-subtle)] k-shimmer" />
          <div className="h-28 rounded-[var(--r-panel)] bg-[var(--surface-subtle)] k-shimmer" />
        </div>
      )}
    </aside>
  );
};