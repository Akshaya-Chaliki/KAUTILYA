import React, { useState } from "react";
import { HelpCircle } from "lucide-react";

const GLOSSARY: Record<string, string> = {
  RBAC: "Role-Based Access Control masks customer names and account numbers for viewers and limits fund-freeze approvals to supervisors.",
  SHAP: "Feature attribution scores showing exactly why an account was flagged—for example, rapid forwarding within minutes or high pass-through.",
  "Hash Chain":
    "Tamper-evident SHA-256 log linking each triage check, freeze approval, and officer badge into an immutable custody trail.",
  "Golden Hour":
    "The first hours after a cyber-fraud complaint when stolen funds still sit inside Indian bank mule accounts before moving to crypto off-ramps.",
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
