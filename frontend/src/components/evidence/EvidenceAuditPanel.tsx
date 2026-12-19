import React, { useEffect, useRef, useState } from "react";
import { SourceDocuments } from "./SourceDocuments";
import { VerifyDocument } from "./VerifyDocument";
import { downloadCaseBundle, fetchReportPdfBlob, extractApiError } from "../../api/client";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileDown,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import type {
  AuditBlockItem,
  EvidenceAuditResponse,
  Role,
} from "../../api/types";
import { formatIstTimestamp } from "../../utils/entityDirectory";
import { Logo } from "../common/Logo";
import { ReportPdfActions, ServerQrPreview } from "../common/ReportPdfActions";
import { emitToast } from "../common/Toast";
import { Tooltip } from "../common/Tooltip";
import { AccountChip, HashChip } from "../forensic/primitives";

interface EvidenceAuditPanelProps {
  evidence: EvidenceAuditResponse;
  role?: Role;
  actorName?: string;
  onVerifyChain?: () => Promise<void>;
}

/**
 * Display-only classification of who produced a custody block. Nothing is
 * hidden: the raw actor name is always shown next to the label. Adjust these
 * two patterns if your audit log uses different actor or action names.
 */
const SYSTEM_ACTOR = /^(system|kautilya|pipeline|scheduler)$|agent$/i;
const DECISION_ACTION = /(approv|reject|sign|freeze|checker|maker|dispatch|release)/i;

type BlockSource = "decision" | "officer" | "system";

function blockSource(blk: AuditBlockItem): BlockSource {
  const actor = String(blk.payload?.actor ?? "system").trim();
  if (SYSTEM_ACTOR.test(actor)) return "system";
  return DECISION_ACTION.test(String(blk.payload?.action ?? ""))
    ? "decision"
    : "officer";
}

const SOURCE_LABEL: Record<BlockSource, string> = {
  decision: "Officer decision",
  officer: "Officer action",
  system: "System analysis",
};

const ROW_H = 52;
const VIEW_H = 460;
const WINDOW_AT = 80;
const OVERSCAN = 8;

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)]";

const SHA256_PRIMES = (() => {
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n += 1) {
    let isPrime = true;
    for (let d = 2; d * d <= n; d += 1) {
      if (n % d === 0) {
        isPrime = false;
        break;
      }
    }
    if (isPrime) primes.push(n);
  }
  return primes;
})();

const SHA256_INIT = SHA256_PRIMES.slice(0, 8).map(
  (p) => Math.floor((Math.sqrt(p) % 1) * 0x100000000) >>> 0
);
const SHA256_K = SHA256_PRIMES.map(
  (p) => Math.floor((Math.cbrt(p) % 1) * 0x100000000) >>> 0
);

function rotr(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

/** Synchronous FIPS 180-4 SHA-256 for the local client-side tamper test. */
function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const hash = [...SHA256_INIT];
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return hash.map((v) => v.toString(16).padStart(8, "0")).join("");
}

// Reset every local preview, dialog and simulation together when the case changes.
export const EvidenceAuditPanel: React.FC<EvidenceAuditPanelProps> = (props) => (
  <CaseEvidencePanel key={props.evidence.case_id} {...props} />
);

const CaseEvidencePanel: React.FC<EvidenceAuditPanelProps> = ({
  evidence,
  role = "supervisor",
  actorName,
  onVerifyChain,
}) => {
  const [verifying, setVerifying] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfStatus, setPdfStatus] = useState("");
  const downloadCasePdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setPdfStatus("");
    const start = performance.now();
    try {
      const { blob, filename } = await fetchReportPdfBlob(evidence.case_id, {reportType: "evidence_dossier"});
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      setPdfStatus(`Draft ready in ${((performance.now()-start)/1000).toFixed(2)} s`);
    } catch {
      setPdfStatus("PDF unavailable. Check source integrity and case access.");
    } finally {
      setPdfBusy(false);
    }
  };
  const [exportingBundle, setExportingBundle] = useState(false);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const exportLock = useRef(false);
  const exportBundle = async () => {
    if (exportLock.current || role !== "supervisor") return;
    exportLock.current = true;
    setExportingBundle(true);
    setBundleError(null);
    try {
      const blob = await downloadCaseBundle(evidence.case_id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "Kautilya_Evidence_Bundle.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (mounted.current) emitToast({ title: "Evidence bundle downloaded", detail: "Signed reports, ledger, graph and offline verification included.", tone: "success" });
    } catch (error) {
      if (mounted.current) setBundleError(extractApiError(error));
    } finally {
      exportLock.current = false;
      if (mounted.current) setExportingBundle(false);
    }
  };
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
  const [scrollTop, setScrollTop] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const displayedBlocks = tamperedCopy ?? evidence.blocks;
  const effectiveValid = tamperedIndex === null && evidence.chain_valid;
  const effectiveBrokenIndex = tamperedIndex ?? evidence.tampered_index;

  const counts = displayedBlocks.reduce(
    (acc, blk) => {
      acc[blockSource(blk)] += 1;
      return acc;
    },
    { decision: 0, officer: 0, system: 0 } as Record<BlockSource, number>
  );
  const officerTotal = counts.decision + counts.officer;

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
      } else {
        const delay = Math.max(8, Math.min(70, Math.floor(1800 / total)));
        for (let i = 1; i <= total; i += 1) {
          await new Promise((r) => window.setTimeout(r, delay));
          if (!mounted.current) return;
          setLitBlockCount(i);
        }
      }
      setQrVisible(true);
      emitToast({
        title: effectiveValid
          ? "Custody Chain Verified"
          : "Tamper Alert Active",
        detail: `${total} SHA-256 block(s) inspected`,
        tone: effectiveValid ? "success" : "warning",
      });
    } finally {
      if (mounted.current) {
        setVerifying(false);
        setQrVisible(true);
      }
    }
  };

  const handleSimulateTampering = () => {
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
    const mutatedDigest = sha256HexSync(JSON.stringify(tamperedPayload));
    copy[targetIdx] = {
      ...target,
      payload: tamperedPayload,
      data_digest: mutatedDigest,
    };

    let brokenAt: number | null = null;
    for (let i = 0; i < copy.length; i += 1) {
      if (copy[i].data_digest !== evidence.blocks[i].data_digest) {
        brokenAt = i;
        break;
      }
      if (i > 0 && copy[i].prev_hash !== copy[i - 1].block_hash) {
        brokenAt = i;
        break;
      }
    }

    // Report the block's own index, which is what the ledger rows compare to.
    const brokenBlockIndex = copy[brokenAt ?? targetIdx].index;
    setTamperedCopy(copy);
    setTamperedIndex(brokenBlockIndex);
    setTamperDetail(
      `Client-side verification detected digest mismatch at block #${brokenBlockIndex} (server chain untouched).`
    );
    emitToast({
      title: "Tamper Simulation Triggered",
      detail: `Digest mismatch caught at block #${brokenBlockIndex}`,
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

  const chainText = effectiveValid
    ? `INTACT (${displayedBlocks.length} blocks)`
    : `TAMPERED at #${effectiveBrokenIndex}`;
  const bundleText = evidence.bundle_valid
    ? `VALID (${evidence.merkle_leaf_count} leaves)`
    : "FAILED";

  const windowed = displayedBlocks.length > WINDOW_AT;
  const first = windowed
    ? Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN)
    : 0;
  const last = windowed
    ? Math.min(
      displayedBlocks.length,
      Math.ceil((scrollTop + VIEW_H) / ROW_H) + OVERSCAN
    )
    : displayedBlocks.length;
  const visibleBlocks = displayedBlocks.slice(first, last);

  const statusIcon = (ok: boolean) =>
    ok ? (
      <CheckCircle2 className="w-5 h-5 text-[var(--safe)] shrink-0" aria-hidden="true" />
    ) : (
      <ShieldAlert className="w-5 h-5 text-[var(--critical)] shrink-0" aria-hidden="true" />
    );

  return (
    <section
      aria-label="Evidence integrity and audit hash chain"
      className="space-y-4 evidence-page"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2">
            <h1 className="text-title font-semibold text-[var(--text)]">Evidence &amp; Audit Integrity</h1>
            <Tooltip term="Hash Chain" />
          </div>
          <p className="text-body text-[var(--text-secondary)]">
            Every action on this case is recorded as a SHA-256 custody block, so an officer, a bank or a court can check what was done, by whom and that the record has not changed since.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tamperedCopy ? (
            <button
              type="button"
              data-testid="restore-chain-btn"
              onClick={handleRestore}
              className="k-btn-primary px-3"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restore</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="simulate-tampering-btn"
              disabled={evidence.blocks.length === 0}
              onClick={handleSimulateTampering}
              className="k-btn-secondary px-3"
            >
              <AlertTriangle className="w-4 h-4 text-[var(--high)]" />
              <span>Simulate tampering</span>
            </button>
          )}
          <button type="button" className="k-btn-primary px-3" disabled={pdfBusy}
            onClick={() => void downloadCasePdf()} title="Transfer trail, evidence inventory, file hashes and custody history">
            <FileDown className="h-4 w-4" />{pdfBusy ? "Preparing PDF…" : "Download draft case PDF"}
          </button>
          {pdfStatus && <span role="status" className="text-xs">{pdfStatus}</span>}
          <button
            type="button"
            data-testid="export-dossier-btn"
            onClick={() => setDossierOpen(true)}
            className="k-btn-secondary px-3"
          >
            <FileDown className="w-4 h-4 text-[var(--link)]" />
            <span>Export court dossier</span>
          </button>
        </div>
      </header>

      <section className={`${PANEL} p-4 flex flex-wrap items-center justify-between gap-3`} aria-label="Case bundle export">
        <div>
          <h2 className="font-semibold text-[var(--text)]">Complete evidence bundle</h2>
          <p className="text-[12px] text-[var(--text-secondary)]">Sign and download all four report types, ledger CSV, graph PNG, audit verification and Merkle proofs.</p>
          <p className="text-[12px] text-[var(--text-secondary)]">Requires supervisor access and an independently approved freeze request. Uses the configured signing certificate.</p>
          {bundleError && <p role="alert" className="mt-2 text-[var(--critical-text)]">{bundleError}</p>}
        </div>
        <button type="button" data-testid="export-case-bundle-btn" disabled={role !== "supervisor" || exportingBundle} aria-busy={exportingBundle} onClick={() => void exportBundle()} className="k-btn-primary px-3 disabled:opacity-50">
          <FileDown className="h-4 w-4" />
          <span>{exportingBundle ? "Signing & packaging…" : "Export Case Bundle"}</span>
        </button>
      </section>

      <VerifyDocument key={`verify-${evidence.case_id}`} />
      <SourceDocuments
        key={`sources-${evidence.case_id}`}
        caseId={evidence.case_id}
        role={role}
      />

      {tamperDetail && (
        <div
          data-testid="tamper-alert-banner"
          role="alert"
          className="rounded-md bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3 py-2 flex flex-wrap items-center justify-between gap-3 text-body text-[var(--critical)]"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{tamperDetail}</span>
          </div>
          <button
            type="button"
            onClick={handleRestore}
            className="k-btn-secondary px-3 text-label"
          >
            Restore intact chain
          </button>
        </div>
      )}

      {/* Three verification statuses in one row */}
      <div
        className={`${PANEL} grid grid-cols-1 md:grid-cols-[1fr_1fr_1.5fr_auto] md:divide-x divide-y md:divide-y-0 divide-[var(--border)] ${effectiveValid ? "" : "!border-[var(--critical-border)]"
          }`}
      >
        <div className="flex items-center gap-3 px-4 py-3">
          {statusIcon(effectiveValid)}
          <div>
            <div className="text-label text-[var(--text-secondary)]">Hash chain</div>
            <div
              data-testid="evidence-chain-status"
              className={`text-section font-semibold ${effectiveValid ? "text-[var(--text)]" : "text-[var(--critical)]"
                }`}
            >
              {chainText}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          {statusIcon(evidence.bundle_valid)}
          <div>
            <div className="text-label text-[var(--text-secondary)]">Merkle bundle</div>
            <div
              data-testid="evidence-bundle-status"
              className="text-section font-semibold text-[var(--text)]"
            >
              {bundleText}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <ShieldCheck className="w-5 h-5 text-[var(--safe)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-label text-[var(--text-secondary)]">Tamper check</div>
            <p
              data-testid="evidence-tamper-summary"
              className="text-body text-[var(--text)] leading-snug"
            >
              {tamperDetail ?? evidence.tamper_check_summary}
            </p>
          </div>
        </div>
        <div className="flex items-center px-4 py-3">
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleVerify()}
            className="k-btn-primary px-3 w-full md:w-auto"
          >
            <RefreshCw className={`w-4 h-4 ${verifying ? "animate-spin" : ""}`} />
            <span>{verifying ? "Verifying..." : "Verify chain"}</span>
          </button>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body text-[var(--text)]">
        <span>
          {displayedBlocks.length} blocks recorded: {counts.system} by system
          analysis, {officerTotal} by named officers.
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--gate-text)]">
          <UserCheck className="w-4 h-4" aria-hidden="true" />
          {counts.decision} officer {counts.decision === 1 ? "decision" : "decisions"}
        </span>
      </p>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <section aria-label="Custody ledger" className={`${PANEL} p-4 space-y-3`}>
          <h3 className="text-section font-semibold text-[var(--text)]">
            Custody ledger ({displayedBlocks.length})
          </h3>
          <div
            onScroll={(e) => windowed && setScrollTop(e.currentTarget.scrollTop)}
            style={{ maxHeight: VIEW_H }}
            className="relative overflow-auto rounded border border-[var(--border)]"
          >
            <table className="w-full text-body text-left tabular-nums">
              <thead className="text-label font-medium text-[var(--text-secondary)] sticky top-0 bg-[var(--surface-muted)] z-10">
                <tr>
                  <th scope="col" className="h-8 px-2.5 w-14">#</th>
                  <th scope="col" className="h-8 px-2.5">Logged at (IST)</th>
                  <th scope="col" className="h-8 px-2.5">Action and actor</th>
                  <th scope="col" className="h-8 px-2.5">Source</th>
                  <th scope="col" className="h-8 px-2.5">Data digest</th>
                  <th scope="col" className="h-8 px-2.5">Block hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {first > 0 && (
                  <tr aria-hidden="true" style={{ height: first * ROW_H }}>
                    <td colSpan={6} />
                  </tr>
                )}
                {visibleBlocks.map((blk, offset) => {
                  const rowIdx = first + offset;
                  const isBroken = effectiveBrokenIndex === blk.index;
                  const isLit =
                    !isBroken && effectiveValid && verifying && rowIdx < litBlockCount;
                  const source = blockSource(blk);
                  const accountId =
                    typeof blk.payload?.account_id === "string"
                      ? blk.payload.account_id
                      : null;
                  return (
                    <tr
                      key={blk.index}
                      data-testid={
                        isBroken
                          ? "tampered-block-row"
                          : `evidence-block-${blk.index}`
                      }
                      style={{ height: ROW_H }}
                      className={
                        isBroken
                          ? "bg-[var(--critical-soft)] shadow-[inset_3px_0_0_var(--critical)] text-[var(--critical)]"
                          : isLit
                            ? "bg-[var(--safe-soft)] shadow-[inset_2px_0_0_var(--safe)] text-[var(--text)]"
                            : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                      }
                    >
                      <td className="px-2.5">
                        <span>{blk.index}</span>
                        {isBroken && (
                          <span className="ml-1.5 text-meta font-semibold">
                            BROKEN
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 text-label text-[var(--text-secondary)] whitespace-nowrap">
                        {formatIstTimestamp(blk.timestamp)}
                      </td>
                      <td className="px-2.5 max-w-[260px]">
                        <div className="font-mono text-label font-semibold truncate">
                          {String(blk.payload?.action ?? "event")}
                        </div>
                        <div className="flex items-center gap-1.5 text-meta text-[var(--text-secondary)] truncate">
                          <span>{String(blk.payload?.actor ?? "system")}</span>
                          {accountId && (
                            <AccountChip accountId={accountId} role={role} />
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-label ${source === "decision"
                            ? "font-medium text-[var(--gate-text)]"
                            : "text-[var(--text-secondary)]"
                            }`}
                        >
                          {source === "system" ? (
                            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {SOURCE_LABEL[source]}
                        </span>
                      </td>
                      <td className="px-2.5 whitespace-nowrap">
                        <HashChip hash={blk.data_digest} label="Digest" />
                      </td>
                      <td className="px-2.5 whitespace-nowrap">
                        <HashChip hash={blk.block_hash} label="Block" />
                      </td>
                    </tr>
                  );
                })}
                {last < displayedBlocks.length && (
                  <tr
                    aria-hidden="true"
                    style={{ height: (displayedBlocks.length - last) * ROW_H }}
                  >
                    <td colSpan={6} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside aria-label="Evidence seal" className="space-y-4">
          <section className={`${PANEL} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-section font-semibold text-[var(--text)]">
                Evidence seal
              </h3>
              <Logo variant="mark" size="xs" />
            </div>
            <div
              className={`flex items-start gap-3 transition-opacity duration-150 ${qrVisible ? "opacity-100" : "opacity-20"
                }`}
            >
              <div className="p-2 rounded bg-white shrink-0">
                <ServerQrPreview
                  caseId={evidence.case_id}
                  role={role}
                  reportType="evidence_dossier"
                  size={96}
                  testId="evidence-merkle-qr"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-label text-[var(--text-secondary)]">
                  Merkle root (SHA-256)
                </div>
                <HashChip
                  hash={evidence.merkle_root}
                  prefixChars={8}
                  suffixChars={6}
                  data-testid="merkle-root-hash"
                />
              </div>
            </div>
            <details className="text-label">
              <summary className="cursor-pointer text-[var(--link)]">QR payload</summary>
              <div className="mt-1 font-mono text-meta text-[var(--text-secondary)] break-all">
                {evidence.qr_data}
              </div>
            </details>
            <details className="text-label">
              <summary className="cursor-pointer text-[var(--link)]">
                Merkle leaves ({evidence.merkle_leaf_count})
              </summary>
              <ul className="mt-1 divide-y divide-[var(--border)]">
                {evidence.merkle_leaves.map((lf) => (
                  <li
                    key={lf.index}
                    className="min-h-row flex items-center justify-between gap-2"
                  >
                    <span className="font-mono truncate text-[var(--text)]">
                      #{lf.index} {lf.item_id}
                    </span>
                    <HashChip hash={lf.data_hash} />
                  </li>
                ))}
              </ul>
            </details>
          </section>

          <section className={`${PANEL} p-4 space-y-2`}>
            <h3 className="text-section font-semibold text-[var(--text)]">
              How to read this record
            </h3>
            <p className="text-label text-[var(--text)] leading-relaxed">
              Each block stores a SHA-256 fingerprint of its record and the
              fingerprint of the block before it. Change one character and the
              fingerprint changes completely, and every later block stops
              matching, so an edit or a deletion shows.
            </p>
            <p className="text-label text-[var(--text-secondary)] leading-relaxed">
              A matching fingerprint shows the record is unchanged since it was
              logged. It does not show the record is correct: that rests on the
              rules applied and the officers who approved. A supervisor-signed
              dossier PDF carries a PKCS#7 signature that can be checked
              separately.
            </p>
          </section>
        </aside>
      </div>

      {dossierOpen && (
        <Dialog.Root open onOpenChange={(open) => !open && setDossierOpen(false)}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
            <Dialog.Content
              data-testid="evidence-dossier-modal"
              aria-label="Court-Ready Evidence Dossier"
              aria-describedby={undefined}
              className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-2xl max-h-[85vh] overflow-y-auto k-glass-3 p-6 space-y-4 tabular-nums print:bg-white print:text-black"
            >
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--border)]">
                <div className="space-y-1">
                  <Logo variant="lockup" size="sm" />
                  <Dialog.Title className="text-section font-semibold text-[var(--text)] pt-1">
                    Court-ready chain-of-custody evidence dossier
                  </Dialog.Title>
                  <p className="text-label text-[var(--text-secondary)]">
                    Generated offline with a Merkle and SHA-256 seal. Built to
                    support an electronic-record certificate under BSA 2023 §63;
                    confirm the requirements with a legal source.
                  </p>
                </div>
                <Dialog.Close
                  aria-label="Close Evidence Dossier"
                  className="text-[var(--text-secondary)] hover:text-[var(--text)] p-1.5 rounded print:hidden"
                >
                  <X className="w-4 h-4" />
                </Dialog.Close>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-label">
                <div>
                  <dt className="text-[var(--text-secondary)]">Chain integrity</dt>
                  <dd
                    className={`font-semibold ${effectiveValid ? "text-[var(--safe)]" : "text-[var(--critical)]"
                      }`}
                  >
                    {chainText}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Merkle bundle</dt>
                  <dd className="font-semibold text-[var(--text)]">{bundleText}</dd>
                </div>
              </dl>

              <div className="flex items-center gap-4 py-3 border-y border-[var(--border)]">
                <div className="p-2 rounded bg-white shrink-0">
                  <ServerQrPreview
                    caseId={evidence.case_id}
                    role={role}
                    reportType="evidence_dossier"
                    size={76}
                    testId="dossier-merkle-qr"
                  />
                </div>
                <div className="min-w-0 space-y-1 text-label">
                  <div className="text-[var(--text-secondary)]">Merkle root (SHA-256)</div>
                  <div className="font-mono text-[var(--text)] break-all">
                    {evidence.merkle_root}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-label font-medium text-[var(--text-secondary)]">
                  Custody blocks ({displayedBlocks.length})
                </h4>
                <ul className="rounded border border-[var(--border)] divide-y divide-[var(--border)] max-h-48 overflow-y-auto text-label">
                  {displayedBlocks.map((blk) => (
                    <li
                      key={`dossier-blk-${blk.index}`}
                      className="px-3 py-1.5 flex items-center justify-between gap-3"
                    >
                      <span className="font-mono text-[var(--text)]">
                        #{blk.index} {String(blk.payload?.action ?? "event")}
                      </span>
                      <span className="text-[var(--text-secondary)] whitespace-nowrap">
                        {SOURCE_LABEL[blockSource(blk)]}, {formatIstTimestamp(blk.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[var(--border)]">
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
                  className="k-btn-secondary px-3"
                >
                  Close
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </section>
  );
};
