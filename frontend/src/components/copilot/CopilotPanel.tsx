import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  History,
  Loader2,
  Send,
  ShieldAlert,
} from "lucide-react";
import type { CopilotQueryResponse, Role } from "../../api/types";
import { resolveCopilotQueryAliases } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";

interface CopilotPanelProps {
  result: CopilotQueryResponse | null;
  loading: boolean;
  role: Role;
  onRunQuery: (query: string) => Promise<CopilotQueryResponse | null>;
  onHighlightInGraph: (accountId: string) => void;
}

const SAMPLE_QUESTIONS = [
  "Who sent money to Bluepeak Enterprises in 24 hours?",
  "Who sent money to Z in 24 hours?",
  "Accounts connected to A1",
  "Suspected collector nodes",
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
  const [query, setQuery] = useState(
    "Who sent money to Bluepeak Enterprises in 24 hours?"
  );
  const [history, setHistory] = useState<string[]>([]);
  const [streamedDesc, setStreamedDesc] = useState<string>(
    result?.description ?? ""
  );
  const [streaming, setStreaming] = useState(false);

  useEffect(() => {
    const full = result?.description ?? "";
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const envMode = (
      import.meta as unknown as { env?: Record<string, string> }
    ).env?.MODE;
    if (!full || reduced || envMode === "test") {
      setStreamedDesc(full);
      setStreaming(false);
      return;
    }

    setStreamedDesc("");
    setStreaming(true);
    let idx = 0;
    const step = Math.max(2, Math.ceil(full.length / 28));
    const timer = window.setInterval(() => {
      idx = Math.min(full.length, idx + step);
      setStreamedDesc(full.slice(0, idx));
      if (idx >= full.length) {
        window.clearInterval(timer);
        setStreaming(false);
      }
    }, 18);
    return () => window.clearInterval(timer);
  }, [result]);

  const execute = async (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setHistory((prev) =>
      [clean, ...prev.filter((item) => item !== clean)].slice(0, 6)
    );
    const resolved = resolveCopilotQueryAliases(clean);
    await onRunQuery(resolved);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await execute(query);
  };

  return (
    <section
      aria-label="Read-only natural language copilot"
      className="space-y-6"
    >
      <PageHeader
        eyebrow="Step 3 · Zero-Hallucination Query Engine"
        title="Forensic Copilot"
        description="Execute deterministic, read-only queries mapped onto verified graph templates without LLM numeric invention."
      />

      {/* 12-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="k-card space-y-4">
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col sm:flex-row gap-3"
            >
              <label htmlFor="copilot-query-input" className="sr-only">
                Ask a read-only graph question
              </label>
              <input
                id="copilot-query-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Who sent money to Z in 24 hours?"
                className="flex-1 h-10 px-4"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="k-btn-primary px-5 shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{loading ? "Running..." : "Run Query"}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--text-secondary)] mr-1">Examples:</span>
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuery(q);
                    void execute(q);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--primary)] hover:text-[var(--link)] text-[var(--text)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {result ? (
            <div
              data-testid="copilot-result-card"
              className={`k-glass-solid p-5 sm:p-6 space-y-4 ${
                result.accepted ? "" : "!border-[var(--critical-border)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                        result.accepted ? "k-chip-success" : "k-chip-danger"
                      }`}
                    >
                      {result.accepted ? "Accepted plan" : "Rejected"}
                    </span>
                    <span className="font-mono text-xs text-[var(--text)] font-semibold">
                      {result.intent}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {streamedDesc}
                    {streaming ? (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[var(--primary)] animate-pulse"
                      />
                    ) : null}
                  </p>
                </div>

                <div className="k-tile text-xs font-mono text-[var(--text)] max-w-full overflow-x-auto">
                  {JSON.stringify(result.parameters)}
                </div>
              </div>

              {!result.accepted && result.rejection_reason && (
                <div
                  data-testid="copilot-rejection-banner"
                  className="rounded-xl bg-[var(--critical-soft)] border border-[var(--critical-border)] p-4 text-sm text-[var(--critical)] flex items-start gap-2.5"
                >
                  <ShieldAlert className="w-4 h-4 text-[var(--critical)] shrink-0 mt-0.5" />
                  <span>{result.rejection_reason}</span>
                </div>
              )}

              {result.accepted && result.error && (
                <div className="rounded-xl bg-[var(--high-soft)] border border-[var(--high-border)] p-3 text-sm text-[var(--high)]">
                  {result.error}
                </div>
              )}

              {result.accepted && Array.isArray(result.data) && (
                <div className="space-y-3">
                  {result.data.length === 0 ? (
                    <p className="text-sm text-[var(--text-secondary)]">
                      Query executed cleanly with 0 matching records.
                    </p>
                  ) : typeof result.data[0] === "object" &&
                    result.data[0] !== null ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left tabular-nums">
                        <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]">
                          <tr>
                            {Object.keys(
                              result.data[0] as Record<string, unknown>
                            ).map((col) => (
                              <th key={col} className="py-2.5 pr-4">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {(result.data as Record<string, unknown>[]).map(
                            (row, i) => (
                              <tr
                                key={i}
                                className="text-[var(--text)] hover:bg-[var(--surface-muted)]"
                              >
                                {Object.entries(row).map(([k, v]) => (
                                  <td key={k} className="py-2.5 pr-4">
                                    {k === "amount" || k === "total_inflow" ? (
                                      <span className="font-mono font-semibold text-[var(--text)]">
                                        {formatINR(Number(v))}
                                      </span>
                                    ) : k === "sender" || k === "account" ? (
                                      <EntityLabel
                                        accountId={String(v)}
                                        role={role}
                                      />
                                    ) : (
                                      <span className="font-mono">
                                        {String(v)}
                                      </span>
                                    )}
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
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--primary)] hover:text-[var(--link)] px-3 py-1.5 text-xs font-mono text-[var(--text)] transition-colors"
                        >
                          <span>{maskAccountId(aid, role)}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--link)]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {result.accepted &&
                !Array.isArray(result.data) &&
                typeof result.data === "object" &&
                result.data !== null && (
                  <div className="k-tile text-xs font-mono text-[var(--text)] overflow-x-auto">
                    {Object.keys(result.data as Record<string, unknown>)
                      .length === 0
                      ? "No shared hardware or director clusters found."
                      : JSON.stringify(result.data, null, 2)}
                  </div>
                )}
            </div>
          ) : (
            <div className="k-card text-center py-10 text-sm text-[var(--text-secondary)]">
              Run a question or pick an example above to inspect graph matches.
            </div>
          )}
        </div>

        {/* Right Column: Matched Nodes & Query History */}
        <div className="lg:col-span-4 space-y-6">
          <div className="k-card space-y-3">
            <h2 className="text-sm font-bold text-[var(--text)]">Matched nodes</h2>
            {result?.accepted && result.highlight_nodes.length > 0 ? (
              <div className="space-y-2">
                {result.highlight_nodes.map((nid) => (
                  <button
                    key={nid}
                    type="button"
                    onClick={() => onHighlightInGraph(nid)}
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--selected)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                  >
                    <EntityLabel accountId={nid} role={role} />
                    <ArrowUpRight className="w-4 h-4 text-[var(--link)] shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                Matched accounts from an accepted query appear here for quick
                graph inspection.
              </p>
            )}
          </div>

          <div className="k-card space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <History className="w-4 h-4 text-[var(--link)]" />
              <span>Query history</span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No queries executed in this session yet.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(item);
                        void execute(item);
                      }}
                      className="w-full text-left k-tile text-xs text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--link)] transition-colors truncate"
                    >
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
