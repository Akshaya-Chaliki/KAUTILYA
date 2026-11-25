import React, { useState } from "react";
import { HelpCircle } from "lucide-react";

const GLOSSARY: Record<string, string> = {
  RBAC: "Role-Based Access Control enforces viewer account masking and restricts fund-freeze authorization strictly to supervisors.",
  SHAP: "SHapley Additive exPlanations quantify the exact percentage each behavioral signal contributed to an account's risk score.",
  "Hash Chain":
    "Cryptographic SHA-256 chain linking every decision and supervisor approval into a tamper-evident audit log.",
  "Golden Hour":
    "The critical early response window before cyber-fraud proceeds exit intermediary mule accounts to crypto or cash off-ramps.",
};

interface TooltipProps {
  term?: keyof typeof GLOSSARY;
  text?: string;
  children?: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({ term, text, children }) => {
  const [open, setOpen] = useState(false);
  const content = text ?? (term ? GLOSSARY[term] : "");
  if (!content) return <>{children}</>;

  return (
    <span
      className="relative inline-flex items-center gap-1 align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {children}
      <button
        type="button"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={`Explain ${term ?? "metric"}`}
        className="inline-flex items-center justify-center text-[#94A3B8] hover:text-[#22D3EE] transition-colors duration-150 focus:outline-none"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 rounded-xl bg-[#1A2233] border border-[#263045] px-3 py-2 text-xs font-normal text-[#F1F5F9] shadow-lg pointer-events-none leading-relaxed"
        >
          {content}
        </span>
      )}
    </span>
  );
};
