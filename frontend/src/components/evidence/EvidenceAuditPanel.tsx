import React, { useMemo } from "react";
import { CheckCircle2, QrCode, ShieldAlert, ShieldCheck } from "lucide-react";
import type { EvidenceAuditResponse } from "../../api/types";

interface EvidenceAuditPanelProps {
  evidence: EvidenceAuditResponse;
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
        row.push(lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr === 1 && lc === 1) || (lr === 2 && lc === 2));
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
}) => {
  const qrGrid = useMemo(
    () => buildDeterministicQrCells(evidence.merkle_root),
    [evidence.merkle_root]
  );

  return (
    <section aria-label="Evidence integrity and audit hash chain" className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
          Evidence & Audit Integrity
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Verify tamper-evident SHA-256 custody blocks, binary Merkle tree leaves, and offline QR verification hashes.
        </p>
      </div>

      {/* Verification Summary Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          className={`rounded-xl border p-4 chrome-card ${
            evidence.chain_valid
              ? "border-emerald-500/45"
              : "border-crimson-500"
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-chrome-400">
            {evidence.chain_valid ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-crimson-400" />
            )}
            <span>SHA-256 Hash Chain</span>
          </div>
          <div
            data-testid="evidence-chain-status"
            className="text-lg font-extrabold text-white mt-1"
          >
            {evidence.chain_valid
              ? `INTACT (${evidence.total_blocks} blocks)`
              : `TAMPERED at #${evidence.tampered_index}`}
          </div>
        </div>

        <div
          className={`rounded-xl border p-4 chrome-card ${
            evidence.bundle_valid
              ? "border-emerald-500/45"
              : "border-crimson-500"
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-chrome-400">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Merkle Evidence Bundle</span>
          </div>
          <div
            data-testid="evidence-bundle-status"
            className="text-lg font-extrabold text-white mt-1"
          >
            {evidence.bundle_valid
              ? `VALID (${evidence.merkle_leaf_count} leaves)`
              : "FAILED"}
          </div>
        </div>

        <div className="rounded-xl border border-chrome-600/45 p-4 chrome-card">
          <div className="text-xs font-bold uppercase text-crimson-400">
            Tamper Detector Self-Check
          </div>
          <p
            data-testid="evidence-tamper-summary"
            className="text-xs text-chrome-200 mt-1.5 leading-relaxed"
          >
            {evidence.tamper_check_summary}
          </p>
        </div>
      </div>

      {/* Merkle Root + Air-Gapped QR Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
            <QrCode className="w-4 h-4" />
            <span>Merkle Root & Offline QR Seal</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-white shrink-0 border-2 border-chrome-300">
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
                          fill="#050608"
                        />
                      )
                  )
                )}
              </svg>
            </div>

            <div className="min-w-0 space-y-2 text-xs">
              <div>
                <div className="text-[10px] uppercase text-chrome-400">
                  Merkle Root (SHA-256)
                </div>
                <div
                  data-testid="merkle-root-hash"
                  className="font-mono text-[11px] text-chrome-100 break-all mt-0.5"
                >
                  {evidence.merkle_root}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-chrome-400">
                  QR Payload
                </div>
                <div className="font-mono text-[10px] text-chrome-400 break-all mt-0.5">
                  {evidence.qr_data}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-chrome-600/30">
            <div className="text-[11px] font-semibold uppercase text-chrome-400">
              Merkle Leaves ({evidence.merkle_leaf_count})
            </div>
            <div className="space-y-1.5">
              {evidence.merkle_leaves.map((lf) => (
                <div
                  key={lf.index}
                  className="rounded-lg bg-obsidian-950 border border-chrome-600/35 px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-chrome-200">
                    #{lf.index} {lf.item_id}
                  </span>
                  <span className="font-mono text-[11px] text-crimson-300 truncate max-w-[180px]">
                    {lf.data_hash}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* SHA-256 Hash-Chain Table */}
        <div className="xl:col-span-7 rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
          <h3 className="text-sm font-bold text-chrome-100">
            Immutable SHA-256 Hash-Chain Audit Ledger ({evidence.total_blocks})
          </h3>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-chrome-400 border-b border-chrome-600/40 sticky top-0 bg-obsidian-900">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Action / Actor</th>
                  <th className="py-2 pr-3">Data Digest</th>
                  <th className="py-2">Block Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {evidence.blocks.map((blk) => (
                  <tr key={blk.index} className="text-chrome-300">
                    <td className="py-2 pr-2 font-mono text-chrome-400">
                      {blk.index}
                    </td>
                    <td className="py-2 pr-3 font-mono text-chrome-400 whitespace-nowrap">
                      {blk.timestamp.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      <span className="text-crimson-300 font-semibold">
                        {String(blk.payload?.action ?? "event")}
                      </span>{" "}
                      <span className="text-chrome-400">
                        ({String(blk.payload?.actor ?? "system")})
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-chrome-300">
                      {blk.data_digest.slice(0, 14)}…
                    </td>
                    <td className="py-2 font-mono text-[11px] text-emerald-300">
                      {blk.block_hash.slice(0, 14)}…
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
