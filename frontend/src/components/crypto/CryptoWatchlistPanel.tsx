import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Info,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  CryptoWatchlistItem,
  CryptoWatchlistResponse,
  GraphResponse,
  ReplayResponse,
  Role,
} from "../../api/types";
import {
  formatIstTimestamp,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId, shouldMaskPii } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { Logo } from "../common/Logo";
import { ReportPdfActions } from "../common/ReportPdfActions";
import { emitToast } from "../common/Toast";

interface CryptoWatchlistPanelProps {
  crypto: CryptoWatchlistResponse;
  graph?: GraphResponse | null;
  replay?: ReplayResponse | null;
  role: Role;
  actorName?: string;
  onAuditUpdated?: () => Promise<void> | void;
}

type CryptoFilter = "all" | "in_case" | "other";
type CryptoSort = "amount_desc" | "risk_desc" | "account_asc";

function riskRank(level?: string | null): number {
  const norm = (level ?? "").toUpperCase();
  if (norm === "CRITICAL") return 4;
  if (norm === "HIGH") return 3;
  if (norm === "MEDIUM") return 2;
  return 1;
}

export const CryptoWatchlistPanel: React.FC<CryptoWatchlistPanelProps> = ({
  crypto,
  graph = null,
  replay = null,
  role,
  actorName,
  onAuditUpdated,
}) => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CryptoFilter>("all");
  const [sortBy, setSortBy] = useState<CryptoSort>("amount_desc");
  const [selectedId, setSelectedId] = useState<string>(
    () =>
      crypto.matches.find((m) => m.matched && m.in_case)?.account_id ??
      crypto.matches[0]?.account_id ??
      ""
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [strExpanded, setStrExpanded] = useState<boolean>(false);

  const isViewer = shouldMaskPii(role);

  const inCaseMatches = useMemo(
    () => crypto.matches.filter((m) => m.matched && m.in_case),
    [crypto.matches]
  );

  const matchedAmountTotal = useMemo(
    () => inCaseMatches.reduce((acc, m) => acc + m.inflow_amount, 0),
    [inCaseMatches]
  );

  const linkedAccountCount = useMemo(() => {
    const ids = new Set<string>();
    const matchIds = new Set(inCaseMatches.map((m) => m.account_id));
    for (const path of graph?.victim_offramp_paths ?? []) {
      const target = path[path.length - 1];
      if (matchIds.has(target)) {
        for (const node of path.slice(0, -1)) {
          ids.add(node);
        }
      }
    }
    for (const s of replay?.steps ?? []) {
      if (matchIds.has(s.to_account)) {
        ids.add(s.from_account);
      }
    }
    return ids.size;
  }, [inCaseMatches, graph, replay]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = crypto.matches.filter((m) => {
      if (filter === "in_case" && !(m.matched && m.in_case)) return false;
      if (filter === "other" && m.in_case) return false;
      if (!q) return true;
      const info = getEntityDisplay(m.account_id, role);
      const hay = [
        isViewer ? maskAccountId(m.account_id, role) : m.account_id,
        info.displayName,
        m.exchange_name ?? "",
        isViewer
          ? maskAccountId(m.wallet_address ?? "", role)
          : (m.wallet_address ?? ""),
        m.asset ?? "",
        m.category ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      // Matched-in-case entries always sort first
      const aMatched = a.matched && a.in_case;
      const bMatched = b.matched && b.in_case;
      if (aMatched !== bMatched) return aMatched ? -1 : 1;
      if (a.in_case !== b.in_case) return a.in_case ? -1 : 1;
      if (sortBy === "amount_desc") {
        return (
          b.inflow_amount - a.inflow_amount ||
          a.account_id.localeCompare(b.account_id)
        );
      }
      if (sortBy === "risk_desc") {
        return (
          riskRank(b.risk_level) - riskRank(a.risk_level) ||
          b.inflow_amount - a.inflow_amount
        );
      }
      return a.account_id.localeCompare(b.account_id);
    });
  }, [crypto.matches, filter, search, sortBy, role, isViewer]);

  useEffect(() => {
    if (
      filteredMatches.length > 0 &&
      !filteredMatches.some((m) => m.account_id === selectedId)
    ) {
      setSelectedId(filteredMatches[0].account_id);
    }
  }, [filteredMatches, selectedId]);

  const selectedMatch: CryptoWatchlistItem | null = useMemo(
    () =>
      filteredMatches.find((m) => m.account_id === selectedId) ??
      filteredMatches[0] ??
      null,
    [filteredMatches, selectedId]
  );

  const selectedTransfers = useMemo(() => {
    if (!selectedMatch || !replay) return [];
    return replay.steps.filter((s) => s.to_account === selectedMatch.account_id);
  }, [selectedMatch, replay]);

  const selectedTrails = useMemo(() => {
    if (!selectedMatch || !graph) return [];
    return graph.victim_offramp_paths.filter(
      (p) => p[p.length - 1] === selectedMatch.account_id
    );
  }, [selectedMatch, graph]);

  const handleCopy = (key: string, value: string, label: string) => {
    if (isViewer || !value) return;
    navigator.clipboard?.writeText(value).catch(() => { });
    setCopiedKey(key);
    emitToast({
      title: `Copied ${label}`,
      tone: "info",
    });
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const renderCopyAction = (
    key: string,
    value: string,
    label: string,
    compact = false
  ) => {
    const isCopied = copiedKey === key;
    return (
      <button
        type="button"
        disabled={isViewer || !value}
        onClick={(e) => {
          e.stopPropagation();
          handleCopy(key, value, label);
        }}
        aria-label={
          isViewer ? `${label} masked for Viewer role` : `Copy ${label}`
        }
        title={isViewer ? "Copy restricted for Viewer role" : `Copy ${label}`}
        className={`inline-flex items-center justify-center gap-1 rounded-[4px] text-[11px] font-medium transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${compact
          ? "h-6 w-6 text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--violet,var(--primary))] hover:bg-[var(--violet-hover-4,var(--surface-muted))]"
          : "h-6 px-2 bg-[var(--paper,var(--surface-muted))] border border-[var(--hairline,var(--border))] text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--ink,var(--text))]"
          }`}
      >
        {isCopied ? (
          <Check
            className="w-3.5 h-3.5 text-[var(--safe)]"
            aria-hidden="true"
          />
        ) : (
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {!compact && (
          <span>{isViewer ? "Masked" : isCopied ? "Copied" : "Copy"}</span>
        )}
      </button>
    );
  };

  const selectedInfo = selectedMatch
    ? getEntityDisplay(selectedMatch.account_id, role)
    : null;
  const rawWallet =
    selectedInfo?.walletAddress ?? selectedMatch?.wallet_address ?? "";
  const displayWallet = isViewer
    ? maskAccountId(rawWallet || "****", role)
    : rawWallet;

  const displayStrText = (() => {
    const raw = selectedMatch?.str_snippet ?? "";
    if (!raw) return "";
    if (!isViewer) return raw;
    let masked = raw;
    if (rawWallet) {
      masked = masked.split(rawWallet).join(maskAccountId(rawWallet, role));
    }
    if (selectedMatch?.account_id) {
      masked = masked
        .split(selectedMatch.account_id)
        .join(maskAccountId(selectedMatch.account_id, role));
    }
    return masked;
  })();

  const formatNodeRef = (id: string) =>
    isViewer ? maskAccountId(id, role) : id;

  // Separate matched-in-case vs registry-only for clean visual grouping
  const hasMatchedSection = filteredMatches.some((m) => m.matched && m.in_case);
  const hasRegistrySection = filteredMatches.some(
    (m) => !(m.matched && m.in_case)
  );

  return (
    <section
      aria-label="Crypto off-ramp watchlist"
      className="space-y-5 tabular-nums"
    >
      {/* Page header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--ink,var(--text))]">
              Crypto watchlist
            </h1>
            <span
              data-testid="synthetic-watchlist-badge"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[var(--high-soft)] text-[var(--high-text,var(--high))] text-[11px] font-medium"
            >
              <Info className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Synthetic watchlist, offline match</span>
            </span>
          </div>
          <p className="text-[13px] text-[var(--muted-ink,var(--text-secondary))] max-w-2xl">
            Inspect outbound case transfers matching the offline VASP registry
            and export a draft FIU-IND Suspicious Transaction Report.
          </p>
        </div>

        {selectedMatch && (
          <div className="shrink-0">
            <ReportPdfActions
              caseId={crypto.case_id}
              role={role}
              actor={actorName}
              reportType="crypto_str"
              accountId={
                selectedMatch.matched ? selectedMatch.account_id : undefined
              }
              primaryLabel="Download draft STR PDF"
              primaryTestId="print-str-btn"
              compact
              onAuditUpdated={onAuditUpdated}
            />
          </div>
        )}
      </header>

      {/* Compact single-strip summary bar */}
      <div className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hairline,var(--border))]">
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Watchlist matches in case
          </div>
          <div
            data-testid="crypto-kpi-matches"
            className="text-[20px] font-semibold text-[var(--ink,var(--text))] tabular-nums"
          >
            {crypto.matched_count}
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Exited to watchlisted VASP
          </div>
          <div
            data-testid="crypto-kpi-amount"
            className="text-[20px] font-semibold text-[var(--critical)] tabular-nums"
          >
            {formatINR(matchedAmountTotal)}
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[12px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
            Linked upstream accounts
          </div>
          <div
            data-testid="crypto-kpi-linked"
            className="text-[20px] font-semibold text-[var(--violet,var(--primary))] tabular-nums"
          >
            {linkedAccountCount}
          </div>
        </div>
      </div>

      {/* Empty case-match notice */}
      {inCaseMatches.length === 0 && (
        <div
          data-testid="crypto-empty-state"
          role="note"
          className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] px-4 py-3 flex items-center gap-2.5 text-[13px] text-[var(--muted-ink,var(--text-secondary))]"
        >
          <ShieldCheck
            className="w-4 h-4 text-[var(--safe)] shrink-0"
            aria-hidden="true"
          />
          <span>
            No outbound transfers in this case matched any watchlisted VASP
            off-ramp endpoint.
          </span>
        </div>
      )}

      {/* Master-detail layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Watchlist master list */}
        <section
          aria-label="Watchlist endpoints"
          className="xl:col-span-5 rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] overflow-hidden"
        >
          {/* Single compact filter toolbar */}
          <div className="p-3 border-b border-[var(--hairline,var(--border))] space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-3.5 h-3.5 text-[var(--muted-ink,var(--text-secondary))] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  data-testid="crypto-search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search exchange, wallet, asset, or ID..."
                  className="w-full !h-8 !pl-8 !pr-2.5 text-[12px]"
                />
              </div>

              <select
                aria-label="Sort matches"
                data-testid="crypto-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CryptoSort)}
                className="!h-8 !px-2.5 !py-0 text-[12px] shrink-0"
              >
                <option value="amount_desc">Amount ↓</option>
                <option value="risk_desc">Risk tier</option>
                <option value="account_asc">Account A–Z</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Filter watchlist"
                className="inline-flex h-7 items-center rounded-[4px] bg-[var(--paper,var(--surface-muted))] border border-[var(--hairline,var(--border))] p-0.5"
              >
                {(
                  [
                    ["all", "All"],
                    ["in_case", "Matched in case"],
                    ["other", "Registry"],
                  ] as [CryptoFilter, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    data-testid={`crypto-filter-${val}`}
                    aria-pressed={filter === val}
                    onClick={() => setFilter(val)}
                    className={`h-6 px-2 rounded-[3px] text-[12px] font-medium transition-colors ${filter === val
                      ? "bg-[var(--surface)] text-[var(--violet,var(--primary))] border border-[var(--violet-border-30,var(--border))]"
                      : "text-[var(--muted-ink,var(--text-secondary))] hover:text-[var(--ink,var(--text))] border border-transparent"
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="text-[11px] text-[var(--muted-ink,var(--text-secondary))] tabular-nums">
                {filteredMatches.length}{" "}
                {filteredMatches.length === 1 ? "entry" : "entries"}
              </span>
            </div>
          </div>

          {filteredMatches.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
              No watchlist entries match the current search or filter. Clear the
              filter to view the full offline registry.
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto divide-y divide-[var(--hairline,var(--border))]">
              {filteredMatches.map((m, idx) => {
                const isMatchedInCase = m.matched && m.in_case;
                const prev = idx > 0 ? filteredMatches[idx - 1] : null;
                const showRegistryDivider =
                  hasMatchedSection &&
                  hasRegistrySection &&
                  !isMatchedInCase &&
                  (prev === null || (prev.matched && prev.in_case));

                const isSelected = selectedMatch?.account_id === m.account_id;
                const mInfo = getEntityDisplay(m.account_id, role);
                const primaryName =
                  m.in_case && mInfo.isDirectoryEntry
                    ? mInfo.displayName
                    : m.exchange_name || maskAccountId(m.account_id, role);

                return (
                  <React.Fragment key={m.account_id}>
                    {showRegistryDivider && (
                      <div className="px-3.5 py-1.5 bg-[var(--paper,var(--surface-muted))] text-[11px] font-medium text-[var(--muted-ink,var(--text-secondary))]">
                        Offline monitored registry (no match in this case)
                      </div>
                    )}
                    <button
                      type="button"
                      data-testid={`crypto-match-${m.account_id}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(m.account_id)}
                      className={`w-full text-left px-3.5 py-2.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${isSelected
                        ? "bg-[var(--violet-hover-4,var(--selected))]"
                        : "hover:bg-[var(--violet-hover-4,var(--surface-muted))]"
                        } ${!isMatchedInCase && !isSelected ? "opacity-75 hover:opacity-100" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-1 h-8 rounded-full shrink-0 mt-0.5 ${isSelected
                              ? "bg-[var(--violet,var(--primary))]"
                              : isMatchedInCase
                                ? "bg-[var(--critical)]"
                                : "bg-transparent"
                              }`}
                          />
                          <div className="min-w-0">
                            <div
                              className={`text-[13px] font-medium truncate ${isMatchedInCase
                                ? "text-[var(--ink,var(--text))]"
                                : "text-[var(--muted-ink,var(--text-secondary))]"
                                }`}
                            >
                              {primaryName}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--muted-ink,var(--text-secondary))]">
                              <code className="font-mono truncate">
                                {maskAccountId(m.account_id, role)}
                              </code>
                              <span>{m.asset || "VASP"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-0.5">
                          <div
                            className={`text-[13px] font-semibold tabular-nums ${isMatchedInCase
                              ? "text-[var(--critical)]"
                              : "text-[var(--muted-ink,var(--text-secondary))]"
                              }`}
                          >
                            {formatINR(m.inflow_amount)}
                          </div>
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[11px] font-medium ${isMatchedInCase
                                ? "bg-[var(--critical-soft)] text-[var(--critical)]"
                                : "bg-[var(--paper,var(--surface-muted))] text-[var(--muted-ink,var(--text-secondary))]"
                                }`}
                            >
                              <ShieldAlert
                                className="w-3 h-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {isMatchedInCase ? "In case" : "Registry"}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT: Detail inspector */}
        <div
          data-testid="crypto-detail-panel"
          className="xl:col-span-7 space-y-4"
        >
          {!selectedMatch ? (
            <div className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] p-8 text-center text-[13px] text-[var(--muted-ink,var(--text-secondary))]">
              Select a watchlist entry on the left to inspect transfer facts,
              victim trails, and the draft STR.
            </div>
          ) : (
            <>
              <div className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] divide-y divide-[var(--hairline,var(--border))]">
                {/* Detail header */}
                <div className="p-4 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <EntityLabel
                      accountId={selectedMatch.account_id}
                      role={role}
                    />
                    {selectedMatch.exchange_name && (
                      <div className="text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                        Registry VASP:{" "}
                        <span className="font-medium text-[var(--ink,var(--text))]">
                          {selectedMatch.exchange_name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-[var(--muted-ink,var(--text-secondary))]">
                      Dissipated inflow
                    </div>
                    <div
                      className={`text-[20px] font-semibold tabular-nums ${selectedMatch.in_case
                        ? "text-[var(--critical)]"
                        : "text-[var(--muted-ink,var(--text-secondary))]"
                        }`}
                    >
                      {formatINR(selectedMatch.inflow_amount)}
                    </div>
                  </div>
                </div>

                {/* Wallet HashChip & Match metadata */}
                <div className="p-4 space-y-3">
                  <h2 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                    Wallet and registry match
                  </h2>

                  {/* Wallet as HashChip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[12px] text-[var(--muted-ink,var(--text-secondary))] shrink-0">
                        Wallet
                      </span>
                      <code
                        className="font-mono text-[12px] text-[var(--ink,var(--text))] truncate"
                        title={displayWallet || "Unavailable"}
                      >
                        {displayWallet || "Unavailable"}
                      </code>
                    </div>
                    {rawWallet &&
                      renderCopyAction(
                        `wallet-${selectedMatch.account_id}`,
                        rawWallet,
                        "wallet address",
                        true
                      )}
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-[12px]">
                    <div>
                      <div className="text-[var(--muted-ink,var(--text-secondary))]">
                        Asset
                      </div>
                      <div className="font-medium text-[var(--ink,var(--text))] mt-0.5">
                        {selectedMatch.asset || "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted-ink,var(--text-secondary))]">
                        Category
                      </div>
                      <div className="font-medium text-[var(--ink,var(--text))] mt-0.5">
                        {selectedMatch.category || "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted-ink,var(--text-secondary))]">
                        Risk tier
                      </div>
                      <div className="mt-0.5 inline-flex items-center gap-1 font-medium text-[var(--critical)]">
                        <ShieldAlert
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{selectedMatch.risk_level || "CRITICAL"}</span>
                      </div>
                    </div>
                  </div>

                  {selectedMatch.notes && (
                    <p className="text-[12px] text-[var(--muted-ink,var(--text-secondary))] leading-relaxed">
                      {selectedMatch.notes}
                    </p>
                  )}
                </div>

                {/* Transfer facts */}
                <div className="p-4 space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                    Transfer facts
                  </h2>
                  {selectedTransfers.length === 0 ? (
                    <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                      <span>
                        {selectedMatch.in_case
                          ? "Case inflow recorded directly to watchlisted endpoint."
                          : "No inbound transfers observed in the active case."}
                      </span>
                      <span className="font-medium text-[var(--ink,var(--text))] tabular-nums shrink-0">
                        {formatINR(selectedMatch.inflow_amount)}
                      </span>
                    </div>
                  ) : (
                    <ul className="divide-y divide-[var(--hairline,var(--border))] border-t border-b border-[var(--hairline,var(--border))]">
                      {selectedTransfers.map((t) => (
                        <li
                          key={t.txn_id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <code className="font-mono text-[var(--violet,var(--primary))]">
                              {isViewer
                                ? maskAccountId(t.txn_id, role)
                                : t.txn_id}
                            </code>
                            {renderCopyAction(
                              `txn-${t.txn_id}`,
                              t.txn_id,
                              "reference",
                              true
                            )}
                            <span className="font-mono text-[var(--ink,var(--text))]">
                              {formatNodeRef(t.from_account)} →{" "}
                              {formatNodeRef(t.to_account)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums shrink-0">
                            <span className="text-[var(--muted-ink,var(--text-secondary))]">
                              {t.channel}, incident time{" "}
                              {formatIstTimestamp(t.timestamp)}
                            </span>
                            <span className="font-semibold text-[var(--critical)]">
                              {formatINR(t.amount)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Trail from victims */}
                <div className="p-4 space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-[var(--ink,var(--text))]">
                    Trail from victims
                  </h2>
                  {selectedTrails.length === 0 ? (
                    <p className="text-[12px] text-[var(--muted-ink,var(--text-secondary))]">
                      {selectedMatch.in_case
                        ? "Direct upstream trace is available on the Money-Flow Graph."
                        : "Endpoint is not connected to victims in the active case."}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedTrails.map((p, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-1.5 font-mono text-[12px] text-[var(--ink,var(--text))]"
                        >
                          {p.map((node, nIdx) => (
                            <React.Fragment key={`${node}-${nIdx}`}>
                              <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--paper,var(--surface-muted))] border border-[var(--hairline,var(--border))]">
                                {formatNodeRef(node)}
                              </span>
                              {nIdx < p.length - 1 && (
                                <ArrowRight
                                  className="w-3 h-3 text-[var(--muted-ink,var(--text-secondary))]"
                                  aria-hidden="true"
                                />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recommended next step (Callout) */}
                <div className="p-4">
                  <div
                    role="note"
                    className="rounded-[4px] border border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-[var(--ink,var(--text))] leading-relaxed"
                  >
                    <AlertTriangle
                      className="w-4 h-4 text-[var(--high-text,var(--high))] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      {selectedMatch.in_case
                        ? `Issue a preservation and KYC disclosure request to ${selectedMatch.exchange_name || "VASP compliance"
                        } under Section 94 BNSS / PMLA, attach the draft STR below, and freeze upstream collector balances immediately.`
                        : "Retain on passive offline watchlist monitoring. No action is required unless outbound case transfers match this wallet."}
                    </span>
                  </div>
                </div>
              </div>

              {/* Collapsible FIU-IND STR Draft */}
              {selectedMatch.str_snippet && (
                <div
                  data-testid="crypto-str-panel"
                  className="rounded-[6px] border border-[var(--hairline,var(--border))] bg-[var(--surface)] overflow-hidden print:bg-white print:text-black"
                >
                  <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={strExpanded}
                      onClick={() => setStrExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-2 text-left min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] rounded-[4px]"
                    >
                      {strExpanded ? (
                        <ChevronDown
                          className="w-4 h-4 text-[var(--muted-ink,var(--text-secondary))] shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="w-4 h-4 text-[var(--muted-ink,var(--text-secondary))] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <FileText
                        className="w-4 h-4 text-[var(--violet,var(--primary))] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-[13px] font-semibold text-[var(--ink,var(--text))] truncate">
                        FIU-IND Suspicious Transaction Report (STR)
                      </span>
                      <span
                        data-testid="crypto-str-draft-badge"
                        className="px-1.5 py-0.5 rounded-[4px] bg-[var(--high-soft)] text-[var(--high-text,var(--high))] text-[11px] font-medium shrink-0"
                      >
                        Draft
                      </span>
                    </button>

                    <div className="flex items-center gap-2 print:hidden shrink-0">
                      {renderCopyAction(
                        "str-body",
                        selectedMatch.str_snippet,
                        "STR draft"
                      )}
                      <Logo variant="mark" size="xs" />
                    </div>
                  </div>

                  {strExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-[var(--hairline,var(--border))] bg-[var(--paper,var(--surface-muted))]">
                      <p className="text-[12px] font-mono text-[var(--ink,var(--text))] leading-relaxed whitespace-pre-wrap">
                        {displayStrText}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};