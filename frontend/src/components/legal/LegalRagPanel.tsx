import React, { useState } from "react";
import { BookOpen, Loader2, Search } from "lucide-react";
import type { AlertItem, LegalRagResponse, Role } from "../../api/types";
import { maskAccountId } from "../../utils/rbac";
import { PageHeader } from "../common/SkeletonLoader";

interface LegalRagPanelProps {
  legalRag: LegalRagResponse | null;
  alerts: AlertItem[];
  loading: boolean;
  role: Role;
  onFetchForAccount: (accountId: string) => Promise<void>;
  onSearchQuery: (query: string) => Promise<void>;
}

export const LegalRagPanel: React.FC<LegalRagPanelProps> = ({
  legalRag,
  alerts,
  loading,
  role,
  onFetchForAccount,
  onSearchQuery,
}) => {
  const [selectedAcct, setSelectedAcct] = useState<string>(
    legalRag?.account_id ?? alerts[0]?.account_id ?? "A1"
  );
  const [customQuery, setCustomQuery] = useState("");

  const handleAccountSelect = (aid: string) => {
    setSelectedAcct(aid);
    void onFetchForAccount(aid);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim()) return;
    void onSearchQuery(customQuery.trim());
  };

  return (
    <section aria-label="Legal RAG statute citations" className="space-y-6">
      <PageHeader
        eyebrow="Step 4 · Air-Gapped Statutory Retrieval"
        title="Legal RAG Citations"
        description="Retrieve relevant Indian statutory sections across PMLA, BNS, IT Act, BNSS, and FIU-IND guidance for flagged entities."
      />

      <div className="k-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <BookOpen className="w-4 h-4 text-[#22D3EE]" />
            <span>TF-IDF Statutory Retrieval Engine</span>
          </div>
          {legalRag && (
            <span className="text-xs font-mono text-[#CBD5E1] bg-[#080C14] border border-white/[0.1] px-3 py-1.5 rounded-lg">
              {legalRag.total_chunks_indexed} statute chunks indexed
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="legal-account-select"
              className="block text-sm font-medium text-[#CBD5E1]"
            >
              Retrieve Citations For Flagged Account
            </label>
            <select
              id="legal-account-select"
              value={selectedAcct}
              onChange={(e) => handleAccountSelect(e.target.value)}
              className="w-full h-10 px-3"
            >
              {alerts.map((a) => (
                <option key={a.account_id} value={a.account_id}>
                  {maskAccountId(a.account_id, role)} ({a.role} · Risk{" "}
                  {a.risk_score.toFixed(1)})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSearch} className="space-y-1.5">
            <label
              htmlFor="legal-custom-query"
              className="block text-sm font-medium text-[#CBD5E1]"
            >
              Or Search Statutes Directly
            </label>
            <div className="flex gap-2">
              <input
                id="legal-custom-query"
                type="text"
                value={customQuery}
                onChange={(e) => setCustomQuery(e.target.value)}
                placeholder="e.g. provisional attachment money laundering"
                className="flex-1 h-10 px-3"
              />
              <button
                type="submit"
                disabled={loading || !customQuery.trim()}
                className="k-btn-primary px-4 shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>{loading ? "Searching..." : "Search"}</span>
              </button>
            </div>
          </form>
        </div>

        {legalRag && (
          <div className="text-[11px] font-mono text-[#8A9BB3] bg-[#080C14] border border-white/[0.08] rounded-xl px-3.5 py-2.5 overflow-x-auto">
            Query executed: &quot;{legalRag.query_used}&quot;
          </div>
        )}
      </div>

      {/* Citations List */}
      {loading ? (
        <div className="k-glass-solid p-8 text-center text-xs text-[#8A9BB3]">
          Querying TF-IDF statute index...
        </div>
      ) : !legalRag || legalRag.citations.length === 0 ? (
        <div className="k-glass-solid p-8 text-center text-xs text-[#8A9BB3]">
          No statute chunks scored above the relevance threshold. LegalAgent
          makes no unverified claims.
        </div>
      ) : (
        <div className="space-y-3" data-testid="legal-rag-citations">
          {legalRag.citations.map((cit, idx) => (
            <article
              key={cit.chunk_id}
              style={{ "--k-stagger": Math.min(idx, 8) } as React.CSSProperties}
              className="k-glass-solid k-stagger-item p-5 space-y-2.5 hover:border-[#22D3EE]/30 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono text-[#8A9BB3]">
                    #{cit.rank}
                  </span>
                  <span className="text-xs font-mono font-bold uppercase px-2.5 py-0.5 rounded-full k-chip-accent">
                    {cit.document}.txt
                  </span>
                  <span className="text-sm font-bold text-[#F1F5F9]">
                    {cit.section}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold text-[#B6C4D8] tabular-nums">
                  Similarity: {cit.score.toFixed(4)}
                </span>
              </div>
              <p className="text-sm text-[#B6C4D8] leading-relaxed whitespace-pre-line">
                {cit.text}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
