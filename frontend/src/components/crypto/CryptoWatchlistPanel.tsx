import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Coins,
  Copy,
  FileText,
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
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId, shouldMaskPii } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { Logo } from "../common/Logo";
import { ReportPdfActions } from "../common/ReportPdfActions";
import { PageHeader } from "../common/SkeletonLoader";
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
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    emitToast({
      title: `Copied ${label}`,
      tone: "info",
    });
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const renderCopyBtn = (key: string, value: string, label: string) => {
    const isCopied = copiedKey === key;
    return (
      <button
        type="button"
        disabled={isViewer || !value}
        onClick={() => handleCopy(key, value, label)}
        aria-label={
          isViewer ? `${label} masked for Viewer role` : `Copy ${label}`
        }
        title={isViewer ? "Copy restricted for Viewer role" : `Copy ${label}`}
        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[#162033] text-[#B6C4D8] hover:text-[#22D3EE] disabled:opacity-40 transition-colors"
      >
        {isCopied ? (
          <Check className="w-3 h-3 text-[#10B981]" />
        ) : (
          <Copy className="w-3 h-3" />
        )}
        <span>{isViewer ? "Masked" : isCopied ? "Copied" : "Copy"}</span>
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

  return (
    <section
      aria-label="Crypto off-ramp watchlist"
      className="space-y-6 tabular-nums"
    >
      <PageHeader
        eyebrow="Step 3 · Off-Ramp Intelligence"
        title="Crypto Watchlist"
        description="Matches outbound case transfers against an offline synthetic VASP registry. No live blockchain tracing is performed."
        badge={
          <span
            data-testid="synthetic-watchlist-badge"
            className="text-xs font-medium px-2.5 py-1 rounded-full k-chip-warning"
          >
            Synthetic watchlist, offline match
          </span>
        }
        actions={
          selectedMatch && (
            <ReportPdfActions
              caseId={crypto.case_id}
              role={role}
              actor={actorName}
              reportType="crypto_str"
              accountId={
                selectedMatch.matched ? selectedMatch.account_id : undefined
              }
              primaryLabel="Download Draft STR PDF"
              primaryTestId="print-str-btn"
              compact
              onAuditUpdated={onAuditUpdated}
            />
          )
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">Matches</div>
          <div
            data-testid="crypto-kpi-matches"
            className="text-2xl font-bold font-mono text-[#F1F5F9]"
          >
            {crypto.matched_count}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">
            Matched Amount
          </div>
          <div
            data-testid="crypto-kpi-amount"
            className="text-2xl font-bold font-mono text-[#EF4444]"
          >
            {formatINR(matchedAmountTotal)}
          </div>
        </div>

        <div className="k-kpi-card p-4 space-y-1">
          <div className="text-xs font-medium text-[#B6C4D8]">
            Linked Accounts
          </div>
          <div
            data-testid="crypto-kpi-linked"
            className="text-2xl font-bold font-mono text-[#22D3EE]"
          >
            {linkedAccountCount}
          </div>
        </div>
      </div>

      {inCaseMatches.length === 0 && (
        <div
          data-testid="crypto-empty-state"
          className="k-glass-2 p-5 flex items-center gap-3 text-sm text-[#B6C4D8]"
        >
          <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0" />
          <span>
            No outbound transfers in this case matched any watchlisted VASP
            off-ramp endpoint.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 k-glass-2 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#CBD5E1]">
              <Coins className="w-4 h-4 text-[#22D3EE]" />
              <span>Watchlist Matches ({filteredMatches.length})</span>
            </div>

            <select
              aria-label="Sort matches"
              data-testid="crypto-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CryptoSort)}
              className="!h-8 !px-2 !py-0 !text-xs"
            >
              <option value="amount_desc">Sort: Amount ↓</option>
              <option value="risk_desc">Sort: Risk Tier</option>
              <option value="account_asc">Sort: Account A–Z</option>
            </select>
          </div>

          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8A9BB3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="crypto-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exchange, wallet, asset, or ID..."
                className="w-full !h-9 !pl-9 !pr-3 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["in_case", "Matched in case"],
                  ["other", "Monitored registry"],
                ] as [CryptoFilter, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  data-testid={`crypto-filter-${val}`}
                  aria-pressed={filter === val}
                  onClick={() => setFilter(val)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    filter === val
                      ? "bg-[#22D3EE]/18 text-[#22D3EE] border border-[#22D3EE]/50"
                      : "bg-[#162033] text-[#B6C4D8] hover:text-[#F1F5F9] border border-transparent"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredMatches.length === 0 ? (
            <div className="k-tile p-6 text-center text-xs text-[#8A9BB3]">
              No watchlist entries match the current search or filter.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {filteredMatches.map((m) => {
                const isSelected = selectedMatch?.account_id === m.account_id;
                const mInfo = getEntityDisplay(m.account_id, role);
                return (
                  <button
                    key={m.account_id}
                    type="button"
                    data-testid={`crypto-match-${m.account_id}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(m.account_id)}
                    className={`w-full text-left rounded-xl p-3.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                      isSelected
                        ? "k-selected-glass"
                        : "bg-[#111827]/75 hover:bg-[#162033] border border-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                          {m.in_case && mInfo.isDirectoryEntry
                            ? mInfo.displayName
                            : m.exchange_name ||
                              maskAccountId(m.account_id, role)}
                        </div>
                        <div className="text-xs font-mono text-[#8A9BB3] truncate mt-0.5">
                          {maskAccountId(m.account_id, role)} ·{" "}
                          {m.asset || "VASP"}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono text-sm font-bold ${
                            m.in_case ? "text-[#EF4444]" : "text-[#8A9BB3]"
                          }`}
                        >
                          {formatINR(m.inflow_amount)}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full mt-0.5 ${
                            m.in_case ? "k-chip-danger" : "k-chip-neutral"
                          }`}
                        >
                          <ShieldAlert className="w-3 h-3" />
                          <span>
                            {m.in_case ? "In Case" : "Monitored"} ·{" "}
                            {m.risk_level || "CRITICAL"}
                          </span>
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div
          data-testid="crypto-detail-panel"
          className="xl:col-span-7 space-y-4"
        >
          {!selectedMatch ? (
            <div className="k-glass-2 p-8 text-center text-sm text-[#8A9BB3]">
              Select a watchlist match on the left to inspect transfer facts,
              victim trail, and Draft STR output.
            </div>
          ) : (
            <>
              <div className="k-glass-2 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-white/[0.08]">
                  <div className="space-y-1">
                    <EntityLabel
                      accountId={selectedMatch.account_id}
                      role={role}
                    />
                    {selectedMatch.exchange_name && (
                      <div className="text-xs text-[#CBD5E1]">
                        Registry VASP:{" "}
                        <span className="font-medium text-[#F1F5F9]">
                          {selectedMatch.exchange_name}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#8A9BB3]">
                      Dissipated Inflow
                    </div>
                    <div className="text-2xl font-bold font-mono text-[#EF4444]">
                      {formatINR(selectedMatch.inflow_amount)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#B6C4D8]">
                    1. Transfer Facts
                  </div>
                  {selectedTransfers.length === 0 ? (
                    <div className="k-tile p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#CBD5E1]">
                        {selectedMatch.in_case
                          ? "Case inflow recorded directly to watchlisted endpoint"
                          : "No inbound transfers observed in the active case"}
                      </span>
                      <span className="font-mono font-semibold text-[#F1F5F9]">
                        {formatINR(selectedMatch.inflow_amount)}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedTransfers.map((t) => (
                        <div
                          key={t.txn_id}
                          className="k-tile p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="font-mono text-[#22D3EE]">
                              {isViewer
                                ? maskAccountId(t.txn_id, role)
                                : t.txn_id}
                            </code>
                            {renderCopyBtn(
                              `txn-${t.txn_id}`,
                              t.txn_id,
                              "reference"
                            )}
                            <span className="font-mono text-[#F1F5F9]">
                              {formatNodeRef(t.from_account)} →{" "}
                              {formatNodeRef(t.to_account)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono">
                            <span className="text-[#8A9BB3]">
                              {t.channel} · {formatIstTimestamp(t.timestamp)}
                            </span>
                            <span className="font-bold text-[#EF4444]">
                              {formatINR(t.amount)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#B6C4D8]">
                    2. Why It Matched
                  </div>
                  <div className="k-tile p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#8A9BB3]">
                        Wallet Address:{" "}
                        <code className="font-mono text-[#F1F5F9]">
                          {displayWallet || "Unavailable"}
                        </code>
                      </span>
                      {rawWallet &&
                        renderCopyBtn(
                          `wallet-${selectedMatch.account_id}`,
                          rawWallet,
                          "wallet address"
                        )}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[#CBD5E1]">
                      <span>
                        Asset:{" "}
                        <strong className="font-mono text-[#F1F5F9]">
                          {selectedMatch.asset || "—"}
                        </strong>
                      </span>
                      <span>
                        Category:{" "}
                        <strong className="font-mono text-[#F1F5F9]">
                          {selectedMatch.category || "—"}
                        </strong>
                      </span>
                      <span>
                        Risk Tier:{" "}
                        <strong className="text-[#FCA5A5]">
                          {selectedMatch.risk_level || "CRITICAL"}
                        </strong>
                      </span>
                    </div>
                    {selectedMatch.notes && (
                      <p className="text-[#CBD5E1] pt-1">
                        {selectedMatch.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#B6C4D8]">
                    3. Trail From Victims
                  </div>
                  {selectedTrails.length === 0 ? (
                    <div className="k-tile p-3 text-xs text-[#8A9BB3]">
                      {selectedMatch.in_case
                        ? "Direct upstream trace available on the Money-Flow Graph."
                        : "Endpoint is not connected to active case victims."}
                    </div>
                  ) : (
                    <div className="k-tile p-3 space-y-1.5">
                      {selectedTrails.map((p, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#CBD5E1]"
                        >
                          {p.map((node, nIdx) => (
                            <React.Fragment key={`${node}-${nIdx}`}>
                              <span>{formatNodeRef(node)}</span>
                              {nIdx < p.length - 1 && (
                                <ArrowRight className="w-3 h-3 text-[#22D3EE]" />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#B6C4D8]">
                    4. Suggested Next Step
                  </div>
                  <div className="k-tile p-3 flex items-start gap-2.5 text-xs text-[#F1F5F9]">
                    <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                    <span>
                      {selectedMatch.in_case
                        ? `Issue preservation & KYC disclosure request to ${
                            selectedMatch.exchange_name || "VASP compliance"
                          } under Section 94 BNSS / PMLA, attach the Draft STR below, and freeze upstream suspected collector balances immediately.`
                        : "Retain on passive synthetic watchlist monitoring; no action required unless outbound case transfers match this wallet."}
                    </span>
                  </div>
                </div>
              </div>

              {selectedMatch.str_snippet && (
                <div
                  data-testid="crypto-str-panel"
                  className="k-glass-solid p-5 space-y-3 print:bg-white print:text-black"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="w-4 h-4 text-[#22D3EE]" />
                      <span className="text-sm font-bold text-[#F1F5F9]">
                        FIU-IND Suspicious Transaction Report (STR) Preview
                      </span>
                      <span
                        data-testid="crypto-str-draft-badge"
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full k-chip-warning"
                      >
                        Draft
                      </span>
                    </div>

                    <div className="flex items-center gap-2 print:hidden">
                      {renderCopyBtn(
                        "str-body",
                        selectedMatch.str_snippet,
                        "STR draft"
                      )}
                      <Logo variant="mark" size="xs" />
                    </div>
                  </div>

                  <p className="text-xs font-mono text-[#CBD5E1] leading-relaxed whitespace-pre-wrap">
                    {displayStrText}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
