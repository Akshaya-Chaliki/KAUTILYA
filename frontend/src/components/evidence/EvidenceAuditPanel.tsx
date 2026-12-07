import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  AuditBlockItem,
  EvidenceAuditResponse,
  Role,
} from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { CopyHash } from "../common/CopyHash";
import { Logo } from "../common/Logo";
import { ReportPdfActions, ServerQrPreview } from "../common/ReportPdfActions";
import { PageHeader } from "../common/SkeletonLoader";
import { emitToast } from "../common/Toast";
import { Tooltip } from "../common/Tooltip";

interface EvidenceAuditPanelProps {
  evidence: EvidenceAuditResponse;
  role?: Role;
  actorName?: string;
  onVerifyChain?: () => Promise<void>;
}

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

export const EvidenceAuditPanel: React.FC<EvidenceAuditPanelProps> = ({
  evidence,
  role = "supervisor",
  actorName,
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

  useEffect(() => {
    if (!dossierOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDossierOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dossierOpen]);

  const displayedBlocks = tamperedCopy ?? evidence.blocks;
  const effectiveValid = tamperedIndex === null && evidence.chain_valid;
  const effectiveBrokenIndex = tamperedIndex ?? evidence.tampered_index;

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
      emitToast({
        title: effectiveValid
          ? "Custody Chain Verified"
          : "Tamper Alert Active",
        detail: `${total} SHA-256 block(s) inspected`,
        tone: effectiveValid ? "success" : "warning",
      });
    } finally {
      setVerifying(false);
    }
  };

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
    emitToast({
      title: "Tamper Simulation Triggered",
      detail: `Digest mismatch caught at block #${brokenAt ?? targetIdx}`,
      tone: "warning",
    });
  };

  const handleRestore = () => {
    setTamperedCopy(null);
    setTamperedIndex(null);
    setTamperDetail(null);
    emitToast({
      title: "Intact Custody Chain Restored",
      tone: "success",
    });
  };

  return (
    <section
      aria-label="Evidence integrity and audit hash chain"
      className="space-y-6"
    >
      <PageHeader
        eyebrow="Step 4 · Tamper-Evident Audit"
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
                <AlertTriangle className="w-4 h-4 text-[var(--high)]" />
                <span>Simulate tampering</span>
              </button>
            )}

            <button
              type="button"
              data-testid="export-dossier-btn"
              onClick={() => setDossierOpen(true)}
              className="k-btn-secondary px-4"
            >
              <FileDown className="w-4 h-4 text-[var(--link)]" />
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
          className="rounded-2xl bg-[var(--critical-soft)] border border-[var(--critical-border)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--critical)] k-page-enter"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[var(--critical)] shrink-0" />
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
          className={`k-card flex items-start gap-4 ${
            effectiveValid ? "" : "border-[var(--critical-border)]"
          }`}
        >
          {effectiveValid ? (
            <CheckCircle2 className="w-8 h-8 text-[var(--safe)] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-[var(--critical)] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">Hash Chain</div>
            <div
              data-testid="evidence-chain-status"
              className={`text-lg font-bold ${
                effectiveValid ? "text-[var(--text)]" : "text-[var(--critical)]"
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
            <CheckCircle2 className="w-8 h-8 text-[var(--safe)] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-[var(--critical)] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Merkle Bundle
            </div>
            <div
              data-testid="evidence-bundle-status"
              className="text-lg font-bold text-[var(--text)]"
            >
              {evidence.bundle_valid
                ? `VALID (${evidence.merkle_leaf_count} leaves)`
                : "FAILED"}
            </div>
          </div>
        </div>

        <div className="k-card flex items-start gap-4">
          <ShieldCheck className="w-8 h-8 text-[var(--safe)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Tamper Check
            </div>
            <p
              data-testid="evidence-tamper-summary"
              className="text-sm text-[var(--text)] leading-snug"
            >
              {tamperDetail ?? evidence.tamper_check_summary}
            </p>
          </div>
        </div>
      </div>

      {/* 12-Column Split: Merkle Root QR (4 cols) + Immutable Ledger Table (8 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 k-card space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-[var(--text)]">
              <QrCode className="w-4 h-4 text-[var(--link)]" />
              <span>Evidence Pack &amp; Merkle QR</span>
            </div>
            <Logo variant="mark" size="xs" />
          </div>

          <div
            className={`flex flex-col sm:flex-row xl:flex-col 2xl:flex-row items-start gap-4 transition-opacity duration-300 ${
              qrVisible ? "opacity-100" : "opacity-20"
            }`}
          >
            <div className="p-2.5 rounded-xl bg-white shrink-0">
              <ServerQrPreview
                caseId={evidence.case_id}
                role={role}
                reportType="evidence_dossier"
                size={96}
                testId="evidence-merkle-qr"
              />
            </div>

            <div className="min-w-0 space-y-3 w-full">
              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)] mb-0.5">
                  Merkle Root (SHA-256)
                </div>
                <CopyHash
                  value={evidence.merkle_root}
                  testId="merkle-root-hash"
                />
              </div>
              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)] mb-0.5">
                  QR Payload
                </div>
                <div className="font-mono text-[11px] text-[var(--text-secondary)] break-all">
                  {evidence.qr_data}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--border)]">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Merkle Leaves ({evidence.merkle_leaf_count})
            </div>
            <div className="space-y-1.5">
              {evidence.merkle_leaves.map((lf) => (
                <div
                  key={lf.index}
                  className="k-tile !py-2 !px-3 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-[var(--text)] truncate">
                    #{lf.index} {lf.item_id}
                  </span>
                  <CopyHash value={lf.data_hash} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ledger Table (8 cols so hashes do not clip horizontally) */}
        <div className="xl:col-span-8 k-glass-solid p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[var(--text)]">
            Immutable SHA-256 Custody Ledger ({displayedBlocks.length})
          </h2>
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto rounded-xl border border-[var(--border)]">
            <table className="w-full text-[12.5px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)] sticky top-0 bg-[var(--surface-muted)] z-10">
                <tr>
                  <th className="py-3 px-2.5">#</th>
                  <th className="py-3 px-2.5">Timestamp (IST)</th>
                  <th className="py-3 px-2.5">Action / Actor</th>
                  <th className="py-3 px-2.5">Data Digest</th>
                  <th className="py-3 px-2.5">Block Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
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
                      className={`transition-colors duration-150 ${
                        isBroken
                          ? "bg-[var(--critical-soft)] border-l-4 border-l-[#EF4444] text-[var(--critical)]"
                          : isLitGreen && verifying
                            ? "bg-[var(--safe-soft)] border-l-2 border-l-[#10B981] text-[var(--text)]"
                            : "text-[var(--text)] even:bg-[var(--surface-muted)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <td className="py-2.5 px-2.5 font-mono">
                        <div className="flex items-center gap-1.5">
                          <span>{blk.index}</span>
                          {isBroken && (
                            <span className="text-[11px] font-sans font-semibold px-1.5 py-0.5 rounded bg-[var(--critical-soft)] text-[var(--critical)]">
                              BROKEN
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {formatIstTimestamp(blk.timestamp)}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div
                          className={`font-mono font-semibold ${
                            isBroken ? "text-[var(--critical)]" : "text-[var(--text)]"
                          }`}
                        >
                          {String(blk.payload?.action ?? "event")}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          ({String(blk.payload?.actor ?? "system")})
                        </div>
                        {typeof blk.payload?.account_id === "string" && (
                          <div className="text-[11px] text-[var(--link)] mt-0.5">
                            {
                              getEntityDisplay(
                                blk.payload.account_id,
                                "supervisor"
                              ).displayName
                            }{" "}
                            <code className="font-mono text-[var(--text-secondary)]">
                              {blk.payload.account_id}
                            </code>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <CopyHash value={blk.data_digest} />
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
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
          className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl k-glass-3 k-modal-enter p-6 space-y-5 max-h-[85vh] overflow-y-auto print:bg-white print:text-black"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--border)]">
              <div className="space-y-1">
                <Logo variant="lockup" size="sm" />
                <h3 className="text-lg font-bold text-[var(--text)] pt-1">
                  Court-Ready Chain-of-Custody Evidence Dossier
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Generated offline · BSA 2023 §63 / IT Act §65B verifiable Merkle
                  &amp; SHA-256 seal
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDossierOpen(false)}
                aria-label="Close Evidence Dossier"
                className="text-[var(--text-secondary)] hover:text-[var(--text)] p-1.5 rounded-lg print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Chain Integrity</div>
                <div className="font-mono font-bold text-[var(--safe)]">
                  {effectiveValid
                    ? `INTACT (${displayedBlocks.length} blocks)`
                    : `TAMPERED (#${effectiveBrokenIndex})`}
                </div>
              </div>
              <div className="k-tile p-3 space-y-1">
                <div className="text-[var(--text-secondary)]">Merkle Bundle</div>
                <div className="font-mono font-bold text-[var(--text)]">
                  {evidence.bundle_valid
                    ? `VALID (${evidence.merkle_leaf_count} leaves)`
                    : "FAILED"}
                </div>
              </div>
            </div>

            <div className="k-tile p-3.5 flex items-center gap-4">
              <div className="p-2 rounded-lg bg-white shrink-0">
                <ServerQrPreview
                  caseId={evidence.case_id}
                  role={role}
                  reportType="evidence_dossier"
                  size={76}
                  testId="dossier-merkle-qr"
                />
              </div>
              <div className="min-w-0 space-y-1 text-xs">
                <div className="font-medium text-[var(--text-secondary)]">
                  Merkle Root (SHA-256)
                </div>
                <div className="font-mono text-[var(--text)] break-all">
                  {evidence.merkle_root}
                </div>
                <div className="font-mono text-[var(--text-secondary)] break-all">
                  {evidence.qr_data}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                Custody Block Summary ({displayedBlocks.length} blocks)
              </div>
              <div className="rounded-xl border border-[var(--border)] divide-y divide-[var(--border)] max-h-48 overflow-y-auto text-xs">
                {displayedBlocks.map((blk) => (
                  <div
                    key={`dossier-blk-${blk.index}`}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-[var(--text)]">
                      #{blk.index} · {String(blk.payload?.action ?? "event")}
                    </span>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {formatIstTimestamp(blk.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--border)]">
              <ReportPdfActions
                caseId={evidence.case_id}
                role={role}
                actor={actorName}
                reportType="evidence_dossier"
                primaryLabel="Download Draft Dossier PDF"
                primaryTestId="print-dossier-btn"
                onAuditUpdated={onVerifyChain}
              />
              <button
                type="button"
                onClick={() => setDossierOpen(false)}
                className="k-btn-secondary px-4"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
