import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  Lock,
  ShieldAlert,
} from "lucide-react";
import type { Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { maskAccountId } from "../../utils/rbac";

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/**
 * §9 Canonical account label everywhere: "Rohit K. Yadav (A1)"
 */
export function formatCanonicalAccountLabel(
  accountId: string,
  role?: Role
): {
  fullLabel: string;
  namePart: string;
  idPart: string;
  bankLine: string | null;
} {
  const disp = getEntityDisplay(accountId, role);
  const maskedId = maskAccountId(accountId, role);
  if (disp.displayName && disp.displayName !== disp.idTag) {
    return {
      fullLabel: `${disp.displayName} (${disp.idTag})`,
      namePart: disp.displayName,
      idPart: disp.idTag,
      bankLine: disp.secondaryLine ?? null,
    };
  }
  return {
    fullLabel: maskedId,
    namePart: maskedId,
    idPart: maskedId,
    bankLine: disp.secondaryLine ?? null,
  };
}

/* ── 1. Money (§5) ── */
export interface MoneyProps {
  amount: number;
  signed?: boolean;
  showDeltaIcon?: boolean;
  className?: string;
  "data-testid"?: string;
}

export const Money: React.FC<MoneyProps> = ({
  amount,
  signed = false,
  showDeltaIcon = false,
  className = "",
  "data-testid": testId,
}) => {
  const rounded = Math.round(amount);
  const absFormatted = `₹${INR_FORMATTER.format(Math.abs(rounded))}`;
  const prefix = rounded < 0 ? "−" : signed && rounded > 0 ? "+" : "";
  const toneClass = signed
    ? rounded > 0
      ? "text-[var(--verified-text)]"
      : rounded < 0
        ? "text-[var(--high-text)]"
        : "text-[var(--ink-muted)]"
    : "";

  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-0.5 whitespace-nowrap font-sans tabular-nums [font-variant-numeric:lining-nums_tabular-nums] ${toneClass} ${className}`}
    >
      {showDeltaIcon && rounded > 0 && (
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {showDeltaIcon && rounded < 0 && (
        <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>
        {prefix}
        {absFormatted}
      </span>
    </span>
  );
};

/* ── 2. RiskPill (§5) — number + word + icon, never colour alone ── */
export interface RiskPillProps {
  score: number;
  className?: string;
  "data-testid"?: string;
}

export const RiskPill: React.FC<RiskPillProps> = ({
  score,
  className = "",
  "data-testid": testId,
}) => {
  const formatted = score.toFixed(1);
  let word = "Low";
  let styleClass =
    "bg-[var(--verified-tint)] text-[var(--verified-text)] border-[var(--verified-rule)]";
  let Icon = CheckCircle2;

  if (score >= 85) {
    word = "Critical";
    styleClass =
      "bg-[var(--critical-tint)] text-[var(--critical-text)] border-[var(--critical-rule)]";
    Icon = ShieldAlert;
  } else if (score >= 50) {
    word = "High";
    styleClass =
      "bg-[var(--high-tint)] text-[var(--high-text)] border-[var(--high-rule)]";
    Icon = AlertTriangle;
  } else if (score >= 25) {
    word = "Medium";
    styleClass =
      "bg-[var(--gate-tint)] text-[var(--gate-text)] border-[var(--gate-rule)]";
    Icon = AlertCircle;
  }

  return (
    <span
      data-testid={testId}
      className={`inline-flex h-6 items-center gap-1.5 rounded-[var(--r-input)] border px-2 text-[12px] font-medium tabular-nums ${styleClass} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="font-semibold">{formatted}</span>
      <span>{word}</span>
    </span>
  );
};

/* ── 3. AccountChip (§5 & §9) ── */
export interface AccountChipProps {
  accountId: string;
  role?: Role;
  entityRole?: string;
  showBank?: boolean;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
  "data-testid"?: string;
}

export const AccountChip: React.FC<AccountChipProps> = ({
  accountId,
  role = "investigator",
  entityRole,
  showBank = false,
  onClick,
  selected = false,
  className = "",
  "data-testid": testId,
}) => {
  const info = formatCanonicalAccountLabel(accountId, role);
  const hasDistinctName = info.namePart !== info.idPart;

  const content = (
    <>
      {hasDistinctName && (
        <span className="truncate font-sans font-normal text-[var(--ink)]">
          {info.namePart}
        </span>
      )}
      <code className="font-mono text-[12px] text-[var(--ink-muted)]">
        {hasDistinctName ? `(${info.idPart})` : info.idPart}
      </code>
      {entityRole && (
        <span className="rounded-[var(--r-input)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--ink-muted)]">
          {entityRole}
        </span>
      )}
      {showBank && info.bankLine && (
        <span className="truncate text-[11px] text-[var(--ink-muted)]">
          {info.bankLine}
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={`inline-flex h-7 max-w-full items-center gap-1.5 rounded-[var(--r-input)] border px-2 text-[13px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] ${selected
          ? "border-[var(--violet)] bg-[var(--violet-tint)]"
          : "border-[var(--hairline)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
          } ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      data-testid={testId}
      className={`inline-flex max-w-full items-center gap-1.5 text-[13px] ${className}`}
    >
      {content}
    </span>
  );
};

/* ── 4. HashChip (§5) — middle truncate, copy, optional verified tick ── */
export interface HashChipProps {
  hash: string;
  prefixChars?: number;
  suffixChars?: number;
  verified?: boolean;
  label?: string;
  className?: string;
  "data-testid"?: string;
}

export const HashChip: React.FC<HashChipProps> = ({
  hash,
  prefixChars = 6,
  suffixChars = 4,
  verified = false,
  label,
  className = "",
  "data-testid": testId,
}) => {
  const [copied, setCopied] = useState(false);

  const truncated =
    hash.length > prefixChars + suffixChars + 3
      ? `${hash.slice(0, prefixChars)}…${hash.slice(-suffixChars)}`
      : hash;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard?.writeText(hash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <span
      data-testid={testId}
      className={`inline-flex h-6 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-2 font-mono text-[11px] text-[var(--ink)] ${className}`}
    >
      {verified && (
        <CheckCircle2
          className="h-3 w-3 shrink-0 text-[var(--verified-text)]"
          role="img"
          aria-label="Verified hash"
        />
      )}
      {label && (
        <span className="font-sans text-[11px] text-[var(--ink-muted)]">
          {label}
        </span>
      )}
      <span title={hash}>{truncated}</span>
      <button
        type="button"
        onClick={(e) => void handleCopy(e)}
        aria-label={copied ? "Hash copied" : `Copy ${label ?? "hash"}`}
        className="-mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:text-[var(--ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
      >
        {copied ? (
          <Check className="h-3 w-3 text-[var(--verified-text)]" />
        ) : (
          <Copy className="h-3 w-3" />
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </span>
  );
};

/* ── 5. StatusStep (§5) — Maker / Checker / PKCS#7 / Dispatch with who & when ── */
export type StepState = "done" | "active" | "gate" | "pending" | "blocked";

export interface StatusStepItem {
  id: string;
  title: string;
  state: StepState;
  actor?: string | null;
  timestamp?: string | null;
  detail?: string | null;
}

export const StatusStepList: React.FC<{
  steps: StatusStepItem[];
  orientation?: "vertical" | "horizontal";
}> = ({ steps, orientation = "vertical" }) => {
  return (
    <ol
      className={
        orientation === "horizontal"
          ? "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
          : "space-y-2.5"
      }
    >
      {steps.map((step, idx) => {
        let dotClass =
          "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-muted)]";
        let Icon = Clock;
        if (step.state === "done") {
          dotClass =
            "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]";
          Icon = Check;
        } else if (step.state === "active") {
          dotClass =
            "border-[var(--violet)] bg-[var(--violet-tint)] text-[var(--violet)]";
          Icon = Clock;
        } else if (step.state === "gate") {
          dotClass =
            "border-[var(--violet)] bg-[var(--gate-tint)] text-[var(--gate-text)]";
          Icon = Lock;
        } else if (step.state === "blocked") {
          dotClass =
            "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]";
          Icon = AlertTriangle;
        }

        return (
          <li key={step.id} className="flex items-start gap-2.5 text-[13px]">
            <span
              className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${dotClass}`}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-[var(--ink)]">
                  {idx + 1}. {step.title}
                </span>
                {step.timestamp && (
                  <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                    {step.timestamp}
                  </span>
                )}
              </div>
              {step.actor && (
                <div className="text-[12px] text-[var(--ink-muted)]">
                  Actor: <span className="text-[var(--ink)]">{step.actor}</span>
                </div>
              )}
              {step.detail && (
                <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                  {step.detail}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

/* ── 6. Callout (§5) — left rule + icon, quiet inline discipline ── */
export interface CalloutProps {
  variant?: "info" | "gate" | "warning" | "critical" | "verified";
  title?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

export const Callout: React.FC<CalloutProps> = ({
  variant = "info",
  title,
  children,
  actions,
  className = "",
  "data-testid": testId,
}) => {
  const map = {
    info: {
      cls: "border-l-[var(--info-text)] bg-[var(--info-tint)] text-[var(--ink)]",
      iconCls: "text-[var(--info-text)]",
      Icon: Info,
    },
    gate: {
      cls: "border-l-[var(--gate-text)] bg-[var(--gate-tint)] text-[var(--ink)]",
      iconCls: "text-[var(--gate-text)]",
      Icon: Lock,
    },
    warning: {
      cls: "border-l-[var(--high-text)] bg-[var(--high-tint)] text-[var(--ink)]",
      iconCls: "text-[var(--high-text)]",
      Icon: AlertTriangle,
    },
    critical: {
      cls: "border-l-[var(--critical-text)] bg-[var(--critical-tint)] text-[var(--ink)]",
      iconCls: "text-[var(--critical-text)]",
      Icon: ShieldAlert,
    },
    verified: {
      cls: "border-l-[var(--verified-text)] bg-[var(--verified-tint)] text-[var(--ink)]",
      iconCls: "text-[var(--verified-text)]",
      Icon: CheckCircle2,
    },
  }[variant];

  const Icon = map.Icon;

  return (
    <div
      role="note"
      data-testid={testId}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-[var(--r-panel)] border border-[var(--hairline)] border-l-[3px] px-3.5 py-2.5 text-[13px] ${map.cls} ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon
          className={`mt-0.5 h-4 w-4 shrink-0 ${map.iconCls}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 leading-snug">
          {title && <div className="font-semibold text-[var(--ink)]">{title}</div>}
          <div className={title ? "mt-0.5 text-[var(--ink-muted)]" : ""}>
            {children}
          </div>
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
};

/* ── 7. SplitPane (§4 & §5) — master-detail layout, single column below 1024px ── */
export interface SplitPaneProps {
  master: React.ReactNode;
  detail: React.ReactNode;
  masterWidthClass?: string;
  className?: string;
}

export const SplitPane: React.FC<SplitPaneProps> = ({
  master,
  detail,
  masterWidthClass = "lg:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]",
  className = "",
}) => {
  return (
    <div
      className={`grid grid-cols-1 gap-0 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] ${masterWidthClass} ${className}`}
    >
      <div className="min-w-0 border-b border-[var(--hairline)] lg:border-b-0 lg:border-r">
        {master}
      </div>
      <div className="min-w-0">{detail}</div>
    </div>
  );
};