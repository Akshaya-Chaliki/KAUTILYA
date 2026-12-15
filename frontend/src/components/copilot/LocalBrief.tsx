import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Cpu, Loader2, RefreshCw } from "lucide-react";
import { apiHttp } from "../../api/client";

const actions = {
  summary: "Case summary", trail: "Money trail", risk: "Risk factors",
  supervisor: "Supervisor brief", freeze: "Freeze rationale", legal: "Legal search",
};
type Task = keyof typeof actions;
type Metrics = { requests: number; generated: number; fallbacks: number; elapsed_ms: number };
type Status = { state: "ready" | "missing" | "offline"; metrics: Metrics };
export type BriefResult = {
  text: string; mode: "qwen" | "template" | "ledger"; elapsed_ms: number; reason: string;
  sources: {label: string; detail: string}[]; metrics: Metrics;
};
type Props = { caseId: string; accounts: string[]; targets: string[]; inspect: (id: string) => void };

export function LocalBrief({caseId, accounts, targets, inspect}: Props) {
  const [task, setTask] = useState<Task>("summary");
  const [selection, select] = useState("");
  const [question, ask] = useState("");
  const [result, show] = useState<BriefResult>();
  const [status, setStatus] = useState<Status>();
  const [statusError, setStatusError] = useState("");
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, update] = useState(0);
  const scoped = ["risk", "trail", "freeze"].includes(task);
  const choices = task === "freeze" ? targets : accounts;
  const account = scoped ? (choices.includes(selection) ? selection : choices[0] || "") : "";
  const stats = status?.metrics ?? result?.metrics;
  const field = "border border-[var(--hairline)] rounded-lg bg-[var(--surface)] px-3 py-2 text-sm";
  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setStatusError("");
    apiHttp.get<Status>("/copilot/local", {signal: controller.signal})
      .then(({data}) => {
        if (!["ready", "missing", "offline"].includes(data?.state)) throw new Error("Invalid status");
        if (!controller.signal.aborted) setStatus(data);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setStatus(undefined);
        const code = isAxiosError(err) ? err.response?.status : undefined;
        setStatusError(code === 404 ? "The running API is missing the Copilot route. Restart the Kautilya backend, then refresh this status."
          : code === 401 ? "Sign in again to check the model."
          : code === 403 ? "An investigator or supervisor account is required."
          : "Could not check Qwen. Check the Kautilya backend connection and refresh this status.");
      })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [refresh]);

  function reset() { show(undefined); setError(""); }
  async function run() {
    reset();
    setBusy(true);
    try {
      const response = await apiHttp.post<BriefResult>(
        "/cases/" + encodeURIComponent(caseId) + "/copilot/brief",
        {task, account, question: task === "legal" ? question.trim() : ""},
        {timeout: 195000}
      );
      show(response.data);
      update(v => v + 1);
    } catch (err) {
      const detail = isAxiosError(err) && err.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Could not load this brief. Check the API and retry.");
    } finally { setBusy(false); }
  }

  return <section className="mb-6 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" aria-label="Local case briefing">
    <header className="flex flex-wrap justify-between items-center gap-3">
      <div><h3 className="text-base font-semibold">Choose a report</h3>
        <p className="text-sm text-[var(--ink-muted)]">Review a local draft against its sources. No case decisions are changed.</p></div>
      <button className={field + " inline-flex items-center gap-2"} disabled={checking} onClick={() => update(v=>v+1)} title="Refresh local model status">
        <Cpu size={16}/> Qwen3 4B · {checking ? "Checking…" : status?.state === "ready" ? "Installed" : status?.state === "missing" ? "Model missing" : status ? "Offline" : "Check failed"} <RefreshCw size={13} className={checking ? "animate-spin" : ""}/>
      </button>
    </header>
    {statusError && <p role="alert" className="text-sm">{statusError}</p>}
    <div className="flex flex-wrap gap-2">
      {(Object.keys(actions) as Task[]).map(key => <button key={key} disabled={busy} aria-pressed={key === task}
        className={key === task ? "rounded-lg bg-teal-800 text-white px-3 py-2 text-sm" : field}
        onClick={()=>{reset();setTask(key);}}>{actions[key]}</button>)}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      {scoped && <select aria-label="Account" disabled={busy} className={field+" max-w-full"} value={account}
        onChange={e=>{reset();select(e.target.value);}}>
        {!choices.length && <option value="">No accounts available</option>}
        {choices.map(a=><option key={a} value={a}>{a}</option>)}
      </select>}
      {task === "legal" && <input className={field+" flex-1 min-w-0"} aria-label="Legal search phrase" maxLength={300}
        placeholder="Search verified passages, e.g. seizure" disabled={busy} value={question}
        onChange={e=>{reset();ask(e.target.value);}}/>}
      <button disabled={busy || (scoped && !account) || (task==="legal" && !question.trim())}
        onClick={run} className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold bg-teal-800 text-white disabled:opacity-60">
        {busy ? <><Loader2 size={15} className="animate-spin"/> Preparing brief…</> : "Generate brief"}
      </button>
      {account && <button className="text-sm underline" onClick={()=>inspect(account)}>Inspect account</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div aria-live="polite">
      {result && <article className="border-l-4 border-teal-600 pl-4 space-y-2 break-words">
        <strong>{result.mode==="qwen" ? "AI draft · Verify before use" : "Source-only view"} · {(result.elapsed_ms/1000).toFixed(1)} s</strong>
        {result.reason && <p>{result.reason}</p>}
        {result.mode==="qwen" && <p>{result.text}</p>}
        {!!result.sources.length && <details open={result.mode==="template"}>
          <summary className="cursor-pointer text-sm font-semibold">Check sources ({result.sources.length})</summary>
          {result.sources.map((row,i)=><p key={i} className="mt-2 text-sm whitespace-pre-wrap"><b>{row.label}</b> · {row.detail}</p>)}
        </details>}
      </article>}
    </div>
    {stats && <footer className="border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-muted)]">
      API process · {stats.requests} attempts · {stats.generated} AI drafts · {stats.fallbacks} source-only · {stats.requests ? (stats.elapsed_ms/stats.requests/1000).toFixed(1)+" s average" : "No timings yet"}
    </footer>}
  </section>;
}
