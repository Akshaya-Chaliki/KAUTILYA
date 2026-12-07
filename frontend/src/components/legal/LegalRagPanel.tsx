import React, { useEffect, useMemo, useState } from "react";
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
import { maskAccountId } from "../../utils/rbac";
import { formatShortHash } from "../common/CopyHash";
import { PageHeader } from "../common/SkeletonLoader";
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

function getRiskLabel(score: number): { label: string; cls: string } {
  if (score >= 90) {
    return {
      label: "Critical",
      cls: "bg-[var(--critical-soft)] text-[var(--critical-text)]",
    };
  }
  if (score >= 70) {
    return {
      label: "High",
      cls: "bg-[var(--high-soft)] text-[var(--high-text)]",
    };
  }
  return {
    label: "Standard",
    cls: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
  };
}

function getMatchStrength(score: number): { label: string; cls: string } {
  if (score >= 0.35) {
    return {
      label: "Strong match",
      cls: "bg-[var(--safe-soft)] text-[var(--safe-text)]",
    };
  }
  if (score >= 0.18) {
    return {
      label: "Moderate match",
      cls: "bg-[var(--info-soft)] text-[var(--info-text)]",
    };
  }
  return {
    label: "Partial match",
    cls: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
  };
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
  const [copiedHash, setCopiedHash] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleCopyCitation = (c: LegalCitation) => {
    const title = `${c.act || c.document}${c.section_number ? `, Section ${c.section_number}` : ""} — ${c.heading || c.section}`;
    const text = `${title}\n${c.text}\nSource: ${c.source_file || c.document} (${c.amended_up_to || "As on file"}) · SHA-256: ${c.sha256 || c.chunk_id}`;
    void navigator.clipboard?.writeText(text);
    setCopiedCitation(true);
    emitToast({
      title: "Citation copied",
      detail: title,
      tone: "info",
    });
    window.setTimeout(() => setCopiedCitation(false), 1500);
  };

  const handleCopyHash = (hash: string) => {
    void navigator.clipboard?.writeText(hash);
    setCopiedHash(true);
    window.setTimeout(() => setCopiedHash(false), 1500);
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

  const handleListKeyDown = (
    e: React.KeyboardEvent,
    idx: number,
    chunkId: string
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next =
        filteredCitations[Math.min(filteredCitations.length - 1, idx + 1)];
      if (next) setSelectedChunkId(next.chunk_id);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = filteredCitations[Math.max(0, idx - 1)];
      if (prev) setSelectedChunkId(prev.chunk_id);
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
          <BookOpen className="w-6 h-6 mx-auto text-[var(--text-secondary)]" />
          <p className="text-[14px] font-medium text-[var(--text)]">
            No provision selected
          </p>
          <p className="text-[13px] text-[var(--text-secondary)]">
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
      <div className="flex flex-col h-full">
        {/* Reader Header */}
        <div className="p-4 border-b border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--link)]">
              {selectedCitation.act || selectedCitation.document}
            </span>
            <span className="text-[12px] font-mono px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
              Rank {selectedCitation.rank}
            </span>
          </div>
          <h2 className="text-[17px] font-semibold text-[var(--text)] leading-snug">
            {selectedCitation.section_number
              ? `Section ${selectedCitation.section_number} · ${selectedCitation.heading || selectedCitation.section}`
              : selectedCitation.heading || selectedCitation.section}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-secondary)]">
            <span>
              Source:{" "}
              <code className="font-mono text-[var(--text)]">
                {selectedCitation.source_file || `${selectedCitation.document}.txt`}
              </code>
            </span>
            {selectedCitation.amended_up_to && (
              <span>· {selectedCitation.amended_up_to}</span>
            )}
          </div>
          {selectedCitation.sha256 && (
            <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <span>SHA-256:</span>
              <code className="font-mono text-[var(--text)]">
                {formatShortHash(selectedCitation.sha256)}
              </code>
              <button
                type="button"
                onClick={() => handleCopyHash(selectedCitation.sha256!)}
                aria-label="Copy provision SHA-256 hash"
                className="p-1 rounded hover:bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--link)]"
              >
                {copiedHash ? (
                  <Check className="w-3.5 h-3.5 text-[var(--safe)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Reader Body — 15px, 1.65 line-height, ~70ch */}
        <div className="p-5 flex-1 overflow-y-auto space-y-3">
          <div className="max-w-[70ch] space-y-3 text-[15px] leading-[1.65] text-[var(--text)]">
            {clauses.map((clause, idx) => (
              <p key={idx}>
                {highlightTerms(clause, selectedCitation.matched_terms ?? [])}
              </p>
            ))}
          </div>
        </div>

        {/* Reader Disclaimer & Actions */}
        <div className="border-t border-[var(--border)] p-4 space-y-3 bg-[var(--surface-muted)]">
          <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <Info className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" />
            <span>Retrieved text for officer review. Not legal advice.</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleCopyCitation(selectedCitation)}
              className="k-btn-secondary !h-9 px-3 text-[13px]"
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
              className="k-btn-primary !h-9 px-3.5 text-[13px]"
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

  return (
    <section aria-label="Legal RAG statute citations" className="space-y-4">
      <PageHeader
        eyebrow="Step 4 · Air-Gapped Statutory Retrieval"
        title="Legal RAG Citations"
        description="Inspect offline-indexed Indian statutory provisions for flagged accounts. Officers select and record citations manually into the case dossier."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium bg-[var(--safe-soft)] text-[var(--safe-text)] border border-[var(--success-border)]">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline</span>
            </span>
            <span
              data-testid="legal-chunks-count"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-mono bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
            >
              {legalRag?.total_chunks_indexed ?? 0} chunks indexed
            </span>
          </div>
        }
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-[var(--critical-soft)] border border-[var(--critical-border)] px-4 py-3 text-[13px] text-[var(--critical-text)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 3-COLUMN WORKSPACE (>=1440px: 280px | 1fr | 420px; <=1366px: 280px | 1fr + slide-over) */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] min-[1440px]:grid-cols-[280px_minmax(0,1fr)_420px] gap-4 items-start">
        {/* LEFT (280px): CASE EVIDENCE */}
        <aside
          aria-label="Case evidence and search"
          className="k-card space-y-4"
        >
          <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
            Case Evidence
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="legal-account-select"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Flagged Account
            </label>
            <select
              id="legal-account-select"
              value={selectedAcct}
              onChange={(e) => void handleAccountSelect(e.target.value)}
              className="w-full h-9 px-2.5 text-[13px]"
            >
              {alerts.map((a) => {
                const disp = getEntityDisplay(a.account_id, role);
                const risk = getRiskLabel(a.risk_score);
                return (
                  <option key={a.account_id} value={a.account_id}>
                    {disp.displayName} ({maskAccountId(a.account_id, role)}) ·{" "}
                    {a.role} · {risk.label}
                  </option>
                );
              })}
            </select>
          </div>

          {activeAlert && (
            <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  Triggered Signals
                </span>
                <span
                  className={`text-[12px] font-medium px-2 py-0.5 rounded-full ${getRiskLabel(activeAlert.risk_score).cls}`}
                >
                  {getRiskLabel(activeAlert.risk_score).label} ·{" "}
                  {activeAlert.risk_score.toFixed(1)}
                </span>
              </div>

              <div className="space-y-1.5">
                {activeAlert.rules.map((r) => (
                  <div
                    key={r.name}
                    className="p-2.5 rounded-[var(--radius-control)] bg-[var(--surface-muted)] border border-[var(--border)] space-y-0.5"
                  >
                    <div className="text-[12px] font-semibold text-[var(--text)]">
                      {r.name.replace(/_/g, " ")}
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
                      {r.reason}
                    </div>
                  </div>
                ))}

                {activeAlert.shap_reasons.slice(0, 3).map((s) => (
                  <div
                    key={s.feature}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface-muted)] border border-[var(--border)] text-[12px]"
                  >
                    <span className="font-mono text-[var(--text-secondary)] truncate">
                      {s.feature}
                    </span>
                    <span className="font-mono font-semibold text-[var(--text)] shrink-0">
                      {typeof s.value === "number"
                        ? s.value.toFixed(2)
                        : String(s.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSearch(e)}
            className="space-y-2 pt-2 border-t border-[var(--border)]"
          >
            <label
              htmlFor="legal-custom-query"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Direct Statute Search
            </label>
            <input
              id="legal-custom-query"
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              placeholder="e.g. provisional attachment"
              className="w-full h-9 px-3 text-[13px]"
            />
            <button
              type="submit"
              disabled={loading || !customQuery.trim()}
              className="k-btn-primary w-full !h-9 text-[13px]"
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

        {/* CENTRE: MATCHED PROVISIONS */}
        <div className="k-card space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Matched Provisions ({filteredCitations.length})
            </div>

            {legalRag && (
              <button
                type="button"
                onClick={() => setShowExplain((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--link)] hover:underline"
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

          {/* Act Filter Chips (only acts actually indexed) */}
          {indexedActs.length > 0 && (
            <div
              role="group"
              aria-label="Filter by indexed act"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setActFilter("all")}
                className={`px-2.5 py-1 rounded-full text-[12px] font-medium border transition-colors ${
                  actFilter === "all"
                    ? "bg-[var(--primary)] text-[var(--on-primary)] border-transparent"
                    : "bg-[var(--surface-muted)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text)]"
                }`}
              >
                All acts
              </button>
              {indexedActs.map((a) => (
                <button
                  key={a.document}
                  type="button"
                  onClick={() => setActFilter(a.document)}
                  className={`px-2.5 py-1 rounded-full text-[12px] font-medium border transition-colors ${
                    actFilter === a.document
                      ? "bg-[var(--primary)] text-[var(--on-primary)] border-transparent"
                      : "bg-[var(--surface-muted)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text)]"
                  }`}
                >
                  {a.document.toUpperCase().replace(/_/g, " ")} ({a.chunk_count})
                </button>
              ))}
            </div>
          )}

          {/* Collapsible Retrieval Explanation (raw TF-IDF score + executed query) */}
          {showExplain && legalRag && (
            <div className="p-3 rounded-[var(--radius-control)] bg-[var(--surface-muted)] border border-[var(--border)] space-y-2 text-[12px]">
              <div className="font-medium text-[var(--text)]">
                Executed TF-IDF Query
              </div>
              <code className="block font-mono text-[var(--text-secondary)] break-words">
                &quot;{legalRag.query_used}&quot;
              </code>
              <p className="text-[var(--text-secondary)]">
                Scores are raw cosine similarity over 1–2 gram TF-IDF vectors,
                not probability or legal confidence.
              </p>
              {filteredCitations.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {filteredCitations.map((c) => (
                    <span
                      key={c.chunk_id}
                      className="font-mono px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                    >
                      Rank {c.rank}: {c.score.toFixed(4)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* States: Loading / Empty / No-Match / List */}
          {loading ? (
            <div
              data-testid="legal-loading"
              className="py-12 text-center space-y-2 text-[var(--text-secondary)]"
            >
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--primary)]" />
              <p className="text-[13px]">Retrieving matching provisions...</p>
            </div>
          ) : !legalRag ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-6 h-6 mx-auto text-[var(--text-secondary)]" />
              <p className="text-[14px] font-medium text-[var(--text)]">
                Select a flagged account or search statutes
              </p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                No retrieval query has been run yet.
              </p>
            </div>
          ) : filteredCitations.length === 0 ? (
            <div
              data-testid="legal-no-match"
              className="py-10 px-4 text-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] border border-[var(--border)] space-y-2"
            >
              <p className="text-[14px] font-medium text-[var(--text)]">
                No provisions matched well enough
              </p>
              <p className="text-[13px] text-[var(--text-secondary)] max-w-md mx-auto">
                No indexed statute section scored above the retrieval threshold
                for this query. Try different legal terms or switch the act filter.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5" role="listbox" aria-label="Matched provisions">
              {filteredCitations.map((hit, idx) => {
                const isSelected =
                  selectedCitation?.chunk_id === hit.chunk_id;
                const strength = getMatchStrength(hit.score);
                const tracedSignal = traceSignalForHit(hit, activeAlert);
                const isSaved = savedCitations.some(
                  (s) => s.chunk_id === hit.chunk_id
                );

                return (
                  <button
                    key={hit.chunk_id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-testid={`legal-hit-${idx}`}
                    onClick={() => {
                      setSelectedChunkId(hit.chunk_id);
                      if (window.innerWidth < 1440) setDrawerOpen(true);
                    }}
                    onKeyDown={(e) =>
                      handleListKeyDown(e, idx, hit.chunk_id)
                    }
                    className={`w-full text-left p-3.5 rounded-[var(--radius-card)] border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] space-y-2 ${
                      isSelected
                        ? "bg-[var(--selected)] border-[var(--primary)]"
                        : "bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-[12px] font-mono font-semibold text-[var(--link)]">
                          Rank {hit.rank}
                        </span>
                        <span className="text-[12px] text-[var(--text-secondary)] truncate">
                          {hit.act || hit.document}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isSaved && (
                          <span className="text-[12px] font-medium px-2 py-0.5 rounded-full bg-[var(--safe-soft)] text-[var(--safe-text)]">
                            In dossier
                          </span>
                        )}
                        <span
                          className={`text-[12px] font-medium px-2 py-0.5 rounded-full ${strength.cls}`}
                        >
                          {strength.label}
                        </span>
                      </div>
                    </div>

                    <div className="text-[14px] font-semibold text-[var(--text)] leading-snug">
                      {hit.section_number
                        ? `Section ${hit.section_number} · ${hit.heading || hit.section}`
                        : hit.heading || hit.section}
                    </div>

                    <p className="text-[13px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                      {highlightTerms(hit.text, hit.matched_terms ?? [])}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {tracedSignal && (
                        <span className="text-[12px] px-2 py-0.5 rounded-full bg-[var(--info-soft)] text-[var(--info-text)] font-medium">
                          Signal: {tracedSignal}
                        </span>
                      )}
                      {(hit.matched_terms ?? []).map((term) => (
                        <span
                          key={term}
                          className="text-[12px] font-mono px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]"
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT (420px on >=1440px): PROVISION READER */}
        <div className="hidden min-[1440px]:flex flex-col k-card !p-0 overflow-hidden sticky top-12 max-h-[calc(100vh-9rem)]">
          {renderReader()}
        </div>
      </div>

      {/* Slide-over Provision Reader at <=1366px */}
      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="p-0 bg-[var(--surface)] border-l border-[var(--border)] max-w-lg w-full">
          {renderReader()}
        </DrawerContent>
      </Dialog>

      {/* BOTTOM BAR */}
      <div className="k-card !py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] text-[var(--text)]">
          <ShieldCheck className="w-4 h-4 text-[var(--safe)]" />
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
            className="k-btn-primary !h-9 px-4 text-[13px]"
          >
            <span>Review in dossier</span>
          </button>
        )}
      </div>
    </section>
  );
};
