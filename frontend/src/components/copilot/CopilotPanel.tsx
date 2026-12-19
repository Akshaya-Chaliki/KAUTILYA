import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  History,
  Loader2,
  Lock,
  MessageSquareCode,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { CopilotQueryResponse, Role } from "../../api/types";
import { resolveCopilotQueryAliases } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { AccountChip } from "../forensic/primitives";
import { apiHttp } from "../../api/client";
import { isAxiosError } from "axios";
import { Findings, LocalBrief, providerLabel, type BriefResult } from "./LocalBrief";
import { ColabPair } from "./ColabPair";

interface CopilotPanelProps {
  offline?: boolean;
  caseId?: string;
  accounts?: string[];
  targets?: string[];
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

const PANEL =
  "rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]";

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
  offline, caseId, accounts = [], targets = [],
  result,
  loading: graphLoading,
  role,
  onRunQuery,
  onHighlightInGraph,
}) => {
  const local = Boolean(caseId && role !== "viewer");
  const [colabKey, setColabKey] = useState("");
  const [answer, setAnswer] = useState<BriefResult>();
  const [focus, setFocus] = useState("");
  const activeCase = React.useRef(caseId);
  activeCase.current = caseId;
  useEffect(()=>{setFocus(""); setAnswer(undefined); setHistory([]); setColabKey("");}, [caseId]);
  const [explaining, setExplaining] = useState(false);
  const loading = graphLoading || explaining;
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
    setAnswer(undefined);
    setRunError(null);
    setHistory((prev) =>
      [clean, ...prev.filter((item) => item !== clean)].slice(0, 6)
    );
    try {
      const question = resolveCopilotQueryAliases(clean);
      const graph = await onRunQuery(question);
      if (activeCase.current !== caseId) return;
      if (local && caseId && graph) {
        setExplaining(true);
        try {
          const response = await apiHttp.post<BriefResult>(
            "/cases/" + encodeURIComponent(caseId) + "/copilot/brief",
            {task: "ask", question, ...(focus && {account:focus}), ...(colabKey && {colab_key: colabKey})}, {timeout: 430000}
          );
          if (activeCase.current !== caseId) return;
          setAnswer(response.data);
          const account = response.data.sources.find(r=>r.account && accounts.includes(r.account))?.account;
          if (account && (question.toLowerCase().split(/\W+/).includes(account.toLowerCase()) || /highest risk/i.test(question))) setFocus(account);
        } catch (err) {
          if (!isAxiosError(err) || err.response?.status !== 422) {
            setRunError("The explanation is unavailable. Check the query results below.");
          }
        } finally {
          setExplaining(false);
        }
      }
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
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--info-rule)] bg-[var(--info-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--info-text)]">
            <MessageSquareCode className="w-3 h-3" aria-hidden="true" />
            <span>{colabKey ? "Demo · Colab Qwen3 32B" : local ? "Case graph · Local Qwen3 4B" : "Deterministic graph query"}</span>
          </div>
          <h2 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Forensic Copilot
          </h2>
          <p className="text-[13px] text-[var(--ink-muted)]">
            {local ? "Ask about the money trail, an account or the recovery estimate. Check the answer against the records below."
              : "Ask a read-only question about senders, connected accounts or collectors."}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--verified-text)]">
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>Read-Only · Write-Blocked</span>
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {/* Command Input Box */}
          <div className={`${PANEL} p-4 space-y-3.5`}>
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col sm:flex-row gap-2"
            >
              <label htmlFor="copilot-query-input" className="sr-only">
                Ask a read-only graph question
              </label>
              <div className="flex flex-1 items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface-subtle)]/55 px-3 focus-within:border-[var(--violet)] focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--focus-ring-soft)]">
                <Terminal
                  className="w-4 h-4 shrink-0 text-[var(--violet)]"
                  aria-hidden="true"
                />
                <input
                  id="copilot-query-input"
                  type="text"
                  maxLength={600}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Who sent money to Z in 24 hours?"
                  className="h-10 w-full flex-1 !border-0 !bg-transparent !p-0 text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:!outline-none focus:!ring-0"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="btn-glass-primary inline-flex h-10 items-center justify-center gap-2 px-5 text-[13px] font-semibold shrink-0 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{loading ? "Running..." : "Run Query"}</span>
              </button>
            </form>

            {/* Quick Prompt Chips */}
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] mr-1">
                <Sparkles className="w-3 h-3 text-[var(--violet)]" />
                <span>Examples</span>
              </span>
              {SAMPLE_QUESTIONS.map((q) => {
                const isWriteDemo = /^freeze\b/i.test(q);
                return (
                  <button
                    key={q}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setQuery(q);
                      void execute(q);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full border text-[12px] font-medium transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${isWriteDemo
                      ? "border-[var(--critical-rule)] bg-[var(--critical-tint)]/55 text-[var(--critical-text)] hover:border-[var(--critical-text)]"
                      : "border-[var(--hairline)] bg-[var(--surface-subtle)]/55 text-[var(--ink)] hover:border-[var(--violet)] hover:text-[var(--violet)]"
                      }`}
                  >
                    {isWriteDemo && (
                      <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{q}</span>
                  </button>
                );
              })}
            </div>

            <p className="flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)] pt-0.5">
              <Lock
                className="w-3.5 h-3.5 text-[var(--verified-text)] shrink-0"
                aria-hidden="true"
              />
              <span>
                Read-only. Review generated explanations against the case records.
              </span>
            </p>
          </div>

          {local && caseId && (
            <details className={PANEL}>
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[var(--ink)]">
                Case briefing · {offline ? 9 : 10} guided tools
              </summary>
              <LocalBrief offline={offline} key={caseId} supervisor={role==="supervisor"} caseId={caseId} accounts={accounts} targets={targets} inspect={onHighlightInGraph} colabKey={colabKey} />
            </details>
          )}
          {focus && <button className="text-sm underline" onClick={()=>setFocus("")}>Follow-up account {focus} · Clear focus</button>}
          {explaining && <p role="status" className="text-sm text-[var(--ink-muted)]">Reviewing case records…</p>}
          {answer && <article aria-live="polite" className={PANEL + " p-4 space-y-3 text-sm text-[var(--ink)] break-words"}>
            <h3 className="font-semibold">{providerLabel(answer)} · {(answer.elapsed_ms/1000).toFixed(1)} s total</h3>
            {answer.reason && <p>{answer.reason}</p>}
            <Findings result={answer} inspect={onHighlightInGraph}/>
          </article>}
          {runError && (
            <div
              role="alert"
              className="rounded-[var(--r-panel)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2.5 flex items-center gap-2 text-[13px] text-[var(--critical-text)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{runError}</span>
            </div>
          )}

          {/* Result Card */}
          {result && !result.accepted && (explaining || answer) ? null : result ? (
            <div
              data-testid="copilot-result-card"
              className={`${PANEL} overflow-hidden ${result.accepted ? "" : "!border-[var(--critical-rule)]"
                }`}
            >
              <span className="sr-only" role="status">
                {result.accepted ? "Query accepted" : "Query rejected"}
              </span>

              {/* Query Execution Plan Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/60 px-4 py-2.5 text-[12px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-semibold ${result.accepted
                      ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
                      : "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]"
                      }`}
                  >
                    {result.accepted ? (
                      <Check className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    )}
                    {result.accepted ? "Accepted plan" : "Rejected"}
                  </span>

                  <span className="text-[var(--ink-muted)]">
                    Template{" "}
                    <code className="rounded bg-[var(--surface)] border border-[var(--hairline)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--violet)]">
                      {result.intent}
                    </code>
                  </span>

                  {params.length > 0 && (
                    <span className="text-[var(--ink-muted)]">
                      Parameters{" "}
                      {params.map(([k, v], i) => (
                        <span key={k} className="font-mono text-[11px] text-[var(--ink)]">
                          {i > 0 && ", "}
                          {columnLabel(k)}: {cellText(v)}
                        </span>
                      ))}
                    </span>
                  )}
                </div>

                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)]">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Read-only
                </span>
              </div>

              <div className="p-4 space-y-3.5">
                <p className="text-[13px] leading-relaxed text-[var(--ink)]">
                  {streamedDesc}
                  {streaming ? (
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[var(--violet)] animate-pulse"
                    />
                  ) : null}
                </p>

                {!result.accepted && result.rejection_reason && (
                  <div
                    data-testid="copilot-rejection-banner"
                    className="rounded-[var(--r-input)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2.5 text-[13px] text-[var(--critical-text)] flex items-start gap-2.5"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{result.rejection_reason}</span>
                  </div>
                )}

                {result.accepted && result.error && (
                  <div className="rounded-[var(--r-input)] bg-[var(--high-tint)] border border-[var(--high-rule)] px-3.5 py-2.5 text-[13px] text-[var(--high-text)]">
                    {result.error}
                  </div>
                )}

                {rows && (
                  <div>
                    {rows.length === 0 ? (
                      <p className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3.5 py-3 text-[13px] text-[var(--ink-muted)]">
                        Query executed cleanly with 0 matching records.
                      </p>
                    ) : typeof rows[0] === "object" && rows[0] !== null ? (
                      (() => {
                        const records = rows as Record<string, unknown>[];
                        const columns = Object.keys(records[0]);
                        return (
                          <div className="overflow-x-auto rounded-[var(--r-input)] border border-[var(--hairline)]">
                            <table className="w-full text-[13px] text-left tabular-nums border-collapse">
                              <thead className="bg-[var(--surface-subtle)]/75 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)] border-b border-[var(--hairline)]">
                                <tr>
                                  {columns.map((col) => (
                                    <th
                                      key={col}
                                      scope="col"
                                      className={`h-9 px-3.5 ${MONEY_COLUMNS.has(col)
                                        ? "text-right"
                                        : ""
                                        }`}
                                    >
                                      {columnLabel(col)}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--hairline)]">
                                {records.map((row, i) => (
                                  <tr
                                    key={i}
                                    className="text-[var(--ink)] hover:bg-[var(--surface-subtle)]/50 transition-colors"
                                  >
                                    {columns.map((col) => (
                                      <td
                                        key={col}
                                        className={`py-2 px-3.5 ${MONEY_COLUMNS.has(col)
                                          ? "text-right"
                                          : ""
                                          }`}
                                      >
                                        {MONEY_COLUMNS.has(col) ? (
                                          <span className="font-mono font-semibold whitespace-nowrap text-[var(--ink)]">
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
                      <div className="flex flex-wrap gap-2">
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
                    <pre className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3.5 text-[12px] font-mono text-[var(--ink)] overflow-auto max-h-80">
                      {Object.keys(result.data as Record<string, unknown>)
                        .length === 0
                        ? "No shared hardware or director clusters found."
                        : JSON.stringify(result.data, null, 2)}
                    </pre>
                  )}
              </div>
            </div>
          ) : (
            <div
              className={`${PANEL} text-center py-12 px-4 space-y-2 text-[13px] text-[var(--ink-muted)]`}
            >
              <MessageSquareCode
                className="w-6 h-6 mx-auto text-[var(--violet)]"
                aria-hidden="true"
              />
              <p className="font-medium text-[var(--ink)]">
                Ready to query the active case graph
              </p>
              <p className="text-[12px]">
                Run a question or pick an example above to inspect graph matches
                and test write-protection guardrails.
              </p>
            </div>
          )}
        </div>

        {/* Right Sidebar: Matched Nodes & Query History */}
        <aside className="space-y-4" aria-label="Matched nodes and history">
          {local && !offline && caseId && <ColabPair key={caseId} caseId={caseId} onReady={setColabKey} />}
          <section className={`${PANEL} p-4 space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                Matched nodes
              </h3>
              {result?.accepted && result.highlight_nodes.length > 0 && (
                <span className="rounded-full bg-[var(--violet-tint)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--violet)]">
                  {result.highlight_nodes.length}
                </span>
              )}
            </div>
            {result?.accepted && result.highlight_nodes.length > 0 ? (
              <ul className="space-y-1.5">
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
              <p className="text-[12px] leading-relaxed text-[var(--ink-muted)]">
                Matched accounts from an accepted query appear here. Select one
                to highlight and inspect it in the Money-Flow Graph.
              </p>
            )}
          </section>

          <section className={`${PANEL} p-4 space-y-2.5`}>
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
              <History
                className="w-4 h-4 text-[var(--violet)]"
                aria-hidden="true"
              />
              <span>Query history</span>
            </h3>
            {history.length === 0 ? (
              <p className="text-[12px] text-[var(--ink-muted)]">
                No queries executed in this session yet.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--hairline)]">
                {history.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setQuery(item);
                        void execute(item);
                      }}
                      className="w-full text-left py-2 text-[12px] text-[var(--ink)] hover:text-[var(--violet)] truncate disabled:opacity-50 transition-colors"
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
