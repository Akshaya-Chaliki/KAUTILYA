import React from "react";
import type { ScreenTab } from "../../hooks/useCaseData";

const steps: { tab: ScreenTab; title: string; detail: string }[] = [
  { tab: "alerts", title: "1. Review leads", detail: "Understand flagged accounts and their reasons." },
  { tab: "graph", title: "2. Follow the money", detail: "Inspect transfers, timing and remaining funds." },
  { tab: "freeze", title: "3. Request review", detail: "Submit evidence for independent supervisor approval." },
  { tab: "evidence", title: "4. Verify evidence", detail: "Check sources, integrity and exported reports." },
];

export function InvestigationGuide({ activeTab, onNavigate }: { activeTab: ScreenTab; onNavigate: (tab: ScreenTab) => void }) {
  const current = steps.findIndex(step => step.tab === activeTab);
  const next = steps[current + 1];
  if (current < 0) return null;
  return (
    <nav aria-label="Investigation guide" className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] pb-3 text-xs">
      <div className="flex items-center gap-3">
        <span className="font-semibold text-[var(--violet)]">{steps[current].title}</span>
        <span className="text-[var(--ink-muted)]">{steps[current].detail}</span>
      </div>
      {next && <button type="button" className="font-semibold text-[var(--violet)] hover:underline"
        onClick={() => onNavigate(next.tab)}>Next &rarr; {next.title.slice(3)}</button>}
    </nav>
  );
}
