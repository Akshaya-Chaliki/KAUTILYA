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
      className="flex flex-col gap-2"
    >
      <h3 className="border-b border-[var(--hairline)] pb-1 text-[13px] font-semibold text-[var(--ink)]">
        Legal basis
      </h3>

      <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
        <BookOpen className="w-3.5 h-3.5 text-[var(--violet)]" />
        <span>Legal Citations (TF-IDF RAG)</span>
      </div>
      <p className="text-[11px] text-[var(--ink-muted)]">
        Matched by text similarity. Verify with a legal source.
      </p>

      {citations.length === 0 ? (
        <div className="border-b border-[var(--hairline)] pb-2 text-xs text-[var(--ink-muted)]">
          No statutory chunks matched above threshold.
        </div>
      ) : (
        <div className="space-y-2.5">
          {citations.map((cit) => {
            const isOpen = Boolean(expanded[cit.chunk_id]);
            return (
              <div key={cit.chunk_id} className="border-b border-[var(--hairline)] pb-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--ink)]">
                    {cit.document}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-[var(--r-input)] bg-[var(--violet-tint)] text-[var(--violet)] shrink-0">
                    score {cit.score.toFixed(2)}
                  </span>
                </div>
                <div className="text-xs font-medium text-[var(--ink)] leading-snug">
                  {cit.section}
                </div>
                <p
                  className={`text-xs text-[var(--ink-muted)] leading-relaxed ${isOpen ? "" : "line-clamp-3"
                    }`}
                >
                  {cit.text}
                </p>
                <button
                  type="button"
                  onClick={() => toggleExpand(cit.chunk_id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--violet)] hover:text-[var(--violet)] transition-colors"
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