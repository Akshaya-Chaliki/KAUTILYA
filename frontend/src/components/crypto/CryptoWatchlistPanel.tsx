import React from "react";
import { Coins, FileWarning, ShieldAlert } from "lucide-react";
import type { CryptoWatchlistResponse, Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";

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
    <section aria-label="Crypto off-ramp watchlist" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
            Crypto Off-Ramp Watchlist
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Matches outbound case transfers against VASP wallets and drafts FIU-IND suspicious transaction narratives.
          </p>
        </div>
        {crypto.is_synthetic && (
          <span className="text-xs font-medium px-3 py-1.5 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#F59E0B]">
            Synthetic VASP Registry (Offline Simulation)
          </span>
        )}
      </div>

      <div className="k-card !p-5 flex items-center gap-3">
        <Coins className="w-5 h-5 text-[#22D3EE]" />
        <h2 className="text-base font-bold text-[#F1F5F9]">
          {crypto.matched_count} Terminal Crypto Off-Ramp(s) Matched in Case
        </h2>
      </div>

      {/* Matched Case Endpoints + STR Preview */}
      {caseMatches.length === 0 ? (
        <div className="rounded-xl obsidian-glass border border-chrome-600/40 p-6 text-sm text-chrome-400">
          No known VASP off-ramp accounts detected in this case.
        </div>
      ) : (
        <div className="space-y-4">
          {caseMatches.map((m) => {
            const cInfo = getEntityDisplay(m.account_id, role);
            return (
              <div
                key={m.account_id}
                data-testid={`crypto-match-${m.account_id}`}
                className="k-card border-[#EF4444]/40 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <EntityLabel accountId={m.account_id} role={role} />
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#EF4444]/15 text-[#F87171]">
                        {m.risk_level || "CRITICAL"}
                      </span>
                      <span className="text-xs font-mono text-[#CBD5E1] bg-[#1A2233] px-2 py-0.5 rounded">
                        {m.asset}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[#F1F5F9]">
                      {cInfo.isDirectoryEntry ? cInfo.displayName : m.exchange_name}
                    </div>
                    <div className="text-xs font-mono text-[#94A3B8]">
                      Wallet: {cInfo.walletAddress ?? m.wallet_address} · {m.category}
                    </div>
                  </div>

                  <div className="text-right tabular-nums">
                    <div className="text-xs font-medium text-[#94A3B8]">
                      Dissipated Inflow
                    </div>
                    <div className="text-2xl font-bold font-mono text-[#EF4444]">
                      {formatINR(m.inflow_amount)}
                    </div>
                  </div>
                </div>

                {m.notes && (
                  <p className="text-sm text-[#CBD5E1]">{m.notes}</p>
                )}

                {m.str_snippet && (
                  <div className="k-tile p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
                      <FileWarning className="w-4 h-4 text-[#EF4444]" />
                      <span>Suspicious Transaction Report (STR) Clause Preview</span>
                    </div>
                    <p className="text-xs font-mono text-[#CBD5E1] leading-relaxed">
                      {m.str_snippet}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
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
