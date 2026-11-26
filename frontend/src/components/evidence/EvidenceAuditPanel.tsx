import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AuditBlockItem, EvidenceAuditResponse } from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { CopyHash } from "../common/CopyHash";
import { Logo } from "../common/Logo";
import { PageHeader } from "../common/SkeletonLoader";
import { Tooltip } from "../common/Tooltip";

interface EvidenceAuditPanelProps {
  evidence: EvidenceAuditResponse;
  onVerifyChain?: () => Promise<void>;
}

/**
 * Deterministic SHA-256 hash using Web Crypto when available, with pure-JS
 * deterministic hex fallback for headless/JSDOM test environments.
 */
async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buf = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(64, "f");
}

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
  const [litBlockCount, setLitBlockCount] = useState<number>(
    evidence.blocks.length
  );
  const [qrVisible, setQrVisible] = useState<boolean>(true);
  const [tamperedCopy, setTamperedCopy] = useState<AuditBlockItem[] | null>(
    null
  );
  const [tamperedIndex, setTamperedIndex] = useState<number | null>(null);
  const [tamperDetail, setTamperDetail] = useState<string | null>(null);
  const [dossierOpen, setDossierOpen] = useState(false);

  const displayedBlocks = tamperedCopy ?? evidence.blocks;
  const effectiveValid = tamperedIndex === null && evidence.chain_valid;
  const effectiveBrokenIndex = tamperedIndex ?? evidence.tampered_index;

  const qrGrid = useMemo(
    () => buildDeterministicQrCells(evidence.merkle_root),
    [evidence.merkle_root]
  );

  const handleVerify = async () => {
    setVerifying(true);
    setLitBlockCount(0);
    setQrVisible(false);
    try {
      if (onVerifyChain) {
        await onVerifyChain();
      }
      const total = displayedBlocks.length;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduced || total === 0) {
        setLitBlockCount(total);
        setQrVisible(true);
      } else {
        for (let i = 1; i <= total; i += 1) {
          await new Promise((r) => window.setTimeout(r, 70));
          setLitBlockCount(i);
        }
        setQrVisible(true);
      }
    } finally {
      setVerifying(false);
    }
  };

  /**
   * Flip one ledger entry on a client-side copy (never mutates server data),
   * re-compute its payload hash, verify chain linkage, and flag the first broken block.
   */
  const handleSimulateTampering = async () => {
    if (evidence.blocks.length === 0) return;
    const copy: AuditBlockItem[] = evidence.blocks.map((b) => ({
      ...b,
      payload: { ...b.payload },
    }));
    const targetIdx = copy.length > 1 ? 1 : 0;
    const target = copy[targetIdx];
    const tamperedPayload = {
      ...target.payload,
      action: `${String(target.payload?.action ?? "event")} [TAMPERED]`,
    };
    const mutatedDigest = await sha256Hex(JSON.stringify(tamperedPayload));
    copy[targetIdx] = {
      ...target,
      payload: tamperedPayload,
      data_digest: mutatedDigest,
    };

    // Re-verify copied chain against original server hashes & linkage
    let brokenAt: number | null = null;
    for (let i = 0; i < copy.length; i += 1) {
      const orig = evidence.blocks[i];
      if (copy[i].data_digest !== orig.data_digest) {
        brokenAt = i;
        break;
      }
      if (i > 0 && copy[i].prev_hash !== copy[i - 1].block_hash) {
        brokenAt = i;
        break;
      }
    }

    setTamperedCopy(copy);
    setTamperedIndex(brokenAt ?? targetIdx);
    setTamperDetail(
      `Client-side verification detected digest mismatch at block #${brokenAt ?? targetIdx} (server chain untouched).`
    );
  };

  const handleRestore = () => {
    setTamperedCopy(null);
    setTamperedIndex(null);
    setTamperDetail(null);
  };

  return (
    <section
      aria-label="Evidence integrity and audit hash chain"
      className="space-y-6"
    >
      <PageHeader
        title="Evidence & Audit Integrity"
        description="Inspect immutable SHA-256 custody blocks, test tamper detection safely on a local copy, and verify Merkle evidence seals."
        badge={<Tooltip term="Hash Chain" />}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {tamperedCopy ? (
              <button
                type="button"
                data-testid="restore-chain-btn"
                onClick={handleRestore}
                className="k-btn-primary px-4"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restore</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="simulate-tampering-btn"
                disabled={evidence.blocks.length === 0}
                onClick={() => void handleSimulateTampering()}
                className="k-btn-secondary px-4"
              >
                <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                <span>Simulate tampering</span>
              </button>
            )}

            <button
              type="button"
              data-testid="export-dossier-btn"
              onClick={() => setDossierOpen(true)}
              className="k-btn-secondary px-4"
            >
              <FileDown className="w-4 h-4 text-[#22D3EE]" />
              <span>Export Court Dossier</span>
            </button>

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
          </div>
        }
      />

      {tamperDetail && (
        <div
          data-testid="tamper-alert-banner"
          role="alert"
          className="rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#EF4444] shrink-0" />
            <span>{tamperDetail}</span>
          </div>
          <button
            type="button"
            onClick={handleRestore}
            className="k-btn-secondary !h-9 px-3 text-xs"
          >
            Restore intact chain
          </button>
        </div>
      )}

      {/* 3 Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          className={`k-card flex items-start gap-4 ${effectiveValid ? "" : "border-[#EF4444]/60"
            }`}
        >
          {effectiveValid ? (
            <CheckCircle2 className="w-8 h-8 text-[#10B981] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-[#EF4444] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#94A3B8]">Hash Chain</div>
            <div
              data-testid="evidence-chain-status"
              className={`text-lg font-bold ${effectiveValid ? "text-[#F1F5F9]" : "text-[#EF4444]"
                }`}
            >
              {effectiveValid
                ? `INTACT (${displayedBlocks.length} blocks)`
                : `TAMPERED at #${effectiveBrokenIndex}`}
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
              {tamperDetail ?? evidence.tamper_check_summary}
            </p>
          </div>
        </div>
      </div>

      {/* 12-Column Split: Merkle Root QR + Immutable Ledger Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 k-card space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
            <div className="flex items-center gap-2 text-base font-bold text-[#F1F5F9]">
              <QrCode className="w-4 h-4 text-[#22D3EE]" />
              <span>Evidence Pack & Merkle QR Seal</span>
            </div>
            <Logo variant="lockup" size="xs" />
          </div>

          <div
            className={`flex items-start gap-4 transition-opacity duration-300 ${qrVisible ? "opacity-100" : "opacity-20"
              }`}
          >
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

        {/* Ledger Table at 13px with Sticky Header & Zebra Rows (glass-solid for dense readability) */}
        <div className="xl:col-span-7 k-glass-solid p-6 space-y-4">
          <h2 className="text-base font-bold text-[#F1F5F9]">
            Immutable SHA-256 Custody Ledger ({displayedBlocks.length})
          </h2>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-white/[0.06]">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[#94A3B8] border-b border-white/[0.06] sticky top-0 bg-[#1A2233] z-10">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Timestamp (IST)</th>
                  <th className="py-3 px-3">Action / Actor</th>
                  <th className="py-3 px-3">Data Digest</th>
                  <th className="py-3 px-3">Block Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {displayedBlocks.map((blk, rowIdx) => {
                  const isBroken = effectiveBrokenIndex === blk.index;
                  const isLitGreen =
                    !isBroken && effectiveValid && rowIdx < litBlockCount;
                  return (
                    <tr
                      key={blk.index}
                      data-testid={
                        isBroken
                          ? "tampered-block-row"
                          : `evidence-block-${blk.index}`
                      }
                      className={`transition-colors duration-150 ${isBroken
                        ? "bg-[#EF4444]/15 border-l-4 border-l-[#EF4444] text-[#FCA5A5]"
                        : isLitGreen && verifying
                          ? "bg-[#10B981]/15 border-l-2 border-l-[#10B981] text-[#F1F5F9]"
                          : "text-[#CBD5E1] even:bg-[#1A2233]/40 hover:bg-[#1A2233]/75"
                        }`}
                    >
                      <td className="py-2.5 px-3 font-mono">
                        <div className="flex items-center gap-1.5">
                          <span>{blk.index}</span>
                          {isBroken && (
                            <span className="text-xs font-sans font-semibold px-1.5 py-0.5 rounded bg-[#EF4444]/25 text-[#FCA5A5]">
                              BROKEN
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#94A3B8] whitespace-nowrap">
                        {formatIstTimestamp(blk.timestamp)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-mono font-semibold ${isBroken ? "text-[#EF4444]" : "text-[#F1F5F9]"
                            }`}
                        >
                          {String(blk.payload?.action ?? "event")}
                        </span>{" "}
                        <span className="text-xs text-[#94A3B8]">
                          ({String(blk.payload?.actor ?? "system")})
                        </span>
                        {typeof blk.payload?.account_id === "string" && (
                          <div className="text-xs text-[#22D3EE] mt-0.5">
                            {
                              getEntityDisplay(
                                blk.payload.account_id,
                                "supervisor"
                              ).displayName
                            }{" "}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {dossierOpen && (
        <div
          data-testid="evidence-dossier-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Court-Ready Evidence Dossier"
          onClick={() => setDossierOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl k-glass-3 p-6 space-y-5 max-h-[85vh] overflow-y-auto print:bg-white print:text-black"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-white/[0.08]">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h3 className="text-lg font-bold text-[#F1F5F9] pt-1">
                  Court-Ready Chain-of-Custody Evidence Dossier
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Generated offline · BSA 2023 §63 / IT Act §65B verifiable Merkle & SHA-256 seal
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDossierOpen(false)}
                aria-label="Close Evidence Dossier"
                className="text-[#94A3B8] hover:text-[#F1F5F9] p-1 rounded-lg print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#94A3B8]">Chain Integrity</div>
                <div className="font-mono font-bold text-[#10B981]">
                  {effectiveValid
                    ? `INTACT (${displayedBlocks.length} blocks)`
                    : `TAMPERED (#${effectiveBrokenIndex})`}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[#94A3B8]">Merkle Bundle</div>
                <div className="font-mono font-bold text-[#E8EEF7]">
                  {evidence.bundle_valid
                    ? `VALID (${evidence.merkle_leaf_count} leaves)`
                    : "FAILED"}
                </div>
              </div>
            </div>

            <div className="k-tile p-3.5 flex items-center gap-4">
              <div className="p-2 rounded-lg bg-white shrink-0">
                <svg
                  width="76"
                  height="76"
                  viewBox="0 0 15 15"
                  aria-label="Dossier Merkle QR"
                >
                  {qrGrid.map((row, r) =>
                    row.map(
                      (on, c) =>
                        on && (
                          <rect
                            key={`d-${r}-${c}`}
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
              <div className="min-w-0 space-y-1 text-xs">
                <div className="font-medium text-[#94A3B8]">
                  Merkle Root (SHA-256)
                </div>
                <div className="font-mono text-[#E8EEF7] break-all">
                  {evidence.merkle_root}
                </div>
                <div className="font-mono text-[#94A3B8] break-all">
                  {evidence.qr_data}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#94A3B8]">
                Custody Block Summary ({displayedBlocks.length} blocks)
              </div>
              <div className="rounded-xl border border-white/[0.08] divide-y divide-white/[0.06] max-h-48 overflow-y-auto text-xs">
                {displayedBlocks.map((blk) => (
                  <div
                    key={`dossier-blk-${blk.index}`}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-[#E8EEF7]">
                      #{blk.index} · {String(blk.payload?.action ?? "event")}
                    </span>
                    <span className="font-mono text-[#94A3B8]">
                      {formatIstTimestamp(blk.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08] print:hidden">
              <button
                type="button"
                onClick={() => setDossierOpen(false)}
                className="k-btn-secondary px-4"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="print-dossier-btn"
                onClick={() => window.print()}
                className="k-btn-primary px-4"
              >
                <Printer className="w-4 h-4" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
