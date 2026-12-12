import React from "react";
import type { ScreenTab } from "../../hooks/useCaseData";

const steps: { tab: ScreenTab; title: string; detail: string }[] = [
  { tab: "alerts", title: "1. Review leads", detail: "Understand flagged accounts and their reasons." },
  { tab: "graph", title: "2. Follow the money", detail: "Inspect transfers, timing and remaining funds." },
  { tab: "freeze", title: "3. Request review", detail: "Submit evidence for independent supervisor approval." },
  { tab: "evidence", title: "4. Verify evidence", detail: "Check sources, integrity and exported reports." },
];

export function InvestigationGuide({ activeTab, onNavigate }: { activeTab: ScreenTab; onNavigate: (tab: ScreenTab) => void }) {
  return (
    <nav aria-label="Investigation guide" className="mb-4 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map(step => (
          <button key={step.tab} type="button" aria-current={activeTab === step.tab ? "step" : undefined} onClick={() => onNavigate(step.tab)} className={`rounded-md border p-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--violet)] ${activeTab === step.tab ? "border-[var(--violet)] bg-[var(--violet-tint)]" : "border-[var(--hairline)] hover:bg-[var(--surface-subtle)]"}`}>
            <span className="block text-[12px] font-semibold text-[var(--ink)]">{step.title}</span>
            <span className="block mt-1 text-[11px] text-[var(--ink-muted)]">{step.detail}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-[var(--ink-muted)]">Traced remaining = ledger estimate · Confirmed hold = recorded bank acknowledgment · Refund = separately verified repayment.</p>
    </nav>
  );
}
