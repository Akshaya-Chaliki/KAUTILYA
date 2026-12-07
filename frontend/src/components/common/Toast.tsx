import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastMessage {
  id: number;
  title: string;
  detail?: string;
  tone?: ToastTone;
}

type ToastListener = (toast: Omit<ToastMessage, "id">) => void;

const listeners = new Set<ToastListener>();
let nextToastId = 1;

/**
 * Emit a non-blocking status toast from anywhere in the dashboard UI
 * (e.g., hash copied, PDF signed, hold extended, case opened).
 */
export function emitToast(toast: Omit<ToastMessage, "id">): void {
  listeners.forEach((fn) => fn(toast));
}

export const ToastViewport: React.FC = () => {
  const [items, setItems] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const onToast: ToastListener = (toast) => {
      const id = nextToastId++;
      setItems((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Workspace notifications"
      className="fixed bottom-5 right-5 z-[70] flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {items.map((item) => {
        const tone = item.tone ?? "success";
        const toneStyle =
          tone === "error"
            ? "border-[var(--critical-border)] text-[var(--critical-text)]"
            : tone === "warning"
              ? "border-[var(--high-border)] text-[var(--high-text)]"
              : tone === "info"
                ? "border-[var(--info-border)] text-[var(--info-text)]"
                : "border-[var(--success-border)] text-[var(--safe-text)]";
        const Icon =
          tone === "error" || tone === "warning"
            ? AlertCircle
            : tone === "info"
              ? Info
              : CheckCircle2;

        return (
          <div
            key={item.id}
            role="status"
            data-testid="workspace-toast"
            className={`pointer-events-auto k-glass-3 k-modal-enter px-4 py-3 flex items-start justify-between gap-3 border ${toneStyle}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-semibold text-[var(--text)] truncate">
                  {item.title}
                </div>
                {item.detail && (
                  <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    {item.detail}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
              className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
