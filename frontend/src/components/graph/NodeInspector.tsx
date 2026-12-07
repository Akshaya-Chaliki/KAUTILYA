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

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  detail,
  loading,
  role,
  isTopCollector,
  onClose,
}) => {
  const isOpen = loading || Boolean(detail);
  const panelRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const entityInfo = detail ? getEntityDisplay(detail.account_id, role) : null;

  const riskBadgeClass =
    detail?.risk_level === "HIGH"
      ? "bg-[var(--critical-soft)] text-[var(--critical)] border-[var(--critical-border)]"
      : detail?.risk_level === "MEDIUM"
        ? "bg-[var(--high-soft)] text-[var(--high)] border-[var(--high-border)]"
        : "bg-[var(--safe-soft)] text-[var(--safe)] border-[var(--success-border)]";

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Node forensic inspector"
        data-testid="node-inspector-panel"
        onClick={(e) => e.stopPropagation()}
        className="w-[90vw] max-w-[1400px] max-h-[85vh] k-glass-3 k-modal-enter flex flex-col overflow-hidden"
      >
        {/* Full-Width Sticky Header */}
        <div className="sticky top-0 z-10 bg-[var(--surface-muted)] border-b border-[var(--border)] px-6 py-4 flex items-start justify-between gap-4 shrink-0">
          {loading || !detail || !entityInfo ? (
            <div className="space-y-1.5">
              <div className="h-5 w-48 rounded bg-[var(--surface-muted)] animate-pulse" />
              <div className="h-4 w-64 rounded bg-[var(--surface-muted)] animate-pulse" />
            </div>
          ) : (
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  {entityInfo.displayName}
                </h2>
                <code className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--text)]">
                  {entityInfo.idTag}
                </code>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text)] capitalize">
                  {detail.role}
                </span>
                {isTopCollector && (
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--selected)] text-[var(--link)]">
                    Suspected Collector
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                {entityInfo.secondaryLine && (
                  <span>{entityInfo.secondaryLine}</span>
                )}
                {entityInfo.secondaryLine && <span>·</span>}
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${riskBadgeClass}`}
                >
                  {detail.risk_level} RISK
                </span>
              </div>
            </div>
          )}

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close node inspector"
            className="p-2 rounded-xl bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--focus)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Column Wide Body: Evidence -> Reasoning -> Law */}
        {loading || !detail || !entityInfo ? (
          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
            {[0, 1, 2].map((col) => (
              <div key={col} className="space-y-3">
                <div className="h-4 w-32 rounded bg-[var(--surface-muted)] k-shimmer" />
                <div className="h-32 rounded-xl bg-[var(--surface-muted)] k-shimmer" />
                <div className="h-28 rounded-xl bg-[var(--surface-muted)] k-shimmer" />
              </div>
            ))}
          </div>
        ) : (
          <div className="k-inspector-grid flex-1 min-h-0 overflow-y-auto xl:overflow-hidden px-6 py-5">
            <EntitySnapshot detail={detail} entityInfo={entityInfo} />
            <FlagReasoning
              rules={detail.rules}
              shapReasons={detail.shap_reasons}
            />
            <LegalCitations citations={detail.legal_citations} />
          </div>
        )}
      </aside>
    </div>
  );
};
