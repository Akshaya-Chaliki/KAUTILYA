import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Cpu, Loader2, RefreshCw } from "lucide-react";
import { apiHttp } from "../../api/client";
import { NarrativeReview } from "./NarrativeReview";

const actions = {
  summary: "Case summary", complaint: "Complaint extraction", trail: "Money trail", risk: "Risk factors",
  freeze: "Freeze rationale", supervisor: "Supervisor brief", legal: "Legal search",
  bank: "Bank responses", nexus: "Cross-case links", report: "Report drafts",
};
type Task = keyof typeof actions;
type Metrics = { requests: number; generated: number; fallbacks: number; elapsed_ms: number };
type Status = { state: "ready" | "missing" | "offline"; metrics: Metrics };
export type BriefResult = {
  text: string; mode: "qwen" | "template" | "ledger" | "colab"; elapsed_ms: number; reason: string;
  remote_fallback?: boolean;
  performance?: {gpu?:string; tokens?:number; tps?:number; seconds?: number};
  sections?: {source:number; text:string}[];
  warning?: string;
  review_digest?: string;
  sources: {label: string; detail: string; account?:string}[]; metrics: Metrics;
};
type Props = { offline?: boolean; caseId: string; accounts: string[]; targets: string[]; inspect: (id: string) => void; colabKey?: string; supervisor?:boolean };

export function providerLabel(r: BriefResult) {
  if (r.mode === "ledger") return "Ledger answer";
  const p = r.performance;
  if (r.mode === "colab") return `Colab · Qwen3 32B · ${p?.gpu} · ${p?.seconds}s generation · ${p?.tokens} tokens · ${p?.tps ?? "—"} tokens/s`;
  return (r.remote_fallback ? "Colab fallback · " : "") + (r.mode === "qwen" ? "Local Qwen3 4B" : "Source-only view");
}

export function Findings({result, inspect}: {result:BriefResult; inspect:(id:string)=>void}) {
  return <>
    {result.warning && <p role="status">{result.warning}</p>}
    {result.sections?.length ? <>
      <p className="text-xs text-[var(--ink-muted)]">Source IDs and figures screened · Verify interpretations before use</p>
      {result.sections.map(({source,text},i)=>{
        const row = result.sources[source-1];
        return <section key={i} className="space-y-1 border-b border-[var(--hairline)] py-3">
          <p className="leading-6">{text}</p>
          {row && <details><summary className="cursor-pointer text-sm font-semibold underline underline-offset-4">E{source} · {row.label}</summary>
            <p className="my-2 whitespace-pre-wrap">{row.detail}</p>
            {row.account && <button className="underline" onClick={()=>inspect(row.account!)}>Inspect {row.account} in graph</button>}
          </details>}
        </section>;
      })}
    </> : result.mode!=="template" && <p className="leading-6 whitespace-pre-wrap">{result.text}</p>}
    {!!result.sources.length && <details open={result.mode==="template" || result.sources[0]?.label==="Fraud description"}>
      <summary className="cursor-pointer text-sm font-semibold">Check sources ({result.sources.length})</summary>
      {result.sources.map((row,i)=><p key={i} className="mt-2 text-sm whitespace-pre-wrap"><b>E{i+1} · {row.label}</b> · {row.detail}</p>)}
    </details>}
  </>;
}

export function LocalBrief({offline, caseId, accounts, targets, inspect, colabKey, supervisor}: Props) {
  const [submit, setSubmit] = useState(false);
  const [complaint, setComplaint] = useState("");
  const [report, setReport] = useState("investigation");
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
        {task, account, question: task === "legal" ? question.trim() : "", ...(colabKey && {colab_key: colabKey}),
          ...(task==="complaint" && {complaint}), ...(task==="report" && {report,submit_review:submit && !supervisor})},
        {timeout: 430000}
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
        <p className="text-sm text-[var(--ink-muted)]">Review the draft against its sources. No case decisions are changed.</p></div>
      <button className={field + " inline-flex items-center gap-2"} disabled={checking} onClick={() => update(v=>v+1)} title="Refresh local model status">
        <Cpu size={16}/> Qwen3 4B · {checking ? "Checking…" : status?.state === "ready" ? "Installed" : status?.state === "missing" ? "Model missing" : status ? "Offline" : "Check failed"} <RefreshCw size={13} className={checking ? "animate-spin" : ""}/>
      </button>
    </header>
    {statusError && <p role="alert" className="text-sm">{statusError}</p>}
    <div className="flex flex-wrap gap-2">
      {(Object.keys(actions) as Task[]).filter(key => !offline || key !== "complaint").map((key,i) => <button key={key} disabled={busy} aria-pressed={key === task}
        className={key === task ? "rounded-lg bg-teal-800 text-white px-3 py-2 text-sm" : field}
        onClick={()=>{reset();setSubmit(false);setTask(key);}}><span aria-hidden="true" className="mr-2 opacity-75">{String(i+1).padStart(2,"0")}</span>{actions[key]}</button>)}
    </div>
    {task==="complaint" && <div className="space-y-2">
      <p>Connect Colab first. Use a fictional complaint only. Check extracted phrases against the original before entering case details.</p>
      <textarea aria-label="Fictional complaint" className={field+" w-full"} rows={5} disabled={busy} maxLength={2400}
        value={complaint} onChange={e=>{reset();setComplaint(e.target.value);}}/>
    </div>}
    {task==="bank" && <p>Compare requests with recorded acknowledgments. Where no dispatched request is available, only candidate estimates and case hold records are shown.</p>}
    {task==="nexus" && <p>Review the bridge count from your latest Nexus preset scan. This comparison is separate from the open case.</p>}
    {task==="report" && <label>Draft for review <select aria-label="Report type" className={field} disabled={busy} value={report}
      onChange={e=>{reset();setReport(e.target.value);}}>
      {["investigation","money trail","freeze request","executive summary","evidence index","bank response"].map(name=><option key={name}>{name}</option>)}
    </select></label>}
    {task==="report" && !supervisor && report!=="bank response" && <label className="block text-sm">
      <input type="checkbox" disabled={busy} checked={submit} onChange={e=>setSubmit(e.target.checked)}/> Send the generated AI draft to the supervisor for 15 minutes. This replaces any pending draft.</label>}
    {supervisor && <NarrativeReview caseId={caseId}/>}
    <div className="flex flex-wrap items-center gap-3">
      {scoped && <select aria-label="Account" disabled={busy} className={field+" max-w-full"} value={account}
        onChange={e=>{reset();select(e.target.value);}}>
        {!choices.length && <option value="">No accounts available</option>}
        {choices.map(a=><option key={a} value={a}>{a}</option>)}
      </select>}
      {task === "legal" && <input className={field+" flex-1 min-w-0"} aria-label="Legal search phrase" maxLength={300}
        placeholder="Search verified passages, e.g. seizure" disabled={busy} value={question}
        onChange={e=>{reset();ask(e.target.value);}}/>}
      <button disabled={busy || (scoped && !account) || (task==="legal" && !question.trim()) || (task==="complaint" && (!complaint.trim() || !colabKey))}
        onClick={run} className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold bg-teal-800 text-white disabled:opacity-60">
        {busy ? <><Loader2 size={15} className="animate-spin"/> Preparing brief…</> : "Generate brief"}
      </button>
      {account && <button className="text-sm underline" onClick={()=>inspect(account)}>Inspect account</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div aria-live="polite">
      {result && <article className="border-l-4 border-teal-600 pl-4 space-y-2 break-words">
        <strong>{providerLabel(result)} · {(result.elapsed_ms/1000).toFixed(1)} s total</strong>
        {result.reason && <p>{result.reason}</p>}
        {result.review_digest && <p role="status">Pending supervisor review · {result.review_digest.slice(0,12)}<br/>Case ID for supervisor · <code className="select-all">{caseId}</code></p>}
        <Findings result={result} inspect={inspect}/>
        {task==="report" && result.mode!=="template" && <a className="inline-block underline" download={report+"-draft.txt"}
          href={"data:text/plain;charset=utf-8,"+encodeURIComponent(["UNSIGNED DRAFT FOR REVIEW",caseId,report,result.text,...result.sources.map((r,i)=>"[E"+(i+1)+"] "+r.label+" · "+r.detail)].join("\n\n"))}>Download unsigned draft with sources</a>}
      </article>}
    </div>
    {stats && <footer className="border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-muted)]">
      API process · {stats.requests} attempts · {stats.generated} AI drafts · {stats.fallbacks} source-only · {stats.requests ? (stats.elapsed_ms/stats.requests/1000).toFixed(1)+" s average" : "No timings yet"}
    </footer>}
  </section>;
}
