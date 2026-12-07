import React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "../../lib/cn";

export interface UiToastProps {
  tone?: "info" | "success" | "critical";
  title: string;
  description?: string;
  onDismiss?: () => void;
  className?: string;
}

const TONE_MAP = {
  info: {
    border: "border-[var(--info-border)]",
    bg: "bg-[var(--overlay)]",
    icon: Info,
    iconColor: "text-[var(--accent)]",
  },
  success: {
    border: "border-[var(--success-border)]",
    bg: "bg-[var(--overlay)]",
    icon: CheckCircle2,
    iconColor: "text-[var(--success)]",
  },
  critical: {
    border: "border-[var(--critical-border)]",
    bg: "bg-[var(--overlay)]",
    icon: AlertCircle,
    iconColor: "text-[var(--critical)]",
  },
};

export const UiToast: React.FC<UiToastProps> = ({
  tone = "info",
  title,
  description,
  onDismiss,
  className,
}) => {
  const cfg = TONE_MAP[tone];
  const Icon = cfg.icon;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-lg border px-4 py-3 shadow-[var(--shadow-overlay)]",
        cfg.border,
        cfg.bg,
        className
      )}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", cfg.iconColor)} strokeWidth={1.5} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-[var(--text-primary)]">{title}</p>
        {description && (
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-sm p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
};
