import React from "react";
import {
  BookOpen,
  Coins,
  Scale,
  ShieldAlert,
  X,
} from "lucide-react";
import type { AccountDetailResponse, Role } from "../../api/types";
import { formatINR, formatPtr, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

interface NodeInspectorProps {
  detail: AccountDetailResponse | null;
  loading: boolean;
  role: Role;
  isTopCollector: boolean;
  onClose: () => void;
}

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  detail,
  loading,
  role,
  isTopCollector,
  onClose,
}) => {
  if (loading) {
    return (
      <aside
        aria-label="Node forensic inspector"
        className="w-96 shrink-0 rounded-2xl chrome-card border border-chrome-600/45 p-5 flex flex-col items-center justify-center min-h-[420px]"
      >
        <div className="w-7 h-7 border-2 border-crimson-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-chrome-400 mt-3">
          Loading account forensics & legal citations...
        </p>
      </aside>
    );
  }

  if (!detail) {
    return (
      <aside
        aria-label="Node forensic inspector"
        className="w-96 shrink-0 rounded-2xl chrome-card border border-chrome-600/40 p-6 flex flex-col justify-center text-center min-h-[420px]"
      >
        <div className="w-10 h-10 rounded-xl bg-obsidian-950 border border-chrome-600/50 flex items-center justify-center mx-auto mb-3 text-crimson-400">
          <Scale className="w-5 h-5" />
        </div>
        <p className="text-sm font-bold text-chrome-100">
          Entity Forensic Inspector
        </p>
        <p className="text-xs text-chrome-400 mt-2 leading-relaxed">
          Click any entity card in the graph to inspect held balances,
          pass-through ratio (PTR), dwell latency, SHAP attributions, and
          LegalRAG statute citations.
        </p>
      </aside>
    );
  }

  const riskBarPct = Math.min(100, Math.max(0, detail.risk_score));
  const ptrBarPct = Math.min(100, Math.max(0, detail.ptr * 100));

  return (
    <aside
      aria-label="Node forensic inspector"
      data-testid="node-inspector-panel"
      className="w-96 shrink-0 rounded-2xl chrome-card border border-chrome-600/50 p-5 space-y-4 overflow-y-auto max-h-[670px]"
    >
      {/* Header */}
      <div className="flex items-start justify-between border-b border-chrome-600/40 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-black font-mono text-white">
              {maskAccountId(detail.account_id, role)}
            </h3>
            {isTopCollector && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-crimson-500/20 text-crimson-300 border border-crimson-500/60">
                Top Collector
              </span>
            )}
          </div>
          <div className="text-xs text-chrome-400 mt-0.5 capitalize">
            Role: {detail.role} · Level:{" "}
            <span className="font-mono font-bold text-crimson-400">
              {detail.risk_level}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="text-chrome-400 hover:text-white p-1 rounded focus:outline-none focus:ring-2 focus:ring-crimson-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Dual Visual Gauges: Risk & PTR */}
      <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
        <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3 space-y-1.5">
          <div className="flex justify-between text-chrome-400 text-[10px] uppercase">
            <span>Risk Score</span>
            <span className="font-mono font-bold text-crimson-400">
              {formatScore(detail.risk_score)}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-obsidian-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-crimson-500"
              style={{ width: `${riskBarPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3 space-y-1.5">
          <div className="flex justify-between text-chrome-400 text-[10px] uppercase">
            <span>PTR</span>
            <span className="font-mono font-bold text-chrome-100">
              {formatPtr(detail.ptr)}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-obsidian-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-chrome-200"
              style={{ width: `${ptrBarPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Balances & Behavioural metrics */}
      <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
        <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-2.5">
          <div className="text-chrome-400 text-[10px] uppercase">Net Balance</div>
          <div className="font-mono font-bold text-white text-sm mt-0.5">
            {formatINR(detail.balance)}
          </div>
        </div>
        <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-2.5">
          <div className="text-chrome-400 text-[10px] uppercase">Dwell Time</div>
          <div className="font-mono font-semibold text-crimson-300 text-sm mt-0.5">
            {detail.dwell_minutes !== null ? `${detail.dwell_minutes} min` : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-2.5">
          <div className="text-chrome-400 text-[10px] uppercase">Inflow</div>
          <div className="font-mono font-semibold text-chrome-100 mt-0.5">
            {formatINR(detail.inflow)}
          </div>
        </div>
        <div className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-2.5">
          <div className="text-chrome-400 text-[10px] uppercase">Outflow</div>
          <div className="font-mono font-semibold text-chrome-100 mt-0.5">
            {formatINR(detail.outflow)}
          </div>
        </div>
      </div>

      {/* Crypto off-ramp alert */}
      {detail.crypto_match?.matched && (
        <div className="rounded-xl bg-crimson-500/15 border border-crimson-500/50 p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-crimson-300">
            <Coins className="w-4 h-4" />
            <span>Crypto Off-Ramp Watchlist Match</span>
          </div>
          <div className="text-chrome-100">
            {detail.crypto_match.exchange_name} ({detail.crypto_match.asset})
          </div>
          <div className="font-mono text-[11px] text-chrome-300">
            Wallet: {detail.crypto_match.wallet_address} · Tier:{" "}
            {detail.crypto_match.risk_level}
          </div>
        </div>
      )}

      {/* Fired Rules */}
      {detail.rules.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-chrome-400">
            <ShieldAlert className="w-3.5 h-3.5 text-crimson-400" />
            <span>Fired Rules</span>
          </div>
          <ul className="space-y-1.5">
            {detail.rules.map((r) => (
              <li
                key={r.name}
                className="rounded-lg bg-obsidian-950 border border-chrome-600/40 px-2.5 py-2 text-xs"
              >
                <span className="font-mono text-crimson-300 font-semibold">
                  {r.name}
                </span>
                <p className="text-chrome-300 mt-0.5">{r.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* SHAP Attributions */}
      {detail.shap_reasons.length > 0 && (
        <div className="space-y-2 tabular-nums">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-chrome-400">
            <Scale className="w-3.5 h-3.5 text-chrome-200" />
            <span>SHAP Reasons</span>
          </div>
          <div className="space-y-2">
            {detail.shap_reasons.map((s) => (
              <div key={s.feature} className="text-xs">
                <div className="flex justify-between font-mono text-chrome-200">
                  <span>{s.feature}</span>
                  <span>{s.contribution_pct.toFixed(1)}%</span>
                </div>
                <div className="h-1.5 w-full bg-obsidian-800 rounded-full overflow-hidden mt-1">
                  <div
                    className={`h-full rounded-full ${
                      s.shap_value >= 0 ? "bg-crimson-500" : "bg-chrome-300"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(3, s.contribution_pct))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legal Citations */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-chrome-400">
          <BookOpen className="w-3.5 h-3.5 text-crimson-400" />
          <span>Legal Citations (TF-IDF RAG)</span>
        </div>
        {detail.legal_citations.length === 0 ? (
          <p className="text-xs text-chrome-400 italic">
            No statutory chunks matched above threshold.
          </p>
        ) : (
          <div className="space-y-2">
            {detail.legal_citations.map((cit) => (
              <div
                key={cit.chunk_id}
                className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-chrome-100 uppercase">
                    {cit.document}
                  </span>
                  <span className="font-mono text-[11px] text-crimson-300">
                    score {cit.score.toFixed(2)}
                  </span>
                </div>
                <div className="font-medium text-chrome-200">{cit.section}</div>
                <p className="text-[11px] text-chrome-400 line-clamp-3">
                  {cit.text}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
