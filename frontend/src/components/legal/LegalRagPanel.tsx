import React, { useState } from "react";
import { BookOpen, Loader2, Search } from "lucide-react";
import type { AlertItem, LegalRagResponse, Role } from "../../api/types";
import { maskAccountId } from "../../utils/rbac";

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
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
          Legal RAG Citations
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Retrieve relevant Indian statutory sections across PMLA, BNS, IT Act, BNSS, and FIU-IND guidance for flagged entities.
        </p>
      </div>

      <div className="k-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <BookOpen className="w-4 h-4 text-[#22D3EE]" />
            <span>TF-IDF Statutory Retrieval Engine</span>
          </div>
          {legalRag && (
            <span className="text-xs font-mono text-[#CBD5E1] bg-[#0B0F17] border border-[#263045] px-3 py-1.5 rounded-lg">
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
          <div className="text-[11px] font-mono text-chrome-400 bg-obsidian-950 border border-chrome-600/35 rounded-lg px-3 py-2">
            Query executed: &quot;{legalRag.query_used}&quot;
          </div>
        )}
      </div>

      {/* Citations List */}
      {loading ? (
        <div className="rounded-xl obsidian-glass border border-chrome-600/40 p-8 text-center text-xs text-chrome-400">
          Querying TF-IDF statute index...
        </div>
      ) : !legalRag || legalRag.citations.length === 0 ? (
        <div className="rounded-xl obsidian-glass border border-chrome-600/40 p-8 text-center text-xs text-chrome-400">
          No statute chunks scored above the relevance threshold. LegalAgent
          makes no unverified claims.
        </div>
      ) : (
        <div className="space-y-3" data-testid="legal-rag-citations">
          {legalRag.citations.map((cit) => (
            <article
              key={cit.chunk_id}
              className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-chrome-500">
                    #{cit.rank}
                  </span>
                  <span className="text-xs font-mono font-bold uppercase px-2.5 py-0.5 rounded bg-crimson-500/20 border border-crimson-500/50 text-crimson-300">
                    {cit.document}.txt
                  </span>
                  <span className="text-sm font-bold text-chrome-100">
                    {cit.section}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold text-chrome-200 tabular-nums">
                  Similarity: {cit.score.toFixed(4)}
                </span>
              </div>
              <p className="text-xs text-chrome-300 leading-relaxed whitespace-pre-line">
                {cit.text}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
