import React from "react";
import { Coins } from "lucide-react";
import type { AccountDetailResponse } from "../../api/types";
import type { EntityDisplayInfo } from "../../utils/entityDirectory";
import { formatINR, formatPtr, formatScore } from "../../utils/format";

interface EntitySnapshotProps {
  detail: AccountDetailResponse;
  entityInfo: EntityDisplayInfo;
}

export const EntitySnapshot: React.FC<EntitySnapshotProps> = ({
  detail,
  entityInfo,
}) => {
  return (
    <section
      aria-label="Entity Snapshot"
      className="k-inspector-col flex flex-col gap-3.5 min-h-0"
    >
      <div className="pb-2 border-b border-[var(--border)] shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          Evidence · Entity Snapshot
        </div>
      </div>

      {/* 2x3 Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5 text-sm tabular-nums">
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Net Balance</div>
          <div className="font-mono font-bold text-[var(--text)] mt-0.5">
            {formatINR(detail.balance)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Risk Score</div>
          <div
            className={`font-mono font-bold mt-0.5 ${
              detail.risk_level === "HIGH" ? "text-[var(--critical)]" : "text-[var(--text)]"
            }`}
          >
            {formatScore(detail.risk_score)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Inflow</div>
          <div className="font-mono font-semibold text-[var(--text)] mt-0.5">
            {formatINR(detail.inflow)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Outflow</div>
          <div className="font-mono font-semibold text-[var(--text)] mt-0.5">
            {formatINR(detail.outflow)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">PTR</div>
          <div className="font-mono font-semibold text-[var(--text)] mt-0.5">
            {formatPtr(detail.ptr)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Dwell Time</div>
          <div className="font-mono font-semibold text-[var(--text)] mt-0.5">
            {detail.dwell_minutes !== null ? `${detail.dwell_minutes} min` : "—"}
          </div>
        </div>
      </div>

      {/* Institution & KYC Profile */}
      {entityInfo.isDirectoryEntry && (
        <div className="space-y-2 pt-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Institution & KYC Profile
          </div>
          <div className="k-tile !p-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {entityInfo.bankName && (
              <div>
                <span className="text-[var(--text-secondary)]">Bank: </span>
                <span className="text-[var(--text)] font-medium">
                  {entityInfo.bankName}
                </span>
              </div>
            )}
            {entityInfo.maskedAccount && (
              <div>
                <span className="text-[var(--text-secondary)]">Account: </span>
                <span className="font-mono text-[var(--text)]">
                  {entityInfo.maskedAccount}
                </span>
              </div>
            )}
            {entityInfo.ifscCode && (
              <div>
                <span className="text-[var(--text-secondary)]">IFSC: </span>
                <span className="font-mono text-[var(--text)]">
                  {entityInfo.ifscCode}
                </span>
              </div>
            )}
            {entityInfo.upiHandle && (
              <div>
                <span className="text-[var(--text-secondary)]">UPI: </span>
                <span className="font-mono text-[var(--text)] break-all">
                  {entityInfo.upiHandle}
                </span>
              </div>
            )}
            {entityInfo.city && (
              <div>
                <span className="text-[var(--text-secondary)]">City: </span>
                <span className="text-[var(--text)]">{entityInfo.city}</span>
              </div>
            )}
            {entityInfo.accountOpened && (
              <div>
                <span className="text-[var(--text-secondary)]">Opened: </span>
                <span className="font-mono text-[var(--text)]">
                  {entityInfo.accountOpened}
                </span>
              </div>
            )}
            {entityInfo.kycStatus && (
              <div className="col-span-2">
                <span className="text-[var(--text-secondary)]">KYC Status: </span>
                <span className="text-[var(--text)] font-medium">
                  {entityInfo.kycStatus}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Crypto Off-Ramp Watchlist Match */}
      {detail.crypto_match?.matched && (
        <div className="k-tile !p-3 border border-[var(--critical-border)] space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--critical)]">
            <Coins className="w-3.5 h-3.5" />
            <span>Crypto Off-Ramp Watchlist Match</span>
          </div>
          <div className="text-xs font-medium text-[var(--text)]">
            {detail.crypto_match.exchange_name} ({detail.crypto_match.asset})
          </div>
          <div className="font-mono text-[11px] text-[var(--text)] break-all">
            {detail.crypto_match.wallet_address} · {detail.crypto_match.risk_level}
          </div>
        </div>
      )}
    </section>
  );
};
