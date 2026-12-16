import { useState } from "react";
import { apiHttp } from "../../api/client";

type Draft = {
  author: string; report: string; text: string; digest: string;
  sources: {label:string; detail:string}[];
};

export function NarrativeReview({caseId}:{caseId:string}) {
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [checked, setChecked] = useState(false);
  const [username, setUsername] = useState("");
  const base = "/cases/" + encodeURIComponent(caseId);
  const button = "rounded-lg px-3 py-2 border border-[var(--hairline)] disabled:opacity-60 focus-visible:outline focus-visible:outline-2";
  async function action(kind:"load"|"accept"|"reject"|"grant"|"revoke") {
    setBusy(true);
    setMessage("");
    try {
      if (kind==="grant" || kind==="revoke") {
        await apiHttp.post(base+"/assignment", {username:username.trim(),grant:kind==="grant"});
        setMessage(kind==="grant" ? "Case access granted." : "Additional case access revoked.");
      } else if (kind==="load") {
        const {data} = await apiHttp.get<{draft:Draft|null}>(base+"/narrative");
        setDraft(data.draft ?? undefined);
        setChecked(false);
        if (!data.draft) setMessage("No pending narrative for this case.");
      } else if (draft) {
        await apiHttp.post(base+"/narrative", {digest:draft.digest,accept:kind==="accept"});
        setDraft(undefined);
        setMessage(kind==="accept" ? "Accepted. Sign a new evidence dossier or export a new case bundle to include it." : "Pending draft rejected.");
      }
    } catch {
      setMessage("Action failed. Check the investigator username or refresh the pending draft after a case change.");
    } finally { setBusy(false); }
  }
  return <section aria-label="Supervisor review" className="space-y-3 border-t border-[var(--hairline)] pt-3 text-sm">
    <h4 className="font-semibold">Supervisor review</h4>
    <button className={button} disabled={busy} onClick={()=>action("load")}>Load pending narrative</button>
    {draft && <article className="space-y-3 break-words">
      <strong>{draft.report} · {draft.author} · {draft.digest.slice(0,12)}</strong>
      <p className="whitespace-pre-wrap">{draft.text}</p>
      {draft.sources.map((row,i)=><p key={i}>[E{i+1}] {row.label} · {row.detail}</p>)}
      <label className="block"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I checked this draft against the evidence. Accepting replaces the narrative for future dossiers.</label>
      <button className={button} disabled={busy || !checked} onClick={()=>action("accept")}>Accept for dossier</button>
      <button className={button} disabled={busy} onClick={()=>action("reject")}>Reject draft</button>
    </article>}
    <details><summary className="cursor-pointer">Manage additional investigators</summary>
      <label className="block my-2">Investigator username <input className={button+" max-w-full bg-transparent"} value={username} onChange={e=>setUsername(e.target.value)}/></label>
      <button className={button} disabled={busy || !username.trim()} onClick={()=>action("grant")}>Grant case access</button>
      <button className={button} disabled={busy || !username.trim()} onClick={()=>action("revoke")}>Revoke case access</button>
    </details>
    <p role="status">{message}</p>
  </section>;
}
