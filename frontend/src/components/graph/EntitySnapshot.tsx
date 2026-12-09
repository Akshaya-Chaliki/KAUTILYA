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
      className="flex flex-col gap-2"
    >
      <h3 className="border-b border-[var(--hairline)] pb-1 text-[13px] font-semibold text-[var(--ink)]">
        Entity snapshot
      </h3>

      {/* 2x3 Metric Cards */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px] tabular-nums">
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Net Balance</div>
          <div className="font-semibold text-[var(--ink)] mt-0.5">
            {formatINR(detail.balance)}
          </div>
        </div>
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Risk Score</div>
          <div
            className={`font-semibold mt-0.5 ${detail.risk_level === "HIGH" ? "text-[var(--critical-text)]" : "text-[var(--ink)]"
              }`}
          >
            {formatScore(detail.risk_score)}
          </div>
        </div>
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Inflow</div>
          <div className="font-semibold text-[var(--ink)] mt-0.5">
            {formatINR(detail.inflow)}
          </div>
        </div>
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Outflow</div>
          <div className="font-semibold text-[var(--ink)] mt-0.5">
            {formatINR(detail.outflow)}
          </div>
        </div>
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">PTR</div>
          <div className="font-semibold text-[var(--ink)] mt-0.5">
            {formatPtr(detail.ptr)}
          </div>
        </div>
        <div className="border-b border-[var(--hairline)] pb-2">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Dwell Time</div>
          <div className="font-semibold text-[var(--ink)] mt-0.5">
            {detail.dwell_minutes !== null ? `${detail.dwell_minutes} min` : "—"}
          </div>
        </div>
      </div>

      {/* Institution & KYC Profile */}
      {entityInfo.isDirectoryEntry && (
        <div className="space-y-2 pt-1">
          <div className="text-xs font-medium text-[var(--ink-muted)]">
            Institution & KYC Profile
          </div>
          <div className="border-b border-[var(--hairline)] pb-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {entityInfo.bankName && (
              <div>
                <span className="text-[var(--ink-muted)]">Bank: </span>
                <span className="text-[var(--ink)] font-medium">
                  {entityInfo.bankName}
                </span>
              </div>
            )}
            {entityInfo.maskedAccount && (
              <div>
                <span className="text-[var(--ink-muted)]">Account: </span>
                <span className="font-mono text-[var(--ink)]">
                  {entityInfo.maskedAccount}
                </span>
              </div>
            )}
            {entityInfo.ifscCode && (
              <div>
                <span className="text-[var(--ink-muted)]">IFSC: </span>
                <span className="font-mono text-[var(--ink)]">
                  {entityInfo.ifscCode}
                </span>
              </div>
            )}
            {entityInfo.upiHandle && (
              <div>
                <span className="text-[var(--ink-muted)]">UPI: </span>
                <span className="font-mono text-[var(--ink)] break-all">
                  {entityInfo.upiHandle}
                </span>
              </div>
            )}
            {entityInfo.city && (
              <div>
                <span className="text-[var(--ink-muted)]">City: </span>
                <span className="text-[var(--ink)]">{entityInfo.city}</span>
              </div>
            )}
            {entityInfo.accountOpened && (
              <div>
                <span className="text-[var(--ink-muted)]">Opened: </span>
                <span className="tabular-nums text-[var(--ink)]">
                  {entityInfo.accountOpened}
                </span>
              </div>
            )}
            {entityInfo.kycStatus && (
              <div className="col-span-2">
                <span className="text-[var(--ink-muted)]">KYC Status: </span>
                <span className="text-[var(--ink)] font-medium">
                  {entityInfo.kycStatus}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Crypto Off-Ramp Watchlist Match */}
      {detail.crypto_match?.matched && (
        <div className="border-b border-[var(--hairline)] pb-2 border border-[var(--critical-rule)] space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--critical-text)]">
            <Coins className="w-3.5 h-3.5" />
            <span>Crypto Off-Ramp Watchlist Match</span>
          </div>
          <div className="text-xs font-medium text-[var(--ink)]">
            {detail.crypto_match.exchange_name} ({detail.crypto_match.asset})
          </div>
          <div className="font-mono text-[11px] text-[var(--ink)] break-all">
            {detail.crypto_match.wallet_address} · {detail.crypto_match.risk_level}
          </div>
        </div>
      )}
    </section>
  );
};