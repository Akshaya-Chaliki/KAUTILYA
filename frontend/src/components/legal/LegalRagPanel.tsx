import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FilePlus2,
  Info,
  Loader2,
  Search,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { addLegalCitationToDossier, extractApiError } from "../../api/client";
import type {
  AlertItem,
  DossierCitationItem,
  LegalCitation,
  LegalRagResponse,
  Role,
} from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { copyText } from "../../utils/Clipboard.ts";
import { maskAccountId } from "../../utils/rbac";
import { HashChip, RiskPill } from "../forensic/primitives";
import { emitToast } from "../common/Toast";
import { Dialog, DrawerContent } from "../ui";

interface LegalRagPanelProps {
  caseId?: string;
  legalRag: LegalRagResponse | null;
  alerts: AlertItem[];
  loading: boolean;
  role: Role;
  onFetchForAccount: (accountId: string) => Promise<void>;
  onSearchQuery: (query: string) => Promise<void>;
  onReviewDossier?: () => void;
  onAuditUpdated?: () => Promise<void>;
}

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)]";

function getMatchStrength(score: number): { label: string; cls: string } {
  if (score >= 0.35) {
    return { label: "Strong match", cls: "bg-[var(--safe-soft)] text-[var(--safe-text)]" };
  }
  if (score >= 0.18) {
    return { label: "Moderate match", cls: "bg-[var(--info-soft)] text-[var(--info-text)]" };
  }
  return { label: "Partial match", cls: "bg-[var(--surface-muted)] text-[var(--text-secondary)]" };
}

function highlightTerms(text: string, terms: string[]): React.ReactNode {
  if (!terms.length) return text;
  const escaped = terms
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return text;
  const re = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  const parts = text.split(re);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return (
        <mark
          key={i}
          className="bg-[var(--selected)] text-[var(--text)] px-0.5 rounded-[3px] font-medium"
        >
          {part}
        </mark>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function splitClauses(text: string): string[] {
  return text
    .split(/\n+/)
    .map((ln) => ln.trim())
    .filter(Boolean);
}

function traceSignalForHit(
  hit: LegalCitation,
  alert: AlertItem | undefined
): string | null {
  if (!alert || !hit.matched_terms?.length) return null;
  const terms = hit.matched_terms.map((t) => t.toLowerCase());
  for (const r of alert.rules) {
    const hay = `${r.name} ${r.reason}`.toLowerCase();
    if (terms.some((t) => hay.includes(t))) {
      return r.name.replace(/_/g, " ");
    }
  }
  return null;
}

const Tag: React.FC<{ className: string; children: React.ReactNode }> = ({
  className,
  children,
}) => (
  <span className={`text-meta font-medium px-1.5 py-0.5 rounded ${className}`}>
    {children}
  </span>
);

export const LegalRagPanel: React.FC<LegalRagPanelProps> = ({
  caseId,
  legalRag,
  alerts,
  loading,
  role,
  onFetchForAccount,
  onSearchQuery,
  onReviewDossier,
  onAuditUpdated,
}) => {
  const [selectedAcct, setSelectedAcct] = useState<string>(
    legalRag?.account_id ?? alerts[0]?.account_id ?? ""
  );
  const [customQuery, setCustomQuery] = useState("");
  const [actFilter, setActFilter] = useState<string>("all");
  const [selectedChunkId, setSelectedChunkId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showExplain, setShowExplain] = useState(false);
  const [savedCitations, setSavedCitations] = useState<DossierCitationItem[]>(
    legalRag?.saved_citations ?? []
  );
  const [addingId, setAddingId] = useState<string | null>(null);
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (legalRag?.saved_citations) {
      setSavedCitations(legalRag.saved_citations);
    }
  }, [legalRag?.saved_citations]);

  useEffect(() => {
    if (!selectedAcct && alerts[0]?.account_id) {
      setSelectedAcct(alerts[0].account_id);
    }
  }, [alerts, selectedAcct]);

  const activeAlert = useMemo(
    () => alerts.find((a) => a.account_id === selectedAcct) ?? alerts[0],
    [alerts, selectedAcct]
  );

  const filteredCitations = useMemo(() => {
    const list = legalRag?.citations ?? [];
    if (actFilter === "all") return list;
    return list.filter((c) => c.document === actFilter);
  }, [legalRag?.citations, actFilter]);

  const selectedCitation = useMemo(() => {
    if (!filteredCitations.length) return null;
    return (
      filteredCitations.find((c) => c.chunk_id === selectedChunkId) ??
      filteredCitations[0]
    );
  }, [filteredCitations, selectedChunkId]);

  const indexedActs = useMemo(() => {
    if (legalRag?.indexed_acts?.length) return legalRag.indexed_acts;
    const seen = new Map<string, { document: string; act: string; chunk_count: number }>();
    for (const c of legalRag?.citations ?? []) {
      const entry = seen.get(c.document) ?? {
        document: c.document,
        act: c.act || c.document,
        chunk_count: 0,
      };
      entry.chunk_count += 1;
      seen.set(c.document, entry);
    }
    return Array.from(seen.values());
  }, [legalRag]);

  const handleAccountSelect = async (aid: string) => {
    setSelectedAcct(aid);
    setActFilter("all");
    setErrorMsg(null);
    try {
      await onFetchForAccount(aid);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim()) return;
    setActFilter("all");
    setErrorMsg(null);
    try {
      await onSearchQuery(customQuery.trim());
    } catch (err) {
      setErrorMsg(extractApiError(err));
    }
  };

  const handleCopyCitation = async (c: LegalCitation) => {
    const title = `${c.act || c.document}${c.section_number ? `, Section ${c.section_number}` : ""} — ${c.heading || c.section}`;
    const text = `${title}\n${c.text}\nSource: ${c.source_file || c.document} (${c.amended_up_to || "As on file"}) · SHA-256: ${c.sha256 || c.chunk_id}`;
    if (!(await copyText(text))) {
      emitToast({ title: "Could not copy citation", detail: title, tone: "info" });
      return;
    }
    setCopiedCitation(true);
    emitToast({ title: "Citation copied", detail: title, tone: "info" });
    window.setTimeout(() => setCopiedCitation(false), 1500);
  };

  const handleAddToDossier = async (c: LegalCitation) => {
    if (!caseId) return;
    setAddingId(c.chunk_id);
    setErrorMsg(null);
    try {
      const saved = await addLegalCitationToDossier(caseId, {
        chunk_id: c.chunk_id,
        account_id: activeAlert?.account_id ?? null,
        query_used: legalRag?.query_used ?? "",
      });
      setSavedCitations((prev) =>
        prev.some((x) => x.chunk_id === saved.chunk_id) ? prev : [...prev, saved]
      );
      emitToast({
        title: "Citation recorded in audit chain",
        detail: `${saved.act || saved.document} §${saved.section_number || saved.section} · Block #${saved.audit_block_index}`,
        tone: "success",
      });
      await onAuditUpdated?.();
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setAddingId(null);
    }
  };

  // Arrow keys move both the selection and the keyboard focus. Moving focus is
  // what lets a second Arrow press continue from the new row.
  const moveTo = (idx: number) => {
    const target = filteredCitations[idx];
    if (!target) return;
    setSelectedChunkId(target.chunk_id);
    optionRefs.current[idx]?.focus();
  };

  const handleListKeyDown = (
    e: React.KeyboardEvent,
    idx: number,
    chunkId: string
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveTo(Math.min(filteredCitations.length - 1, idx + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveTo(Math.max(0, idx - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      setSelectedChunkId(chunkId);
      if (window.innerWidth < 1440) setDrawerOpen(true);
    }
  };

  const renderReader = () => {
    if (!selectedCitation) {
      return (
        <div className="p-6 text-center space-y-2">
          <BookOpen className="w-6 h-6 mx-auto text-[var(--text-secondary)]" aria-hidden="true" />
          <p className="text-body font-medium text-[var(--text)]">
            No provision selected
          </p>
          <p className="text-body text-[var(--text-secondary)]">
            Select a matched provision to read its full clauses and record it in
            the case dossier.
          </p>
        </div>
      );
    }

    const clauses = splitClauses(selectedCitation.text);
    const isSaved = savedCitations.some(
      (s) => s.chunk_id === selectedCitation.chunk_id
    );
    const canAdd = role !== "viewer" && Boolean(caseId);

    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="p-4 border-b border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label font-medium text-[var(--link)]">
              {selectedCitation.act || selectedCitation.document}
            </span>
            <span className="text-label text-[var(--text-secondary)]">
              Rank {selectedCitation.rank}
            </span>
          </div>
          <h2 className="text-section font-semibold text-[var(--text)] leading-snug">
            {selectedCitation.section_number
              ? `Section ${selectedCitation.section_number} · ${selectedCitation.heading || selectedCitation.section}`
              : selectedCitation.heading || selectedCitation.section}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-[var(--text-secondary)]">
            <span>
              Source{" "}
              <code className="font-mono text-[var(--text)]">
                {selectedCitation.source_file || `${selectedCitation.document}.txt`}
              </code>
            </span>
            {selectedCitation.amended_up_to && (
              <span>{selectedCitation.amended_up_to}</span>
            )}
          </div>
          {selectedCitation.sha256 && (
            <HashChip hash={selectedCitation.sha256} label="SHA-256" />
          )}
          <div className="rounded-md border border-[var(--hairline)] bg-[var(--surface-subtle)] p-2 text-[11px] text-[var(--ink-muted)]">
            <strong>{selectedCitation.is_verbatim ? "Verbatim extract" : "Reference extract / summary"}</strong>
            <span> · {selectedCitation.reviewer_status || "Source review pending"}</span>
            <p>{selectedCitation.verification_warning || "Verify the official text, date and applicability before including this reference in an order."}</p>
            {selectedCitation.source_url && <a href={selectedCitation.source_url} target="_blank" rel="noopener noreferrer" className="underline text-[var(--violet)]">Open source reference</a>}
          </div>
        </div>

        <div className="p-4 flex-1 overflow-y-auto">
          <div className="max-w-[70ch] space-y-3 text-[15px] leading-[1.65] text-[var(--text)]">
            {clauses.map((clause, idx) => (
              <p key={idx}>
                {highlightTerms(clause, selectedCitation.matched_terms ?? [])}
              </p>
            ))}
          </div>
        </div>

        <div className="border-t border-[var(--border)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-label text-[var(--text-secondary)]">
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Retrieved text for officer review. Not legal advice.</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCitation(selectedCitation)}
              className="k-btn-secondary px-3 text-label"
            >
              {copiedCitation ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--safe)]" />
                  <span>Copied citation</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy citation</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="add-to-dossier-btn"
              disabled={!canAdd || isSaved || addingId === selectedCitation.chunk_id}
              onClick={() => void handleAddToDossier(selectedCitation)}
              className="k-btn-primary px-3 text-label"
            >
              {addingId === selectedCitation.chunk_id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSaved ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <FilePlus2 className="w-3.5 h-3.5" />
              )}
              <span>
                {role === "viewer"
                  ? "Investigator+ required"
                  : isSaved
                    ? "Added to dossier"
                    : "Add to case dossier"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const actChip = (active: boolean) =>
    `px-2.5 h-7 rounded text-label font-medium ${active
      ? "bg-[var(--selected)] text-[var(--link)]"
      : "text-[var(--text-secondary)] hover:text-[var(--text)]"
    }`;

  return (
    <section aria-label="Legal RAG statute citations" className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <h2 className="text-title font-semibold text-[var(--text)]">
            Legal RAG Citations
          </h2>
          <p className="text-body text-[var(--text-secondary)]">
            Inspect offline-indexed Indian statutory provisions for flagged
            accounts. Officers select and record citations manually into the
            case dossier.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            Offline
          </span>
          <span data-testid="legal-chunks-count">
            {legalRag?.total_chunks_indexed ?? 0} chunks indexed
          </span>
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3 py-2 text-body text-[var(--critical-text)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] min-[1440px]:grid-cols-[280px_minmax(0,1fr)_420px] gap-4 items-start">
        <aside aria-label="Case evidence and search" className={`${PANEL} p-4 space-y-4`}>
          <h3 className="text-section font-semibold text-[var(--text)]">
            Case evidence
          </h3>

          <div className="space-y-1.5">
            <label
              htmlFor="legal-account-select"
              className="block text-label font-medium text-[var(--text)]"
            >
              Flagged account
            </label>
            <select
              id="legal-account-select"
              value={selectedAcct}
              onChange={(e) => void handleAccountSelect(e.target.value)}
              className="w-full"
            >
              {alerts.map((a) => {
                const disp = getEntityDisplay(a.account_id, role);
                return (
                  <option key={a.account_id} value={a.account_id}>
                    {disp.displayName} ({maskAccountId(a.account_id, role)}) ·{" "}
                    {a.role} · {a.risk_score.toFixed(1)}
                  </option>
                );
              })}
            </select>
          </div>

          {activeAlert && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label font-medium text-[var(--text-secondary)]">
                  Triggered signals
                </span>
                <RiskPill score={activeAlert.risk_score} />
              </div>

              <ul className="divide-y divide-[var(--border)]">
                {activeAlert.rules.map((r) => (
                  <li key={r.name} className="py-1.5 space-y-0.5">
                    <div className="text-label font-semibold text-[var(--text)]">
                      {r.name.replace(/_/g, " ")}
                    </div>
                    <div className="text-label text-[var(--text-secondary)] leading-snug">
                      {r.reason}
                    </div>
                  </li>
                ))}
                {activeAlert.shap_reasons.slice(0, 3).map((s) => (
                  <li
                    key={s.feature}
                    className="py-1.5 flex items-center justify-between gap-2 text-label"
                  >
                    <span className="font-mono text-[var(--text-secondary)] truncate">
                      {s.feature}
                    </span>
                    <span className="font-semibold text-[var(--text)] shrink-0 tabular-nums">
                      {typeof s.value === "number" ? s.value.toFixed(2) : String(s.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSearch(e)}
            className="space-y-2 pt-3 border-t border-[var(--border)]"
          >
            <label
              htmlFor="legal-custom-query"
              className="block text-label font-medium text-[var(--text)]"
            >
              Direct statute search
            </label>
            <input
              id="legal-custom-query"
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              placeholder="e.g. provisional attachment"
              className="w-full"
            />
            <button
              type="submit"
              disabled={loading || !customQuery.trim()}
              className="k-btn-primary w-full text-label"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>{loading ? "Searching..." : "Search Statutes"}</span>
            </button>
          </form>
        </aside>

        <div className={`${PANEL} p-4 space-y-3 min-w-0`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-section font-semibold text-[var(--text)]">
              Matched provisions ({filteredCitations.length})
            </h3>
            {legalRag && (
              <button
                type="button"
                aria-expanded={showExplain}
                onClick={() => setShowExplain((v) => !v)}
                className="inline-flex items-center gap-1 text-label font-medium text-[var(--link)] hover:underline"
              >
                <span>How this was retrieved</span>
                {showExplain ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {indexedActs.length > 0 && (
            <div
              role="group"
              aria-label="Filter by indexed act"
              className="flex flex-wrap items-center gap-1"
            >
              <button
                type="button"
                aria-pressed={actFilter === "all"}
                onClick={() => setActFilter("all")}
                className={actChip(actFilter === "all")}
              >
                All acts
              </button>
              {indexedActs.map((a) => (
                <button
                  key={a.document}
                  type="button"
                  aria-pressed={actFilter === a.document}
                  onClick={() => setActFilter(a.document)}
                  className={actChip(actFilter === a.document)}
                >
                  {a.document.toUpperCase().replace(/_/g, " ")} ({a.chunk_count})
                </button>
              ))}
            </div>
          )}

          {showExplain && legalRag && (
            <div className="py-2 border-y border-[var(--border)] space-y-2 text-label">
              <div className="font-medium text-[var(--text)]">Executed TF-IDF query</div>
              <code className="block font-mono text-[var(--text-secondary)] break-words">
                &quot;{legalRag.query_used}&quot;
              </code>
              <p className="text-[var(--text-secondary)]">
                Scores are raw cosine similarity over 1–2 gram TF-IDF vectors,
                not probability or legal confidence.
              </p>
              {filteredCitations.length > 0 && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums text-[var(--text)]">
                  {filteredCitations.map((c) => (
                    <span key={c.chunk_id}>
                      Rank {c.rank}: {c.score.toFixed(4)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div
              data-testid="legal-loading"
              className="py-12 text-center space-y-2 text-[var(--text-secondary)]"
            >
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--primary)]" />
              <p className="text-body">Retrieving matching provisions...</p>
            </div>
          ) : !legalRag ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-6 h-6 mx-auto text-[var(--text-secondary)]" aria-hidden="true" />
              <p className="text-body font-medium text-[var(--text)]">
                Select a flagged account or search statutes
              </p>
              <p className="text-body text-[var(--text-secondary)]">
                No retrieval query has been run yet.
              </p>
            </div>
          ) : filteredCitations.length === 0 ? (
            <div
              data-testid="legal-no-match"
              className="py-10 px-4 text-center space-y-2"
            >
              <p className="text-body font-medium text-[var(--text)]">
                No provisions matched well enough
              </p>
              <p className="text-body text-[var(--text-secondary)] max-w-md mx-auto">
                No indexed statute section scored above the retrieval threshold
                for this query. Try different legal terms or switch the act filter.
              </p>
            </div>
          ) : (
            <div
              className="divide-y divide-[var(--border)]"
              role="listbox"
              aria-label="Matched provisions"
            >
              {filteredCitations.map((hit, idx) => {
                const isSelected = selectedCitation?.chunk_id === hit.chunk_id;
                const strength = getMatchStrength(hit.score);
                const tracedSignal = traceSignalForHit(hit, activeAlert);
                const isSaved = savedCitations.some(
                  (s) => s.chunk_id === hit.chunk_id
                );

                return (
                  <button
                    key={hit.chunk_id}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    data-testid={`legal-hit-${idx}`}
                    onClick={() => {
                      setSelectedChunkId(hit.chunk_id);
                      if (window.innerWidth < 1440) setDrawerOpen(true);
                    }}
                    onKeyDown={(e) => handleListKeyDown(e, idx, hit.chunk_id)}
                    className={`w-full text-left px-2 py-2.5 space-y-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${isSelected
                      ? "bg-[var(--selected)]"
                      : "hover:bg-[var(--surface-muted)]"
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0 text-label">
                        <span className="font-semibold text-[var(--link)] tabular-nums">
                          Rank {hit.rank}
                        </span>
                        <span className="text-[var(--text-secondary)] truncate">
                          {hit.act || hit.document}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isSaved && (
                          <Tag className="bg-[var(--safe-soft)] text-[var(--safe-text)]">
                            In dossier
                          </Tag>
                        )}
                        <Tag className={strength.cls}>{strength.label}</Tag>
                      </div>
                    </div>

                    <div className="text-body font-semibold text-[var(--text)] leading-snug">
                      {hit.section_number
                        ? `Section ${hit.section_number} · ${hit.heading || hit.section}`
                        : hit.heading || hit.section}
                    </div>

                    <p className="text-label text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                      {highlightTerms(hit.text, hit.matched_terms ?? [])}
                    </p>

                    {(tracedSignal || (hit.matched_terms ?? []).length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tracedSignal && (
                          <Tag className="bg-[var(--info-soft)] text-[var(--info-text)]">
                            Signal: {tracedSignal}
                          </Tag>
                        )}
                        {(hit.matched_terms ?? []).map((term) => (
                          <span
                            key={term}
                            className="text-meta font-mono text-[var(--text-secondary)]"
                          >
                            {term}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className={`hidden min-[1440px]:flex flex-col ${PANEL} overflow-hidden sticky top-12 max-h-[calc(100vh-9rem)]`}>
          {renderReader()}
        </div>
      </div>

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="p-0 bg-[var(--surface)] border-l border-[var(--border)] max-w-lg w-full">
          {renderReader()}
        </DrawerContent>
      </Dialog>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
        <div className="flex items-center gap-2 text-body text-[var(--text)]">
          <ShieldCheck className="w-4 h-4 text-[var(--safe)]" aria-hidden="true" />
          <span data-testid="legal-dossier-count">
            <strong>{savedCitations.length}</strong>{" "}
            {savedCitations.length === 1 ? "citation" : "citations"} selected
            for dossier
          </span>
        </div>

        {onReviewDossier && (
          <button
            type="button"
            onClick={onReviewDossier}
            className="k-btn-primary px-3"
          >
            <span>Review in dossier</span>
          </button>
        )}
      </div>
    </section>
  );
};
