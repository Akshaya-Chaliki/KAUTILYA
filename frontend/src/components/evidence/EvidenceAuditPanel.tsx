import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { EvidenceAuditResponse } from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { CopyHash } from "../common/CopyHash";
import { PageHeader } from "../common/SkeletonLoader";
import { Tooltip } from "../common/Tooltip";

interface EvidenceAuditPanelProps {
  evidence: EvidenceAuditResponse;
  onVerifyChain?: () => Promise<void>;
}

/**
 * Render an air-gapped deterministic SVG verification matrix directly
 * from the 64-character SHA-256 Merkle root hex string (zero network calls).
 */
function buildDeterministicQrCells(hexRoot: string, size = 15): boolean[][] {
  const bytes: number[] = [];
  for (let i = 0; i < hexRoot.length; i += 2) {
    bytes.push(Number.parseInt(hexRoot.slice(i, i + 2), 16) || 0);
  }
  const grid: boolean[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 4 && c < 4;
      const inTopRight = r < 4 && c >= size - 4;
      const inBottomLeft = r >= size - 4 && c < 4;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r < 4 ? r : r - (size - 4);
        const lc = c < 4 ? c : c - (size - 4);
        row.push(
          lr === 0 ||
            lr === 3 ||
            lc === 0 ||
            lc === 3 ||
            (lr === 1 && lc === 1) ||
            (lr === 2 && lc === 2)
        );
      } else {
        const b = bytes[(r * size + c) % Math.max(1, bytes.length)];
        row.push(((b >> ((r + c) % 8)) & 1) === 1);
      }
    }
    grid.push(row);
  }
  return grid;
}

export const EvidenceAuditPanel: React.FC<EvidenceAuditPanelProps> = ({
  evidence,
  onVerifyChain,
}) => {
  const [verifying, setVerifying] = useState(false);

  const qrGrid = useMemo(
    () => buildDeterministicQrCells(evidence.merkle_root),
    [evidence.merkle_root]
  );

  const handleVerify = async () => {
    if (!onVerifyChain) return;
    setVerifying(true);
    try {
      await onVerifyChain();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section
      aria-label="Evidence integrity and audit hash chain"
      className="space-y-6"
    >
      <PageHeader
        title="Evidence & Audit Integrity"
        description="Inspect immutable SHA-256 custody blocks, verify the binary Merkle evidence seal, and confirm tamper self-checks."
        badge={<Tooltip term="Hash Chain" />}
        actions={
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleVerify()}
            className="k-btn-primary px-4"
          >
            <RefreshCw
              className={`w-4 h-4 ${verifying ? "animate-spin" : ""}`}
            />
            <span>{verifying ? "Verifying..." : "Verify chain"}</span>
          </button>
        }
      />

      {/* 3 Status Cards with Large Green Check Icons */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="k-card flex items-start gap-4">
          {evidence.chain_valid ? (
            <CheckCircle2 className="w-8 h-8 text-[#10B981] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-[#EF4444] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#94A3B8]">
              Hash Chain
            </div>
            <div
              data-testid="evidence-chain-status"
              className="text-lg font-bold text-[#F1F5F9]"
            >
              {evidence.chain_valid
                ? `INTACT (${evidence.total_blocks} blocks)`
                : `TAMPERED at #${evidence.tampered_index}`}
            </div>
          </div>
        </div>

        <div className="k-card flex items-start gap-4">
          {evidence.bundle_valid ? (
            <CheckCircle2 className="w-8 h-8 text-[#10B981] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-[#EF4444] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#94A3B8]">
              Merkle Bundle
            </div>
            <div
              data-testid="evidence-bundle-status"
              className="text-lg font-bold text-[#F1F5F9]"
            >
              {evidence.bundle_valid
                ? `VALID (${evidence.merkle_leaf_count} leaves)`
                : "FAILED"}
            </div>
          </div>
        </div>

        <div className="k-card flex items-start gap-4">
          <ShieldCheck className="w-8 h-8 text-[#10B981] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#94A3B8]">
              Tamper Check
            </div>
            <p
              data-testid="evidence-tamper-summary"
              className="text-sm text-[#CBD5E1] leading-snug"
            >
              {evidence.tamper_check_summary}
            </p>
          </div>
        </div>
      </div>

      {/* 12-Column Split: Merkle Root QR + Immutable Ledger Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 k-card space-y-5">
          <div className="flex items-center gap-2 text-base font-bold text-[#F1F5F9]">
            <QrCode className="w-4 h-4 text-[#22D3EE]" />
            <span>Merkle Root & Offline QR Seal</span>
          </div>

          <div className="flex items-start gap-4">
            <div className="p-2.5 rounded-xl bg-white shrink-0">
              <svg
                width="105"
                height="105"
                viewBox="0 0 15 15"
                aria-label="Deterministic Merkle QR Seal"
              >
                {qrGrid.map((row, r) =>
                  row.map(
                    (on, c) =>
                      on && (
                        <rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width={1}
                          height={1}
                          fill="#0B0F17"
                        />
                      )
                  )
                )}
              </svg>
            </div>

            <div className="min-w-0 space-y-3">
              <div>
                <div className="text-xs font-medium text-[#94A3B8] mb-0.5">
                  Merkle Root (SHA-256)
                </div>
                <CopyHash
                  value={evidence.merkle_root}
                  testId="merkle-root-hash"
                />
              </div>
              <div>
                <div className="text-xs font-medium text-[#94A3B8] mb-0.5">
                  QR Payload
                </div>
                <div className="font-mono text-xs text-[#94A3B8] break-all">
                  {evidence.qr_data}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-white/[0.06]">
            <div className="text-xs font-medium text-[#94A3B8]">
              Merkle Leaves ({evidence.merkle_leaf_count})
            </div>
            <div className="space-y-1.5">
              {evidence.merkle_leaves.map((lf) => (
                <div
                  key={lf.index}
                  className="k-tile flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-[#F1F5F9]">
                    #{lf.index} {lf.item_id}
                  </span>
                  <CopyHash value={lf.data_hash} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ledger Table at 13px with Sticky Header & Zebra Rows */}
        <div className="xl:col-span-7 k-card space-y-4">
          <h2 className="text-base font-bold text-[#F1F5F9]">
            Immutable SHA-256 Custody Ledger ({evidence.total_blocks})
          </h2>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-white/[0.06]">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[#94A3B8] border-b border-white/[0.06] sticky top-0 bg-[#1A2233] z-10">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Action / Actor</th>
                  <th className="py-3 px-3">Data Digest</th>
                  <th className="py-3 px-3">Block Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {evidence.blocks.map((blk) => (
                  <tr
                    key={blk.index}
                    className="text-[#CBD5E1] even:bg-[#1A2233]/40 hover:bg-[#1A2233]/75 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono text-[#94A3B8]">
                      {blk.index}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#94A3B8] whitespace-nowrap">
                      {formatIstTimestamp(blk.timestamp)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono text-[#F1F5F9] font-semibold">
                        {String(blk.payload?.action ?? "event")}
                      </span>{" "}
                      <span className="text-xs text-[#94A3B8]">
                        ({String(blk.payload?.actor ?? "system")})
                      </span>
                      {typeof blk.payload?.account_id === "string" && (
                        <div className="text-xs text-[#22D3EE] mt-0.5">
                          {getEntityDisplay(blk.payload.account_id, "supervisor").displayName}{" "}
                          <code className="font-mono text-[#94A3B8]">
                            {blk.payload.account_id}
                          </code>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <CopyHash value={blk.data_digest} />
                    </td>
                    <td className="py-2.5 px-3">
                      <CopyHash value={blk.block_hash} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
