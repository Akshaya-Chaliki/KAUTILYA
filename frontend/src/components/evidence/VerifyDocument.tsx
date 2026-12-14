import React, { useRef, useState } from "react";
import { FileCheck2 } from "lucide-react";
import { apiHttp, extractApiError } from "../../api/client";

type Verdict = { valid: boolean; intact: boolean; trusted: boolean; summary: string; manifest_hash?: string };

export function VerifyDocument() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Verdict>();
  const lock = useRef(false);
  async function verify(file?: File) {
    if (!file || lock.current) return;
    setResult(undefined);
    setMessage("");
    const zip = /\.zip$/i.test(file.name);
    if ((!zip && !/\.pdf$/i.test(file.name)) || file.size > (zip ? 20 : 10) * 1024 ** 2) {
      setMessage("Choose a PDF up to 10 MiB or a ZIP up to 20 MiB.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const {data} = await apiHttp.post<Verdict>(zip ? "/reports/verify-bundle" : "/reports/verify", file,
        {headers: {"Content-Type": "application/octet-stream"}, timeout: 120000});
      setResult(data);
    } catch (e) { setMessage(extractApiError(e)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="rounded-md border border-[var(--hairline)] bg-[var(--surface)] p-4 space-y-2">
    <h3 className="font-semibold">Verify a document</h3>
    <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); void verify(e.dataTransfer.files[0]);}}
      className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-[var(--violet)] bg-[var(--violet-tint)] p-4 text-xs cursor-pointer focus-within:ring-2">
      <FileCheck2 size={20} aria-hidden="true"/>
      <span>{busy ? "Checking evidence…" : "Drop a signed PDF or case ZIP here, or choose a file"}</span>
      <input type="file" disabled={busy} accept=".pdf,.zip" className="sr-only"
        onChange={e=>{void verify(e.target.files?.[0]); e.target.value="";}}/>
    </label>
    <p className="text-xs text-[var(--ink-muted)]">Checked by your Kautilya server against its local signing certificate. PDF up to 10 MiB · ZIP up to 20 MiB.</p>
    {message && <p role="alert">{message}</p>}
    {result && <div role="status" className="break-words text-sm">
      <strong>{result.valid ? "Verification passed" : "Verification failed"}</strong>
      <p>Integrity {result.intact ? "confirmed" : "unconfirmed"} · Certificate {result.trusted ? "trusted locally" : "untrusted"}</p>
      <p>{result.summary}</p>
      {result.manifest_hash && <code className="break-all text-xs">Manifest SHA-256 {result.manifest_hash}</code>}
    </div>}
  </section>;
}
