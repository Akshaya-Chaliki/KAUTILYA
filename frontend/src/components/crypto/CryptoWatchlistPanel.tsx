import React from "react";
import { Coins, FileWarning, ShieldAlert } from "lucide-react";
import type { CryptoWatchlistResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

interface CryptoWatchlistPanelProps {
  crypto: CryptoWatchlistResponse;
  role: Role;
}

export const CryptoWatchlistPanel: React.FC<CryptoWatchlistPanelProps> = ({
  crypto,
  role,
}) => {
  const caseMatches = crypto.matches.filter((m) => m.matched && m.in_case);
  const otherMonitored = crypto.matches.filter((m) => !m.in_case);

  return (
    <section aria-label="Crypto off-ramp watchlist" className="space-y-5">
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
            <Coins className="w-4 h-4" />
            <span>Crypto Off-Ramp & VASP Watchlist Matching</span>
          </div>
          <h2 className="text-lg font-extrabold text-chrome-100">
            {crypto.matched_count} Terminal Crypto Off-Ramp(s) Matched in Case
          </h2>
        </div>

        {crypto.is_synthetic && (
          <span className="text-[11px] font-mono uppercase px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200">
            SYNTHETIC VASP REGISTRY (OFFLINE SIMULATION)
          </span>
        )}
      </div>

      {/* Matched Case Endpoints + STR Preview */}
      {caseMatches.length === 0 ? (
        <div className="rounded-xl obsidian-glass border border-chrome-600/40 p-6 text-sm text-chrome-400">
          No known VASP off-ramp accounts detected in this case.
        </div>
      ) : (
        <div className="space-y-4">
          {caseMatches.map((m) => (
            <div
              key={m.account_id}
              data-testid={`crypto-match-${m.account_id}`}
              className="rounded-2xl obsidian-glass border border-crimson-500/55 p-5 space-y-4 shadow-laser"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-lg font-black text-white">
                      {maskAccountId(m.account_id, role)}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-crimson-500/20 text-crimson-300 border border-crimson-500/60">
                      {m.risk_level || "CRITICAL"}
                    </span>
                    <span className="text-xs font-mono text-chrome-300 bg-obsidian-950 border border-chrome-600/40 px-2 py-0.5 rounded">
                      {m.asset}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-chrome-100">
                    {m.exchange_name}
                  </div>
                  <div className="text-xs font-mono text-chrome-400">
                    Wallet Address: {m.wallet_address} · Category: {m.category}
                  </div>
                </div>

                <div className="text-right tabular-nums">
                  <div className="text-[10px] uppercase text-chrome-400">
                    Dissipated Inflow
                  </div>
                  <div className="text-2xl font-black font-mono text-crimson-400">
                    {formatINR(m.inflow_amount)}
                  </div>
                </div>
              </div>

              {m.notes && (
                <p className="text-xs text-chrome-300">{m.notes}</p>
              )}

              {m.str_snippet && (
                <div className="rounded-xl bg-obsidian-950 border border-chrome-600/45 p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-chrome-300">
                    <FileWarning className="w-3.5 h-3.5 text-crimson-400" />
                    <span>Suspicious Transaction Report (STR) Clause Preview</span>
                  </div>
                  <p className="text-xs font-mono text-chrome-100 leading-relaxed">
                    {m.str_snippet}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Other Monitored Synthetic Endpoints */}
      {otherMonitored.length > 0 && (
        <div className="rounded-2xl obsidian-glass border border-chrome-600/40 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-chrome-400">
            <ShieldAlert className="w-4 h-4 text-chrome-300" />
            <span>Additional Monitored Watchlist Endpoints</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-chrome-400 border-b border-chrome-600/40">
                <tr>
                  <th className="py-2 pr-3">Account ID</th>
                  <th className="py-2 pr-3">Exchange / Gateway</th>
                  <th className="py-2 pr-3">Wallet</th>
                  <th className="py-2 pr-3">Asset</th>
                  <th className="py-2">Risk Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {otherMonitored.map((entry) => (
                  <tr key={entry.account_id} className="text-chrome-300">
                    <td className="py-2 pr-3 font-mono font-semibold text-chrome-100">
                      {maskAccountId(entry.account_id, role)}
                    </td>
                    <td className="py-2 pr-3">{entry.exchange_name}</td>
                    <td className="py-2 pr-3 font-mono text-chrome-400">
                      {entry.wallet_address}
                    </td>
                    <td className="py-2 pr-3 font-mono">{entry.asset}</td>
                    <td className="py-2 font-mono text-crimson-300">
                      {entry.risk_level}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
