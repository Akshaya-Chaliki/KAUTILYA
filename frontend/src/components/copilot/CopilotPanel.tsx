import React, { useState } from "react";
import { ArrowUpRight, MessageSquareCode, Send, ShieldAlert } from "lucide-react";
import type { CopilotQueryResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

interface CopilotPanelProps {
  result: CopilotQueryResponse | null;
  loading: boolean;
  role: Role;
  onRunQuery: (query: string) => Promise<CopilotQueryResponse | null>;
  onHighlightInGraph: (accountId: string) => void;
}

const SAMPLE_QUESTIONS = [
  "Who sent money to Z in 24 hours?",
  "Accounts connected to A1",
  "Top collector nodes",
  "Shared device accounts",
  "freeze account Z immediately",
];

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  result,
  loading,
  role,
  onRunQuery,
  onHighlightInGraph,
}) => {
  const [query, setQuery] = useState("Who sent money to Z in 24 hours?");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    await onRunQuery(query.trim());
  };

  return (
    <section aria-label="Read-only natural language copilot" className="space-y-5">
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
            <MessageSquareCode className="w-4 h-4" />
            <span>LLM-Free Deterministic Copilot (Allow-Listed Graph Queries)</span>
          </div>
          <p className="text-xs text-chrome-400 mt-1">
            Matches questions onto 5 read-only graph query templates and inspects
            the query plan before execution. Write or unrecognised requests are
            strictly rejected.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-3">
          <label htmlFor="copilot-query-input" className="sr-only">
            Ask a read-only graph question
          </label>
          <input
            id="copilot-query-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Who sent money to Z in 24 hours?"
            className="flex-1 rounded-xl bg-obsidian-950 border border-chrome-600/60 px-4 py-2.5 text-sm text-white placeholder:text-chrome-500 focus:outline-none focus:ring-2 focus:ring-crimson-500"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-crimson-500 hover:bg-crimson-400 disabled:opacity-50 text-white font-bold text-xs px-5 py-2.5 shadow-laser focus:outline-none focus:ring-2 focus:ring-crimson-400"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? "Running..." : "Run Query"}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-chrome-400 mr-1">Examples:</span>
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setQuery(q);
                void onRunQuery(q);
              }}
              className="px-2.5 py-1 rounded-lg bg-obsidian-950 hover:bg-obsidian-800 border border-chrome-600/45 text-chrome-200 transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Query Plan & Execution Output */}
      {result && (
        <div
          data-testid="copilot-result-card"
          className={`rounded-2xl border p-5 space-y-4 obsidian-glass ${
            result.accepted ? "border-chrome-600/45" : "border-crimson-500/70"
          }`}
        >
          {/* Matched Query Plan */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-chrome-600/35 pb-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                    result.accepted
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/45"
                      : "bg-crimson-500/20 text-crimson-300 border-crimson-500/60"
                  }`}
                >
                  {result.accepted ? "ACCEPTED PLAN" : "REJECTED"}
                </span>
                <span className="font-mono text-xs text-chrome-200 font-bold">
                  intent: {result.intent}
                </span>
              </div>
              <p className="text-xs text-chrome-400">{result.description}</p>
            </div>

            <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 px-3 py-1.5 text-[11px] font-mono text-chrome-300">
              params: {JSON.stringify(result.parameters)}
            </div>
          </div>

          {!result.accepted && result.rejection_reason && (
            <div
              data-testid="copilot-rejection-banner"
              className="rounded-xl bg-crimson-500/15 border border-crimson-500/50 p-4 text-xs text-red-200 flex items-start gap-2"
            >
              <ShieldAlert className="w-4 h-4 text-crimson-400 shrink-0 mt-0.5" />
              <span>{result.rejection_reason}</span>
            </div>
          )}

          {result.accepted && result.error && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3 text-xs text-amber-200">
              {result.error}
            </div>
          )}

          {/* Render Array of Dicts (senders_to_node, top_collectors) */}
          {result.accepted && Array.isArray(result.data) && (
            <div className="space-y-3">
              {result.data.length === 0 ? (
                <p className="text-xs text-chrome-400 italic">
                  Query executed cleanly with 0 matching records.
                </p>
              ) : typeof result.data[0] === "object" &&
                result.data[0] !== null ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left tabular-nums">
                    <thead className="text-chrome-400 border-b border-chrome-600/40">
                      <tr>
                        {Object.keys(
                          result.data[0] as Record<string, unknown>
                        ).map((col) => (
                          <th key={col} className="py-2 pr-3 uppercase">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-obsidian-800">
                      {(result.data as Record<string, unknown>[]).map(
                        (row, i) => (
                          <tr key={i} className="text-chrome-200">
                            {Object.entries(row).map(([k, v]) => (
                              <td key={k} className="py-2 pr-3 font-mono">
                                {k === "amount" || k === "total_inflow"
                                  ? formatINR(Number(v))
                                  : k === "sender" || k === "account"
                                    ? maskAccountId(String(v), role)
                                    : String(v)}
                              </td>
                            ))}
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(result.data as string[]).map((aid) => (
                    <button
                      key={aid}
                      type="button"
                      onClick={() => onHighlightInGraph(aid)}
                      className="inline-flex items-center gap-1 rounded-lg bg-obsidian-950 border border-chrome-600/50 hover:border-crimson-500 px-3 py-1.5 text-xs font-mono text-chrome-100"
                    >
                      <span>{maskAccountId(aid, role)}</span>
                      <ArrowUpRight className="w-3 h-3 text-crimson-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Render Dict (shared_devices / shared_directors) */}
          {result.accepted &&
            !Array.isArray(result.data) &&
            typeof result.data === "object" &&
            result.data !== null && (
              <div className="text-xs font-mono bg-obsidian-950 border border-chrome-600/40 rounded-lg p-3 text-chrome-200">
                {Object.keys(result.data as Record<string, unknown>).length === 0
                  ? "No shared hardware/director clusters found in current accounts."
                  : JSON.stringify(result.data, null, 2)}
              </div>
            )}

          {result.accepted && result.highlight_nodes.length > 0 && (
            <div className="pt-2 border-t border-chrome-600/30 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-chrome-400">Matched Graph Nodes:</span>
              {result.highlight_nodes.map((nid) => (
                <button
                  key={nid}
                  type="button"
                  onClick={() => onHighlightInGraph(nid)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-crimson-500/15 border border-crimson-500/45 text-crimson-300 font-mono hover:text-white"
                >
                  <span>{maskAccountId(nid, role)}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
