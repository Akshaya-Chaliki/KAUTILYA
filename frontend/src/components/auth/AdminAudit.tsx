import { useEffect, useState } from "react";
import { LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { fetchAccessPage, extractApiError, type AccessPage } from "../../api/client";

const filters = [
  ["all", "All activity"], ["changes", "Successful writes"], ["denied", "Access denied"],
  ["limited", "Rate limited"], ["errors", "All errors"],
];

export function AdminAudit({ name, onLogout }: { name: string; onLogout: () => void }) {
  const [outcome, setOutcome] = useState("all");
  const [history, setHistory] = useState<number[]>([]);
  const [page, setPage] = useState<AccessPage>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const before = history[history.length - 1];

  useEffect(() => {
    let active = true;
    setPage(undefined);
    setError("");
    fetchAccessPage(outcome, before).then(data => {
      if (active) setPage(data);
    }).catch(err => {
      if (active) setError(extractApiError(err));
    });
    return () => { active = false; };
  }, [outcome, before, refresh]);

  const button = "inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--hairline)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-40";
  return (
    <main className="min-h-screen bg-[var(--paper)] px-4 py-6 text-[var(--ink)] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold"><ShieldCheck aria-hidden="true" /> Kautilya · <span data-testid="signed-in-role-badge" className="capitalize">admin</span></div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {name}<button onClick={onLogout} className={button}><LogOut size={16} />Sign out</button>
          </div>
        </header>
        <section className="space-y-2">
          <h1 className="text-2xl font-semibold">Access audit</h1>
          <p className="text-sm text-[var(--ink-muted)]">Review officer activity and blocked requests. Times are local. Matching references identify the same resource.</p>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">Show
            <select className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-2"
              value={outcome} onChange={e => { setOutcome(e.target.value); setHistory([]); }}>
              {filters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button className={button} onClick={() => { setHistory([]); setRefresh(v => v + 1); }}>
            <RefreshCw size={16} />Refresh
          </button>
        </div>
        {error ? <p role="alert">{error}</p> : !page ? <p role="status">Loading activity…</p> :
          !page.events.length ? <p role="status">No matching activity.</p> :
          <ol aria-label="Access events" className="divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
            {page.events.map(event => (
              <li key={event.id} className="grid gap-2 p-4 text-sm md:grid-cols-[11rem_10rem_1fr_auto] md:items-center">
                <time dateTime={event.occurred_at} className="text-xs tabular-nums">{new Date(event.occurred_at).toLocaleString()}</time>
                <div className="break-all font-semibold">{event.actor}<div className="text-xs font-normal text-[var(--ink-muted)]">{event.role}</div></div>
                <div className="break-all"><code>{event.action}</code>
                  {event.resource && <div className="text-xs text-[var(--ink-muted)]">{event.resource}</div>}
                </div>
                <span className={"w-fit rounded-md border px-2 py-1 text-xs font-semibold " +
                  (event.status >= 400 ? "text-[var(--critical-text)]" : "text-[var(--verified-text)]")}>
                  {event.status} · {event.status === 429 ? "Rate limited" : [401,403].includes(event.status) ? "Denied" : event.status >= 400 ? "Error" : "Allowed"}
                </span>
              </li>
            ))}
          </ol>}
        <nav aria-label="Audit pages" className="flex justify-between">
          <button className={button} disabled={!history.length} onClick={() => setHistory(h => h.slice(0, -1))}>Newer</button>
          <button className={button} disabled={!page?.before} onClick={() => {
            if (page?.before) setHistory(h => [...h, page.before!]);
          }}>Older</button>
        </nav>
      </div>
    </main>
  );
}
