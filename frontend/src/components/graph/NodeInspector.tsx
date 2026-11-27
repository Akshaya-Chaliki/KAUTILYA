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
      ? "bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/40"
      : detail?.risk_level === "MEDIUM"
        ? "bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40"
        : "bg-[#10B981]/15 text-[#6EE7B7] border-[#10B981]/40";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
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
        <div className="sticky top-0 z-10 bg-[rgba(18,24,38,0.92)] border-b border-white/[0.08] px-6 py-4 flex items-start justify-between gap-4 shrink-0">
          {loading || !detail || !entityInfo ? (
            <div className="space-y-1.5">
              <div className="h-5 w-48 rounded bg-[#1A2233] animate-pulse" />
              <div className="h-4 w-64 rounded bg-[#1A2233] animate-pulse" />
            </div>
          ) : (
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[#F1F5F9]">
                  {entityInfo.displayName}
                </h2>
                <code className="text-xs font-mono px-2 py-0.5 rounded bg-[#1A2233] text-[#CBD5E1]">
                  {entityInfo.idTag}
                </code>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#1A2233] text-[#CBD5E1] capitalize">
                  {detail.role}
                </span>
                {isTopCollector && (
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 text-[#22D3EE]">
                    Suspected Collector
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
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
            className="p-2 rounded-xl bg-[#1A2233] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors focus:outline-none focus:ring-2 focus:ring-[#22D3EE] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Column Wide Body: Evidence -> Reasoning -> Law */}
        {loading || !detail || !entityInfo ? (
          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
            {[0, 1, 2].map((col) => (
              <div key={col} className="space-y-3">
                <div className="h-4 w-32 rounded bg-[#1A2233] k-shimmer" />
                <div className="h-32 rounded-xl bg-[#1A2233] k-shimmer" />
                <div className="h-28 rounded-xl bg-[#1A2233] k-shimmer" />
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
