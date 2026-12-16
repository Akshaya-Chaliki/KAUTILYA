import {useEffect, useState} from "react";
import {apiHttp} from "../../api/client";
import {isAxiosError} from "axios";

type Pair = {key: string; cell: string};
type Status = {state: "waiting" | "connected" | "closed" | "error"; gpu?: string; reason?:string};

export function ColabPair({caseId, onReady}: {caseId: string; onReady: (key: string) => void}) {
  const [pair, setPair] = useState<Pair>();
  const [gpu, setGpu] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = "/cases/" + encodeURIComponent(caseId) + "/copilot/colab/";
  const button = "rounded-lg border border-[var(--hairline)] px-3 py-2 text-sm font-medium";
  useEffect(() => {
    if (!pair) return;
    let active = true;
    let timer: number;
    async function poll() {
      if (!pair) return;
      try {
        const {data} = await apiHttp.post<Status>(base+"status", {}, {headers: {"X-Colab-Key":pair.key}});
        if (!active) return;
        const ready = data.state === "connected";
        setGpu(ready ? data.gpu || "GPU" : "");
        onReady(ready ? pair.key : "");
        if (data.state === "closed" || data.state === "error") {
          setPair(undefined);
          setMessage(data.reason==="engine" ? "Qwen stopped in Colab. Local mode is active. Restart the notebook session, reload the model and create a new code." :
            data.state === "error" ? "Relay unavailable. Using local mode. Reconnect or use manual transfer." : "Session ended. Create a new code to reconnect.");
          return;
        }
      } catch {
        if (!active) return;
        setGpu("");
        onReady("");
      }
      if (active) timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [base, pair, onReady]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (pair) {
        onReady("");
        setGpu("");
        setPair(undefined);
        await apiHttp.post(base+"disconnect", {}, {headers: {"X-Colab-Key":pair.key}});
      } else {
        const {data} = await apiHttp.post<Pair>(base+"relay", {});
        setPair(data);
      }
    } catch {
      setMessage(pair ? "Using local mode. Stop the notebook cell to close the connection." :
        "Pairing unavailable. Load the built-in demo case and check the API.");
    } finally { setBusy(false); }
  }
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(label+" copied.");
    } catch { setMessage("Allow clipboard access on localhost and retry."); }
  }
  return <details className="rounded-xl border border-[var(--hairline)] px-4 py-3 text-sm text-[var(--ink)]">
    <summary className="cursor-pointer font-semibold">{gpu ? "Colab connected · "+gpu : pair ? "Waiting for Colab · Local fallback" : "Connect Colab · Demo only"}</summary>
    <p className="my-3 text-[var(--ink-muted)]">Pair once for 15 minutes of automatic answers from Qwen3 32B. Creating a code connects to ntfy.sh, which can see IP addresses, timing and message sizes. Questions and selected records are encrypted until they reach Colab. Use fictional data only.</p>
    <div className="flex flex-wrap gap-2">
      <button className={button} disabled={busy} onClick={toggle}>{pair ? "Disconnect" : "Create pairing code"}</button>
      {pair && !gpu && <>
        <button className={button} onClick={()=>copy(pair.cell,"Cell")}>1. Copy notebook cell</button>
        <button className={button} onClick={()=>copy(pair.key,"Code")}>2. Copy private code</button>
      </>}
    </div>
    {pair && !gpu && <p className="mt-2">Run the copied cell below your loaded model in Colab. Paste the private code into the hidden prompt once. Keep the cell running and wait for “Colab connected”.</p>}
    {gpu && <p className="mt-2">Ask a case question or generate a brief. Exact sender queries still use the ledger.</p>}
    {message && <p role="status" className="mt-2">{message}</p>}
    {!gpu && <ManualTransfer caseId={caseId}/>}
  </details>;
}

function ManualTransfer({caseId}: {caseId: string}) {
  const [question, setQuestion] = useState("What is the reported loss and how much is potentially recoverable?");
  const [cell, setCell] = useState("");
  const [reply, setReply] = useState("");
  const [answer, setAnswer] = useState<{text:string; sources:{label:string;detail:string}[]}>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function transfer(importing: boolean) {
    setBusy(true);
    setNotice("");
    setAnswer(undefined);
    try {
      const {data} = await apiHttp.post("/cases/"+encodeURIComponent(caseId)+"/copilot/manual",
        {question, reply: importing ? reply.trim() : ""});
      if (importing) setAnswer(data);
      else setCell(data.cell);
    } catch (err) {
      const detail = isAxiosError(err) && err.response?.data?.detail;
      setNotice(typeof detail === "string" ? detail : "Check the API and try again.");
    } finally {setBusy(false);}
  }
  const field = "block w-full border border-[var(--hairline)] bg-[var(--surface)] rounded-lg p-2";
  return <details className="mt-4 border-t border-[var(--hairline)] pt-3">
    <summary className="cursor-pointer font-semibold">Manual transfer</summary>
    <div className="mt-2 space-y-3">
      <p>Use this when Colab cannot reach the laptop. No pairing code needed. Use only fictional data.</p>
      <label className="block">Demo question
        <textarea className={field} disabled={busy} maxLength={600} value={question} onChange={e=>{
          setQuestion(e.target.value); setCell(""); setReply(""); setAnswer(undefined); setNotice("");
        }}/>
      </label>
      <button className="btn-glass-primary px-3 py-2" disabled={busy || !question.trim()} onClick={()=>transfer(false)}>Prepare notebook cell</button>
      {cell && <>
        <textarea className={field} readOnly aria-label="Prepared notebook cell" value={cell} onFocus={e=>e.target.select()}/>
        <button className="underline" onClick={async()=>{
          try {await navigator.clipboard.writeText(cell);setNotice("Cell copied.");}
          catch {setNotice("Select the prepared cell and press Ctrl+C.");}
        }}>Copy prepared cell</button>
        <p>Run this in a new Colab cell below your loaded model. Copy the JSON output line here.</p>
        <textarea className={field} aria-label="Colab JSON output" disabled={busy} maxLength={10000} value={reply}
          onChange={e=>{setReply(e.target.value);setAnswer(undefined);setNotice("");}}/>
        <button className="btn-glass-primary px-3 py-2" disabled={busy || !reply.trim()} onClick={()=>transfer(true)}>Check answer</button>
      </>}
      {notice && <p role="status">{notice}</p>}
      {answer && <article className="space-y-2 break-words">
        <b>Manual import · Review before use</b><p>{answer.text}</p>
        {answer.sources.map((s,i)=><p key={i}><strong>{s.label}</strong> · {s.detail}</p>)}
      </article>}
    </div>
  </details>;
}
