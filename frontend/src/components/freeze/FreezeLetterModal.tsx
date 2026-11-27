import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Loader2, Lock, Mail, Send, X } from "lucide-react";
import {
  downloadFreezeDispatchEml,
  extractApiError,
  fetchDispatchOutbox,
  sendFreezeDispatch,
} from "../../api/client";
import type {
  DispatchOutboxRecord,
  DispatchTargetBank,
  FreezeItem,
  Role,
} from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { canApproveFreezes } from "../../utils/rbac";
import { Logo } from "../common/Logo";
import { ReportPdfActions, ServerQrPreview } from "../common/ReportPdfActions";
import { emitToast } from "../common/Toast";

const FALLBACK_NODAL_MAP: Record<string, string> = {
  "Deccan Union Bank": "nodal.cyber@deccanunion.example",
  "Kaveri Co-operative Bank": "nodal.cyber@kavericob.example",
  "Bharat Nagarik Bank": "nodal.cyber@bharatnagarik.example",
  "Pragati Small Finance Bank": "nodal.cyber@pragatisefb.example",
};

function defaultNodalEmail(bankName: string, role: Role): string {
  const raw =
    FALLBACK_NODAL_MAP[bankName] ??
    `nodal.cyber@${bankName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "institution"}.example`;
  if (role === "viewer") {
    const [, domain] = raw.split("@");
    return `no***@${domain ?? "institution.example"}`;
  }
  return raw;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface FreezeLetterModalProps {
  bankName: string;
  caseId: string;
  items: FreezeItem[];
  totalHeld: number;
  approvedCount?: number;
  role: Role;
  actorName?: string;
  onAuditUpdated?: () => Promise<void> | void;
  onDispatched?: (record: DispatchOutboxRecord) => void;
  onClose: () => void;
}

export const FreezeLetterModal: React.FC<FreezeLetterModalProps> = ({
  bankName,
  caseId,
  items,
  totalHeld,
  approvedCount = 0,
  role,
  actorName = "Supervisor",
  onAuditUpdated,
  onDispatched,
  onClose,
}) => {
  const issuedIso = useMemo(() => new Date().toISOString(), []);
  const issuedIst = useMemo(() => formatIstTimestamp(issuedIso), [issuedIso]);
  const isSupervisor = canApproveFreezes(role);
  const isViewer = role === "viewer";

  const [recipientEmail, setRecipientEmail] = useState<string>(() =>
    defaultNodalEmail(bankName, role)
  );
  const [deliveryMode, setDeliveryMode] = useState<"local_outbox" | "smtp">(
    "local_outbox"
  );
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [smtpHost, setSmtpHost] = useState<string | null>(null);
  const [bankTarget, setBankTarget] = useState<DispatchTargetBank | null>(null);
  const [dispatchNote, setDispatchNote] = useState("");
  const [downloadingEml, setDownloadingEml] = useState(false);
  const [sendingDispatch, setSendingDispatch] = useState(false);
  const [dispatchErr, setDispatchErr] = useState<string | null>(null);
  const [lastDispatch, setLastDispatch] =
    useState<DispatchOutboxRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchDispatchOutbox(caseId)
      .then((res) => {
        if (cancelled) return;
        setSmtpConfigured(res.smtp_configured);
        setSmtpHost(res.smtp_host);
        const match = res.targets.find((t) => t.bank_name === bankName) ?? null;
        setBankTarget(match);
        if (match?.nodal_email) {
          setRecipientEmail(match.nodal_email);
        }
        const existing = res.dispatches.find((d) => d.bank_name === bankName);
        if (existing) setLastDispatch(existing);
      })
      .catch(() => {
        // Offline/unit-test environments fall back cleanly to synthetic default email.
      });
    return () => {
      cancelled = true;
    };
  }, [caseId, bankName]);

  const effectiveApprovedCount = bankTarget?.approved_count ?? approvedCount;
  const canDispatchOfficial = isSupervisor && effectiveApprovedCount > 0;

  const handleDownloadEml = async () => {
    setDispatchErr(null);
    setDownloadingEml(true);
    try {
      const { blob, filename } = await downloadFreezeDispatchEml(caseId, {
        bank_name: bankName,
        recipient_email: isViewer ? undefined : recipientEmail,
        note: dispatchNote,
        actor: actorName,
      });
      triggerBlobDownload(blob, filename);
      emitToast({
        title: "EML Dispatch Packet Downloaded",
        detail: `${filename} ready for mail relay or offline courier`,
        tone: "success",
      });
      if (onAuditUpdated) await onAuditUpdated();
    } catch (err) {
      setDispatchErr(extractApiError(err));
    } finally {
      setDownloadingEml(false);
    }
  };

  const handleDispatchOrder = async () => {
    setDispatchErr(null);
    setSendingDispatch(true);
    try {
      const rec = await sendFreezeDispatch(caseId, {
        bank_name: bankName,
        mode: deliveryMode,
        recipient_email: recipientEmail,
        note: dispatchNote,
        actor: actorName,
      });
      setLastDispatch(rec);
      onDispatched?.(rec);
      emitToast({
        title: "Signed Freeze Order Dispatched",
        detail: `${rec.dispatch_id} delivered to ${rec.recipient_email}`,
        tone: "success",
      });
      if (onAuditUpdated) await onAuditUpdated();
    } catch (err) {
      setDispatchErr(extractApiError(err));
    } finally {
      setSendingDispatch(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="freeze-letter-title"
      data-testid="freeze-letter-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl k-glass-3 k-modal-enter p-6 space-y-5 my-auto"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <Logo variant="lockup" size="sm" />
            <div className="h-8 w-px bg-white/[0.1]" />
            <div>
              <div className="text-xs font-medium text-[#22D3EE]">
                Draft request prepared with KAUTILYA
              </div>
              <h3
                id="freeze-letter-title"
                className="text-lg font-bold text-[#F1F5F9]"
              >
                Freeze Request Letter — {bankName}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close freeze letter"
            className="p-2 rounded-xl bg-[#162033] text-[#8A9BB3] hover:text-[#F1F5F9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="k-tile p-5 space-y-4 text-sm text-[#CBD5E1]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div>
                <span className="text-[#8A9BB3]">To: </span>
                <strong className="text-[#F1F5F9]">
                  Nodal Officer, {bankName}
                </strong>
              </div>
              <div>
                <span className="text-[#8A9BB3]">Case ID: </span>
                <code className="font-mono text-[#F1F5F9]">{caseId}</code>
              </div>
              <div>
                <span className="text-[#8A9BB3]">Timestamp: </span>
                <span className="font-mono text-[#F1F5F9]">{issuedIst}</span>
              </div>
              <div>
                <span className="text-[#8A9BB3]">Total Freeze Amount: </span>
                <strong className="font-mono text-[#10B981]">
                  {formatINR(totalHeld)}
                </strong>
              </div>
              <div>
                <span className="text-[#8A9BB3]">Dataset Notice: </span>
                <span className="font-mono text-[#FCD34D]">
                  SYNTHETIC DEMO DATA
                </span>
              </div>
            </div>

            <ServerQrPreview
              caseId={caseId}
              role={role}
              reportType="freeze_letter"
              bankName={bankName}
              size={80}
              testId="freeze-letter-qr"
            />
          </div>

          <p className="text-xs leading-relaxed text-[#CBD5E1]">
            <strong>Legal Basis:</strong> Pursuant to Section 106 and Section 94
            of the Bharatiya Nagarik Suraksha Sanhita (BNSS, 2023), read with
            Sections 4 &amp; 5 of the Prevention of Money-Laundering Act (PMLA,
            2002) and FIU-IND cyber-fraud reporting directions, please mark an
            immediate debit freeze / lien on the suspected mule or suspected
            collector accounts listed below pending supervisory adjudication.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-[#8A9BB3] border-b border-white/[0.08]">
                <tr>
                  <th className="py-2 pr-3">Account Holder</th>
                  <th className="py-2 pr-3">Node ID</th>
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">IFSC</th>
                  <th className="py-2 text-right">Held Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {items.map((item) => {
                  const info = getEntityDisplay(item.account_id, role);
                  return (
                    <tr key={item.account_id} className="text-[#F1F5F9]">
                      <td className="py-2 pr-3 font-medium">
                        {info.displayName}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[#8A9BB3]">
                        {info.idTag}
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {info.maskedAccount ?? info.idTag}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[#CBD5E1]">
                        {info.ifscCode ?? "—"}
                      </td>
                      <td className="py-2 font-mono text-right font-semibold">
                        {formatINR(item.balance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <ReportPdfActions
            caseId={caseId}
            role={role}
            actor={actorName}
            reportType="freeze_letter"
            bankName={bankName}
            primaryLabel="Download Draft A4 PDF"
            primaryTestId="download-freeze-letter-pdf-btn"
            onAuditUpdated={onAuditUpdated}
          />
          <button
            type="button"
            onClick={onClose}
            className="k-btn-secondary"
          >
            Close
          </button>
        </div>

        {/* Supervisor-Gated Nodal Bank Dispatch Section */}
        <div
          data-testid="freeze-dispatch-panel"
          className="rounded-xl border border-white/[0.08] bg-[#0B1220]/90 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#22D3EE]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
                Supervisor-Gated Nodal Officer Dispatch
              </span>
            </div>
            <span
              className={
                canDispatchOfficial
                  ? "k-chip-success text-[11px] font-medium px-2.5 py-0.5 rounded-full"
                  : "k-chip-warning text-[11px] font-medium px-2.5 py-0.5 rounded-full"
              }
            >
              {effectiveApprovedCount > 0
                ? `${effectiveApprovedCount}/${items.length} Approved`
                : "Approve freeze hold first to unlock dispatch"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <label
                htmlFor="nodal-recipient-input"
                className="block text-[11px] font-medium text-[#8A9BB3]"
              >
                Bank Nodal Officer Address (Synthetic .example)
              </label>
              <input
                id="nodal-recipient-input"
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                disabled={isViewer}
                className="w-full h-9 px-3 text-xs font-mono disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dispatch-mode-select"
                className="block text-[11px] font-medium text-[#8A9BB3]"
              >
                Dispatch Channel
              </label>
              <select
                id="dispatch-mode-select"
                value={deliveryMode}
                onChange={(e) =>
                  setDeliveryMode(e.target.value as "local_outbox" | "smtp")
                }
                disabled={!isSupervisor}
                className="w-full h-9 px-3 text-xs disabled:opacity-60"
              >
                <option value="local_outbox">
                  Air-Gapped Local Outbox (Zero Network)
                </option>
                <option value="smtp" disabled={!smtpConfigured}>
                  {smtpConfigured
                    ? `Configured SMTP Relay (${smtpHost})`
                    : "Configured SMTP Relay (Set KAUTILYA_SMTP_HOST)"}
                </option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dispatch-note-input"
              className="block text-[11px] font-medium text-[#8A9BB3]"
            >
              Optional Dispatch Reference / Covering Note
            </label>
            <input
              id="dispatch-note-input"
              type="text"
              value={dispatchNote}
              onChange={(e) => setDispatchNote(e.target.value)}
              disabled={isViewer}
              placeholder="e.g., URGENT BNSS s.106 debit freeze requisition; retain lien pending SHO dossier"
              className="w-full h-9 px-3 text-xs disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-testid="download-dispatch-eml-btn"
              disabled={isViewer || downloadingEml}
              title={
                isViewer
                  ? "Viewer role cannot export bank dispatch packets"
                  : "Download RFC 5322 .eml packet with attached A4 PDF"
              }
              onClick={() => void handleDownloadEml()}
              className="k-btn-secondary !h-9 !px-3 text-xs disabled:opacity-50"
            >
              {downloadingEml ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#22D3EE]" />
              )}
              <span>Download .eml Packet</span>
            </button>

            <button
              type="button"
              data-testid="dispatch-freeze-email-btn"
              disabled={!canDispatchOfficial || sendingDispatch}
              title={
                !isSupervisor
                  ? "Supervisor role required to dispatch official freeze orders"
                  : effectiveApprovedCount === 0
                    ? "Approve at least one freeze hold for this bank first"
                    : "Sign and dispatch freeze order to Nodal Officer"
              }
              onClick={() => void handleDispatchOrder()}
              className="k-btn-primary !h-9 !px-4 text-xs disabled:opacity-50"
            >
              {sendingDispatch ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSupervisor ? (
                <Send className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>
                {sendingDispatch
                  ? "Dispatching..."
                  : "Dispatch Signed Order"}
              </span>
            </button>
          </div>

          {dispatchErr && (
            <div className="text-xs text-[#FCA5A5] bg-[#7F1D1D]/30 border border-[#EF4444]/40 rounded-lg px-3 py-2">
              {dispatchErr}
            </div>
          )}

          {lastDispatch && (
            <div
              data-testid="modal-dispatch-receipt"
              className="rounded-lg border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-[#6EE7B7] font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{lastDispatch.delivery_status}</span>
                </span>
                <code className="font-mono text-[11px]">
                  {lastDispatch.dispatch_id}
                </code>
              </div>
              <div className="text-[#CBD5E1] font-mono text-[11px] break-all">
                To: {lastDispatch.recipient_email} | PDF SHA-256:{" "}
                {lastDispatch.pdf_sha256.slice(0, 16)}…
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
