import React, { useEffect } from "react";
import { BookOpen, Coins, Scale, ShieldAlert, X } from "lucide-react";
import type { AccountDetailResponse, Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";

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
  const isOpen = loading || Boolean(detail);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <aside
        aria-label="Node forensic inspector"
        data-testid="node-inspector-panel"
        onClick={(e) => e.stopPropagation()}
        className="w-[440px] max-w-full h-full bg-[#121826] border-l border-white/[0.08] shadow-2xl flex flex-col"
      >
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-10 bg-[#121826] border-b border-white/[0.06] px-6 py-4 flex items-start justify-between gap-4 shrink-0">
          {loading || !detail ? (
            <div className="space-y-1">
              <div className="h-5 w-32 rounded bg-[#1A2233] animate-pulse" />
              <div className="h-4 w-48 rounded bg-[#1A2233] animate-pulse" />
            </div>
          ) : (() => {
            const info = getEntityDisplay(detail.account_id, role);
            return (
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-[#F1F5F9]">
                    {info.displayName}
                  </h2>
                  <code className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#1A2233] text-[#94A3B8]">
                    {info.idTag}
                  </code>
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#1A2233] text-[#CBD5E1] capitalize">
                    {detail.role}
                  </span>
                  {isTopCollector && (
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 text-[#22D3EE]">
                      Top Collector
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#94A3B8]">
                  {info.secondaryLine ? `${info.secondaryLine} · ` : ""}
                  Risk:{" "}
                  <span
                    className={`font-semibold ${
                      detail.risk_level === "HIGH"
                        ? "text-[#EF4444]"
                        : detail.risk_level === "MEDIUM"
                          ? "text-[#F59E0B]"
                          : "text-[#10B981]"
                    }`}
                  >
                    {detail.risk_level}
                  </span>
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close node inspector"
            className="p-2 rounded-xl bg-[#1A2233] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        {loading || !detail ? (
          <div className="p-6 space-y-4 animate-pulse">
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-[#1A2233]" />
              ))}
            </div>
            <div className="h-32 rounded-xl bg-[#1A2233]" />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* 2x3 Stats Grid — Zero Empty Padding, Filled Tiles */}
            <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">
                  Net Balance
                </div>
                <div className="font-mono font-bold text-[#F1F5F9] mt-0.5">
                  {formatINR(detail.balance)}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">
                  Risk Score
                </div>
                <div
                  className={`font-mono font-bold mt-0.5 ${detail.risk_level === "HIGH"
                      ? "text-[#EF4444]"
                      : "text-[#F1F5F9]"
                    }`}
                >
                  {formatScore(detail.risk_score)}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">Inflow</div>
                <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                  {formatINR(detail.inflow)}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">
                  Outflow
                </div>
                <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                  {formatINR(detail.outflow)}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">PTR</div>
                <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                  {formatPtr(detail.ptr)}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-xs font-medium text-[#94A3B8]">
                  Dwell Time
                </div>
                <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                  {detail.dwell_minutes !== null
                    ? `${detail.dwell_minutes} min`
                    : "—"}
                </div>
              </div>
            </div>

            {/* Bank & KYC Profile (Display Directory) */}
            {(() => {
              const info = getEntityDisplay(detail.account_id, role);
              if (!info.isDirectoryEntry) return null;
              return (
                <div className="pt-5 border-t border-white/[0.06] space-y-2.5">
                  <div className="text-xs font-medium text-[#94A3B8]">
                    Institution & KYC Profile
                  </div>
                  <div className="k-tile grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {info.bankName && (
                      <div>
                        <span className="text-[#94A3B8]">Bank: </span>
                        <span className="text-[#F1F5F9] font-medium">
                          {info.bankName}
                        </span>
                      </div>
                    )}
                    {info.maskedAccount && (
                      <div>
                        <span className="text-[#94A3B8]">Account: </span>
                        <span className="font-mono text-[#F1F5F9]">
                          {info.maskedAccount}
                        </span>
                      </div>
                    )}
                    {info.ifscCode && (
                      <div>
                        <span className="text-[#94A3B8]">IFSC: </span>
                        <span className="font-mono text-[#CBD5E1]">
                          {info.ifscCode}
                        </span>
                      </div>
                    )}
                    {info.upiHandle && (
                      <div>
                        <span className="text-[#94A3B8]">UPI: </span>
                        <span className="font-mono text-[#CBD5E1]">
                          {info.upiHandle}
                        </span>
                      </div>
                    )}
                    {info.city && (
                      <div>
                        <span className="text-[#94A3B8]">City: </span>
                        <span className="text-[#CBD5E1]">{info.city}</span>
                      </div>
                    )}
                    {info.accountOpened && (
                      <div>
                        <span className="text-[#94A3B8]">Opened: </span>
                        <span className="font-mono text-[#CBD5E1]">
                          {info.accountOpened}
                        </span>
                      </div>
                    )}
                    {info.kycStatus && (
                      <div className="col-span-2">
                        <span className="text-[#94A3B8]">KYC Status: </span>
                        <span className="text-[#F1F5F9] font-medium">
                          {info.kycStatus}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Crypto Off-Ramp Watchlist Match */}
            {detail.crypto_match?.matched && (
              <div className="pt-5 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#EF4444]">
                  <Coins className="w-4 h-4" />
                  <span>Crypto Off-Ramp Watchlist Match</span>
                </div>
                <div className="text-sm font-medium text-[#F1F5F9]">
                  {detail.crypto_match.exchange_name} (
                  {detail.crypto_match.asset})
                </div>
                <div className="font-mono text-xs text-[#CBD5E1]">
                  {detail.crypto_match.wallet_address} ·{" "}
                  {detail.crypto_match.risk_level}
                </div>
              </div>
            )}

            {/* Fired Rules */}
            {detail.rules.length > 0 && (
              <div className="pt-5 border-t border-white/[0.06] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
                  <ShieldAlert className="w-4 h-4 text-[#EF4444]" />
                  <span>Fired Rules</span>
                </div>
                <ul className="space-y-2">
                  {detail.rules.map((r) => (
                    <li key={r.name} className="k-tile text-sm space-y-0.5">
                      <span className="font-mono text-xs font-semibold text-[#F87171]">
                        {r.name}
                      </span>
                      <p className="text-xs text-[#CBD5E1]">{r.reason}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* SHAP Attributions */}
            {detail.shap_reasons.length > 0 && (
              <div className="pt-5 border-t border-white/[0.06] space-y-3 tabular-nums">
                <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
                  <Scale className="w-4 h-4 text-[#22D3EE]" />
                  <span>SHAP Feature Attributions</span>
                </div>
                <div className="space-y-2.5">
                  {detail.shap_reasons.map((s) => (
                    <div key={s.feature} className="text-xs space-y-1">
                      <div className="flex justify-between font-mono text-[#E2E8F0]">
                        <span>{s.feature}</span>
                        <span>{s.contribution_pct.toFixed(1)}%</span>
                      </div>
                      <div className="h-2 w-full bg-[#1A2233] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${s.shap_value >= 0 ? "bg-[#EF4444]" : "bg-[#64748B]"
                            }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(4, s.contribution_pct)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Legal Citations */}
            <div className="pt-5 border-t border-white/[0.06] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
                <BookOpen className="w-4 h-4 text-[#22D3EE]" />
                <span>Legal Citations (TF-IDF RAG)</span>
              </div>
              {detail.legal_citations.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">
                  No statutory chunks matched above threshold.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.legal_citations.map((cit) => (
                    <div key={cit.chunk_id} className="k-tile space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#F1F5F9]">
                          {cit.document}
                        </span>
                        <span className="font-mono text-[#22D3EE]">
                          score {cit.score.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-[#CBD5E1]">
                        {cit.section}
                      </div>
                      <p className="text-xs text-[#94A3B8] line-clamp-3">
                        {cit.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
