import React, { useEffect, useState } from "react";
import { apiHttp, extractApiError } from "../../api/client";
import { formatINR } from "../../utils/format";
import { Building2 } from "lucide-react";

type Details = { bank: string; targets: Record<string, number>; request_id: string };
type Result = { decision: string; receipt: string; total: number };

type BankRow = {bank: string; pdf?: string; reply?: {
  decision: string; amounts: Record<string, number>; reason: string; timestamp: string; reference: string;
}};

export function BankReplies({ id }: {id: string}) {
  const [rows, setRows] = useState<BankRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const {data} = await apiHttp.get<BankRow[]>("/freeze-requests/" + encodeURIComponent(id) + "/bank-replies");
        if (active) {
          setRows(data);
          setError("");
          if (data.length && data.every(row => row.reply)) window.clearInterval(timer);
        }
      } catch (e) { if (active) setError(extractApiError(e)); }
    }
    const timer = window.setInterval(load, 15000);
    void load();
    return () => { active = false; window.clearInterval(timer); };
  }, [id]);
  return <section className="space-y-3 rounded-lg border border-[var(--hairline)] p-4 text-xs" aria-live="polite">
    <h3 className="font-semibold text-sm">Bank responses · {rows.filter(r=>r.reply).length} of {rows.length} received</h3>
    {!!rows.length && rows.every(r => r.reply?.decision === "Rejected") &&
      <p role="alert">All invited banks declined. No hold was recorded from these responses. Review the reasons before submitting another request.</p>}
    {error && <p role="alert">{error}</p>}
    {rows.map(({bank, reply, pdf}) => <article key={bank} className="border-t border-[var(--hairline)] pt-2 space-y-1">
      <strong>{bank} · {reply?.decision ?? "Awaiting response"}</strong>
      {reply && <>
        <p>{reply.reference} · {new Date(reply.timestamp).toLocaleString("en-IN")}</p>
        {Object.entries(reply.amounts).map(([account, n]) => <p key={account}>{account} · {formatINR(n)}</p>)}
        <p>{reply.reason}</p>
        {pdf && <button type="button" className="underline" onClick={()=>saveReceipt(pdf,bank)}>Download acknowledgment PDF</button>}
      </>}
    </article>)}
  </section>;
}

export function saveReceipt(base64: string, name: string) {
  const link = document.createElement("a");
  link.href = "data:application/pdf;base64," + base64;
  link.download = name + ".pdf";
  link.click();
}

export function BankPortal({ token }: {token: string}) {
  const [info, setInfo] = useState<Details>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [mode, setMode] = useState("Partial");
  useEffect(() => {
    apiHttp.post("/freeze-requests/bank/access", {token}).then(r => setInfo(r.data))
      .catch(e => setError(extractApiError(e)));
  }, [token]);
  const total = Object.values(amounts).reduce((n,v) => n + Number(v), 0);
  function choose(value: string) {
    setMode(value);
    setAmounts(Object.fromEntries(Object.entries(info!.targets).map(([id,n]) =>
      [id, value === "Full" ? String(n) : value === "Rejected" ? "0" : ""])));
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!info || busy) return;
    if (mode === "Partial" && (!total || total >= Object.values(info.targets).reduce((a,b)=>a+b,0))) {
      setError("For a partial hold, enter a positive total below the requested amount."); return;
    }
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await apiHttp.post("/freeze-requests/bank/respond", {
        token, reference: form.get("reference"), reason: form.get("reason"),
        amounts: Object.fromEntries(Object.entries(amounts).map(([id,n]) => [id, Number(n)]))
      });
      setResult(response.data);
    } catch (e) { setError(extractApiError(e)); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen bg-slate-100 text-slate-900 px-4 py-10 overflow-auto">
    <section className="mx-auto max-w-2xl rounded-xl bg-white shadow-lg overflow-hidden">
      <header className="bg-slate-900 text-white p-6">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-teal-200"><Building2 size={18}/> Kautilya / Bank simulation</div>
        <h1 className="text-2xl font-semibold mt-4">{info?.bank || "Bank acknowledgment"}</h1>
        <p className="text-xs mt-2 break-all">{info?.request_id}</p>
      </header>
      <div className="p-6 space-y-4">
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {result ? <div className="space-y-4"><h2 className="text-xl font-semibold">Response received · {result.decision}</h2>
          <p>{formatINR(result.total)} reported for supervisor review.</p>
          <button className="k-btn-primary" onClick={()=>saveReceipt(result.receipt,"Bank-response")}>Download acknowledgment PDF</button></div>
        : info ? <form onSubmit={submit} className="space-y-5">
          <p>Compare the signed request with the simulated account balances. This link accepts one response. No funds will move.</p>
          <div className="flex gap-2">{["Full","Partial","Rejected"].map(x =>
            <button type="button" key={x} aria-pressed={mode===x} onClick={()=>choose(x)}
              className={"rounded-md px-4 py-2 border " + (mode===x ? "bg-teal-800 text-white" : "bg-white")}>{x}</button>)}</div>
          {Object.entries(info.targets).map(([id,n]) => <label key={id} className="flex flex-wrap justify-between gap-2 border-b pb-3">
            <span>{id}<small className="block">Requested {formatINR(n)}</small></span>
            <input className="border rounded p-2 w-40" type="number" min="0" max={n} step="1" required placeholder="Held INR"
              readOnly={mode!=="Partial"} value={amounts[id] ?? ""} onChange={e=>setAmounts({...amounts,[id]:e.target.value})}/></label>)}
          <label className="block">Bank reference<input name="reference" required pattern="[A-Za-z0-9_]{3,60}" placeholder="BNB_2026_001" className="block border p-2 rounded w-full"/></label>
          <label className="block">Reason {mode==="Full" && "(optional)"}<textarea name="reason" required={mode!=="Full"} maxLength={300} className="block border p-2 rounded w-full"/></label>
          <button disabled={busy} className="k-btn-primary w-full">{busy ? "Submitting…" : "Submit response · " + formatINR(total)}</button>
        </form> : !error && "Checking bank invitation…"}
      </div>
    </section>
  </main>;
}
