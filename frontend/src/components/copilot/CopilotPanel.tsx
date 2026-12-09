import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  History,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
} from "lucide-react";
import type { CopilotQueryResponse, Role } from "../../api/types";
import { resolveCopilotQueryAliases } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { AccountChip } from "../forensic/primitives";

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

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)] p-4";

const MONEY_COLUMNS = new Set(["amount", "total_inflow"]);
const ACCOUNT_COLUMNS = new Set(["sender", "account"]);

function columnLabel(key: string): string {
  const s = key.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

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
  const [runError, setRunError] = useState<string | null>(null);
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
    if (!clean || loading) return;
    setRunError(null);
    setHistory((prev) =>
      [clean, ...prev.filter((item) => item !== clean)].slice(0, 6)
    );
    try {
      await onRunQuery(resolveCopilotQueryAliases(clean));
    } catch {
      setRunError("The query did not run. Check the connection and try again.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await execute(query);
  };

  const params = Object.entries(result?.parameters ?? {});
  const rows =
    result?.accepted && Array.isArray(result.data) ? result.data : null;

  return (
    <section
      aria-label="Read-only natural language copilot"
      className="space-y-4"
    >
      <header className="space-y-1 max-w-3xl">
        <h2 className="text-title font-semibold text-[var(--text)]">
          Forensic Copilot
        </h2>
        <p className="text-body text-[var(--text-secondary)]">
          Ask a question about the case graph. Each question is matched to a
          fixed, read-only query template, and the answer is read from the case
          data.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <div className={`${PANEL} space-y-3`}>
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col sm:flex-row gap-2"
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
                className="flex-1"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="k-btn-primary px-4 shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{loading ? "Running..." : "Run Query"}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5 text-label">
              <span className="text-[var(--text-secondary)] mr-1">Examples</span>
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setQuery(q);
                    void execute(q);
                  }}
                  className="px-2.5 h-7 rounded border border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--link)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {q}
                </button>
              ))}
            </div>

            <p className="flex items-center gap-1.5 text-label text-[var(--text-secondary)]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Read-only. No numbers are invented: every figure comes from the
              case data.
            </p>
          </div>

          {runError && (
            <div
              role="alert"
              className="rounded-md bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3 py-2 flex items-center gap-2 text-body text-[var(--critical)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{runError}</span>
            </div>
          )}

          {result ? (
            <div
              data-testid="copilot-result-card"
              className={`${PANEL} space-y-3 ${result.accepted ? "" : "!border-[var(--critical-border)]"
                }`}
            >
              <span className="sr-only" role="status">
                {result.accepted ? "Query accepted" : "Query rejected"}
              </span>

              {/* Plan row: template, parameters, read-only */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pb-3 border-b border-[var(--border)] text-label">
                <span
                  className={`inline-flex items-center gap-1 font-medium ${result.accepted ? "text-[var(--safe)]" : "text-[var(--critical)]"
                    }`}
                >
                  {result.accepted ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {result.accepted ? "Accepted plan" : "Rejected"}
                </span>
                <span className="text-[var(--text-secondary)]">
                  Template{" "}
                  <span className="font-mono font-semibold text-[var(--text)]">
                    {result.intent}
                  </span>
                </span>
                {params.length > 0 && (
                  <span className="text-[var(--text-secondary)]">
                    Parameters{" "}
                    {params.map(([k, v], i) => (
                      <span key={k} className="text-[var(--text)]">
                        {i > 0 && ", "}
                        {columnLabel(k)}: {cellText(v)}
                      </span>
                    ))}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Read-only
                </span>
              </div>

              <p className="text-body text-[var(--text)]">
                {streamedDesc}
                {streaming ? (
                  <span
                    aria-hidden="true"
                    className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[var(--primary)] animate-pulse"
                  />
                ) : null}
              </p>

              {!result.accepted && result.rejection_reason && (
                <div
                  data-testid="copilot-rejection-banner"
                  className="rounded-md bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3 py-2 text-body text-[var(--critical)] flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{result.rejection_reason}</span>
                </div>
              )}

              {result.accepted && result.error && (
                <div className="rounded-md bg-[var(--high-soft)] border border-[var(--high-border)] px-3 py-2 text-body text-[var(--high)]">
                  {result.error}
                </div>
              )}

              {rows && (
                <div>
                  {rows.length === 0 ? (
                    <p className="text-body text-[var(--text-secondary)]">
                      Query executed cleanly with 0 matching records.
                    </p>
                  ) : typeof rows[0] === "object" && rows[0] !== null ? (
                    (() => {
                      const records = rows as Record<string, unknown>[];
                      const columns = Object.keys(records[0]);
                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-body text-left tabular-nums">
                            <thead className="text-label font-medium text-[var(--text-secondary)] border-b border-[var(--border)]">
                              <tr>
                                {columns.map((col) => (
                                  <th
                                    key={col}
                                    scope="col"
                                    className={`h-8 pr-4 ${MONEY_COLUMNS.has(col) ? "text-right" : ""
                                      }`}
                                  >
                                    {columnLabel(col)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {records.map((row, i) => (
                                <tr
                                  key={i}
                                  className="text-[var(--text)] hover:bg-[var(--surface-muted)]"
                                >
                                  {columns.map((col) => (
                                    <td
                                      key={col}
                                      className={`min-h-row py-1.5 pr-4 ${MONEY_COLUMNS.has(col) ? "text-right" : ""
                                        }`}
                                    >
                                      {MONEY_COLUMNS.has(col) ? (
                                        <span className="font-semibold whitespace-nowrap">
                                          {formatINR(Number(row[col]))}
                                        </span>
                                      ) : ACCOUNT_COLUMNS.has(col) ? (
                                        <AccountChip
                                          accountId={cellText(row[col])}
                                          role={role}
                                        />
                                      ) : (
                                        <span>{cellText(row[col])}</span>
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(rows as string[]).map((aid) => (
                        <AccountChip
                          key={aid}
                          accountId={aid}
                          role={role}
                          onClick={() => onHighlightInGraph(aid)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {result.accepted &&
                !Array.isArray(result.data) &&
                typeof result.data === "object" &&
                result.data !== null && (
                  <pre className="rounded bg-[var(--surface-muted)] p-3 text-label font-mono text-[var(--text)] overflow-auto max-h-80">
                    {Object.keys(result.data as Record<string, unknown>)
                      .length === 0
                      ? "No shared hardware or director clusters found."
                      : JSON.stringify(result.data, null, 2)}
                  </pre>
                )}
            </div>
          ) : (
            <div className={`${PANEL} text-center py-8 text-body text-[var(--text-secondary)]`}>
              Run a question or pick an example above to inspect graph matches.
            </div>
          )}
        </div>

        <aside className="space-y-4" aria-label="Matched nodes and history">
          <section className={`${PANEL} space-y-2`}>
            <h3 className="text-section font-semibold text-[var(--text)]">
              Matched nodes
            </h3>
            {result?.accepted && result.highlight_nodes.length > 0 ? (
              <ul className="space-y-1">
                {result.highlight_nodes.map((nid) => (
                  <li key={nid}>
                    <AccountChip
                      accountId={nid}
                      role={role}
                      onClick={() => onHighlightInGraph(nid)}
                      className="w-full"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-label text-[var(--text-secondary)]">
                Matched accounts from an accepted query appear here. Select one
                to inspect it in the graph.
              </p>
            )}
          </section>

          <section className={`${PANEL} space-y-2`}>
            <h3 className="flex items-center gap-2 text-section font-semibold text-[var(--text)]">
              <History className="w-4 h-4 text-[var(--link)]" aria-hidden="true" />
              Query history
            </h3>
            {history.length === 0 ? (
              <p className="text-label text-[var(--text-secondary)]">
                No queries executed in this session yet.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {history.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setQuery(item);
                        void execute(item);
                      }}
                      className="w-full text-left min-h-row py-1.5 text-label text-[var(--text)] hover:text-[var(--link)] truncate disabled:opacity-50"
                    >
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
};