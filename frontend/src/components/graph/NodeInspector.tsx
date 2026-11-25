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
        className="w-96 shrink-0 rounded-xl bg-navy-900 border border-navy-700 p-5 flex flex-col items-center justify-center min-h-[420px]"
      >
        <div className="w-7 h-7 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-400 mt-3">
          Loading account forensics & legal citations...
        </p>
      </aside>
    );
  }

  if (!detail) {
    return (
      <aside
        aria-label="Node forensic inspector"
        className="w-96 shrink-0 rounded-xl bg-navy-900/60 border border-navy-700/70 p-5 flex flex-col justify-center text-center min-h-[420px]"
      >
        <p className="text-sm font-semibold text-slate-200">
          Select a Node to Inspect
        </p>
        <p className="text-xs text-slate-400 mt-2">
          Click any account node in the Cytoscape graph to view held balances,
          pass-through ratio (PTR), dwell time, SHAP attributions, and LegalRAG
          statute citations.
        </p>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Node forensic inspector"
      data-testid="node-inspector-panel"
      className="w-96 shrink-0 rounded-xl bg-navy-900 border border-navy-700 p-5 space-y-4 overflow-y-auto max-h-[680px]"
    >
      {/* Header */}
      <div className="flex items-start justify-between border-b border-navy-700/80 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold font-mono text-white">
              {maskAccountId(detail.account_id, role)}
            </h3>
            {isTopCollector && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gold-500/20 text-gold-400 border border-gold-500/40">
                Top Collector
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 capitalize">
            Role: {detail.role} · Risk:{" "}
            <span className="font-mono font-semibold text-white">
              {formatScore(detail.risk_score)}
            </span>{" "}
            ({detail.risk_level})
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="text-slate-400 hover:text-white p-1 rounded focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Balances & Behavioural metrics */}
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Net Balance</div>
          <div className="font-mono font-bold text-gold-400 text-sm mt-0.5">
            {formatINR(detail.balance)}
          </div>
        </div>
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Pass-Through (PTR)</div>
          <div className="font-mono font-bold text-teal-400 text-sm mt-0.5">
            {formatPtr(detail.ptr)}
          </div>
        </div>
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Inflow</div>
          <div className="font-mono font-semibold text-white mt-0.5">
            {formatINR(detail.inflow)}
          </div>
        </div>
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Outflow</div>
          <div className="font-mono font-semibold text-white mt-0.5">
            {formatINR(detail.outflow)}
          </div>
        </div>
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Dwell Time</div>
          <div className="font-mono text-slate-200 mt-0.5">
            {detail.dwell_minutes !== null ? `${detail.dwell_minutes} min` : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-navy-950 border border-navy-700/70 p-2.5">
          <div className="text-slate-400">Distinct Senders</div>
          <div className="font-mono text-slate-200 mt-0.5">
            {detail.unrelated_senders}
          </div>
        </div>
      </div>

      {/* Crypto off-ramp alert */}
      {detail.crypto_match?.matched && (
        <div className="rounded-lg bg-purple-500/15 border border-purple-500/40 p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-purple-300">
            <Coins className="w-4 h-4" />
            <span>Crypto Off-Ramp Watchlist Match</span>
          </div>
          <div className="text-slate-200">
            {detail.crypto_match.exchange_name} ({detail.crypto_match.asset})
          </div>
          <div className="font-mono text-[11px] text-slate-400">
            Wallet: {detail.crypto_match.wallet_address} · Tier:{" "}
            {detail.crypto_match.risk_level}
          </div>
        </div>
      )}

      {/* Fired Rules */}
      {detail.rules.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <ShieldAlert className="w-3.5 h-3.5 text-risk-high" />
            <span>Fired Rules</span>
          </div>
          <ul className="space-y-1.5">
            {detail.rules.map((r) => (
              <li
                key={r.name}
                className="rounded bg-navy-950/90 border border-navy-700/70 px-2.5 py-2 text-xs"
              >
                <span className="font-mono text-red-300 font-semibold">
                  {r.name}
                </span>
                <p className="text-slate-300 mt-0.5">{r.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* SHAP Attributions */}
      {detail.shap_reasons.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Scale className="w-3.5 h-3.5 text-teal-400" />
            <span>SHAP Reasons</span>
          </div>
          <div className="space-y-2">
            {detail.shap_reasons.map((s) => (
              <div key={s.feature} className="text-xs">
                <div className="flex justify-between font-mono text-slate-200">
                  <span>{s.feature}</span>
                  <span>{s.contribution_pct.toFixed(1)}%</span>
                </div>
                <div className="h-1.5 w-full bg-navy-800 rounded-full overflow-hidden mt-1">
                  <div
                    className={`h-full rounded-full ${
                      s.shap_value >= 0 ? "bg-risk-high" : "bg-teal-500"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(3, s.contribution_pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legal Citations */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <BookOpen className="w-3.5 h-3.5 text-gold-400" />
          <span>Legal Citations (TF-IDF RAG)</span>
        </div>
        {detail.legal_citations.length === 0 ? (
          <p className="text-xs text-slate-400 italic">
            No statutory chunks matched above threshold.
          </p>
        ) : (
          <div className="space-y-2">
            {detail.legal_citations.map((cit) => (
              <div
                key={cit.chunk_id}
                className="rounded-lg bg-navy-950/90 border border-navy-700/70 p-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-gold-400 uppercase">
                    {cit.document}
                  </span>
                  <span className="font-mono text-[11px] text-teal-400">
                    score {cit.score.toFixed(2)}
                  </span>
                </div>
                <div className="font-medium text-slate-200">{cit.section}</div>
                <p className="text-[11px] text-slate-400 line-clamp-3">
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
