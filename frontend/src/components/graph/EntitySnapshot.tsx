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
      <div className="pb-2 border-b border-white/[0.08] shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#94A3B8]">
          Evidence · Entity Snapshot
        </div>
      </div>

      {/* 2x3 Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5 text-sm tabular-nums">
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">Net Balance</div>
          <div className="font-mono font-bold text-[#F1F5F9] mt-0.5">
            {formatINR(detail.balance)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">Risk Score</div>
          <div
            className={`font-mono font-bold mt-0.5 ${
              detail.risk_level === "HIGH" ? "text-[#EF4444]" : "text-[#F1F5F9]"
            }`}
          >
            {formatScore(detail.risk_score)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">Inflow</div>
          <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
            {formatINR(detail.inflow)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">Outflow</div>
          <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
            {formatINR(detail.outflow)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">PTR</div>
          <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
            {formatPtr(detail.ptr)}
          </div>
        </div>
        <div className="k-tile !p-3">
          <div className="text-xs font-medium text-[#94A3B8]">Dwell Time</div>
          <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
            {detail.dwell_minutes !== null ? `${detail.dwell_minutes} min` : "—"}
          </div>
        </div>
      </div>

      {/* Institution & KYC Profile */}
      {entityInfo.isDirectoryEntry && (
        <div className="space-y-2 pt-1">
          <div className="text-xs font-medium text-[#94A3B8]">
            Institution & KYC Profile
          </div>
          <div className="k-tile !p-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {entityInfo.bankName && (
              <div>
                <span className="text-[#94A3B8]">Bank: </span>
                <span className="text-[#F1F5F9] font-medium">
                  {entityInfo.bankName}
                </span>
              </div>
            )}
            {entityInfo.maskedAccount && (
              <div>
                <span className="text-[#94A3B8]">Account: </span>
                <span className="font-mono text-[#F1F5F9]">
                  {entityInfo.maskedAccount}
                </span>
              </div>
            )}
            {entityInfo.ifscCode && (
              <div>
                <span className="text-[#94A3B8]">IFSC: </span>
                <span className="font-mono text-[#CBD5E1]">
                  {entityInfo.ifscCode}
                </span>
              </div>
            )}
            {entityInfo.upiHandle && (
              <div>
                <span className="text-[#94A3B8]">UPI: </span>
                <span className="font-mono text-[#CBD5E1] break-all">
                  {entityInfo.upiHandle}
                </span>
              </div>
            )}
            {entityInfo.city && (
              <div>
                <span className="text-[#94A3B8]">City: </span>
                <span className="text-[#CBD5E1]">{entityInfo.city}</span>
              </div>
            )}
            {entityInfo.accountOpened && (
              <div>
                <span className="text-[#94A3B8]">Opened: </span>
                <span className="font-mono text-[#CBD5E1]">
                  {entityInfo.accountOpened}
                </span>
              </div>
            )}
            {entityInfo.kycStatus && (
              <div className="col-span-2">
                <span className="text-[#94A3B8]">KYC Status: </span>
                <span className="text-[#F1F5F9] font-medium">
                  {entityInfo.kycStatus}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Crypto Off-Ramp Watchlist Match */}
      {detail.crypto_match?.matched && (
        <div className="k-tile !p-3 border border-[#EF4444]/35 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#EF4444]">
            <Coins className="w-3.5 h-3.5" />
            <span>Crypto Off-Ramp Watchlist Match</span>
          </div>
          <div className="text-xs font-medium text-[#F1F5F9]">
            {detail.crypto_match.exchange_name} ({detail.crypto_match.asset})
          </div>
          <div className="font-mono text-[11px] text-[#CBD5E1] break-all">
            {detail.crypto_match.wallet_address} · {detail.crypto_match.risk_level}
          </div>
        </div>
      )}
    </section>
  );
};
