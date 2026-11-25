import React, { useState } from "react";
import { BookOpen, Search } from "lucide-react";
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
    <section aria-label="Legal RAG statute citations" className="space-y-5">
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
              <BookOpen className="w-4 h-4" />
              <span>Indian Statute Legal RAG (TF-IDF Retrieval)</span>
            </div>
            <p className="text-xs text-chrome-400 mt-1">
              Retrieves relevant sections from `pmla_2002`, `bns_2023`,
              `it_act_2000`, `bnss_2023`, and `fiu_ind_guidance` above cosine
              threshold.
            </p>
          </div>
          {legalRag && (
            <span className="text-xs font-mono text-chrome-300 bg-obsidian-950 border border-chrome-600/40 px-3 py-1.5 rounded-lg">
              {legalRag.total_chunks_indexed} statute chunks indexed
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="legal-account-select"
              className="block text-[11px] font-semibold uppercase text-chrome-400 mb-1.5"
            >
              Retrieve Citations For Flagged Account
            </label>
            <select
              id="legal-account-select"
              value={selectedAcct}
              onChange={(e) => handleAccountSelect(e.target.value)}
              className="w-full rounded-xl bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
            >
              {alerts.map((a) => (
                <option key={a.account_id} value={a.account_id}>
                  {maskAccountId(a.account_id, role)} ({a.role} · Risk{" "}
                  {a.risk_score.toFixed(1)})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSearch}>
            <label
              htmlFor="legal-custom-query"
              className="block text-[11px] font-semibold uppercase text-chrome-400 mb-1.5"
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
                className="flex-1 rounded-xl bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs text-white placeholder:text-chrome-500 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
              <button
                type="submit"
                disabled={loading || !customQuery.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-500 hover:bg-crimson-400 disabled:opacity-50 text-white text-xs font-bold px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-crimson-400"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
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
