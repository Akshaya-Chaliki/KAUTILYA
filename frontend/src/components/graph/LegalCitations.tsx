import React, { useState } from "react";
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import type { LegalCitation } from "../../api/types";

interface LegalCitationsProps {
  citations: LegalCitation[];
}

export const LegalCitations: React.FC<LegalCitationsProps> = ({
  citations,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggleExpand = (chunkId: string) => {
    setExpanded((prev) => ({ ...prev, [chunkId]: !prev[chunkId] }));
  };

  return (
    <section
      aria-label="Legal Basis"
      className="k-inspector-col k-inspector-col-law flex flex-col gap-3.5 min-h-0"
    >
      <div className="pb-2 border-b border-[var(--border)] shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          Law · Legal Basis
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
        <BookOpen className="w-3.5 h-3.5 text-[var(--link)]" />
        <span>Legal Citations (TF-IDF RAG)</span>
      </div>

      {citations.length === 0 ? (
        <div className="k-tile !p-3 text-xs text-[var(--text-secondary)]">
          No statutory chunks matched above threshold.
        </div>
      ) : (
        <div className="space-y-2.5">
          {citations.map((cit) => {
            const isOpen = Boolean(expanded[cit.chunk_id]);
            return (
              <div key={cit.chunk_id} className="k-tile !p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-[var(--text)]">
                    {cit.document}
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-[var(--selected)] text-[var(--link)] border border-[var(--primary)] shrink-0">
                    score {cit.score.toFixed(2)}
                  </span>
                </div>
                <div className="text-xs font-medium text-[var(--text)] leading-snug">
                  {cit.section}
                </div>
                <p
                  className={`text-xs text-[var(--text-secondary)] leading-relaxed ${
                    isOpen ? "" : "line-clamp-3"
                  }`}
                >
                  {cit.text}
                </p>
                <button
                  type="button"
                  onClick={() => toggleExpand(cit.chunk_id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--link)] hover:text-[var(--link)] transition-colors"
                >
                  <span>{isOpen ? "Collapse" : "Expand"}</span>
                  {isOpen ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
