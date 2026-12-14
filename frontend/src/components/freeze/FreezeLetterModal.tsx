import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Download,
  GitBranch,
  Loader2,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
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
import {
  formatIstTimestamp,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { canApproveFreezes } from "../../utils/rbac";
import { Logo } from "../common/Logo";
import { ReportPdfActions, ServerQrPreview } from "../common/ReportPdfActions";
import { emitToast } from "../common/Toast";
import { Money } from "../forensic/primitives";

function splitBankLabelLines(name: string, maxCharsPerLine = 20): string[] {
  const clean = name.trim();
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 2) {
    return [lines[0], lines.slice(1).join(" ")];
  }
  return lines;
}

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

/**
 * Concise, plain-English rationale so Bank Nodal Officers can verify
 * why each account requires an immediate BNSS §106 debit freeze.
 */
function buildAccountFreezeRationale(item: FreezeItem): string {
  return `${item.risk_level || (item.risk >= 50 ? "HIGH" : item.risk >= 30 ? "MEDIUM" : "LOW")} priority (${item.risk.toFixed(1)}/100): ledger-attributed funds require review against the supplied transactions and bank confirmation.`;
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
  const [demoGmail, setDemoGmail] = useState(false);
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
        setDemoGmail(Boolean(res.demo_gmail));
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
  }, [caseId, bankName, approvedCount]);

  const effectiveApprovedCount = bankTarget?.approved_count ?? approvedCount;
  const canDispatchOfficial = isSupervisor && effectiveApprovedCount > 0;
  const bankLabelLines = useMemo(() => splitBankLabelLines(bankName), [bankName]);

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
        title: "EML dispatch packet downloaded",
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
        title: "Signed freeze order dispatched",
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

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previous?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const panel = panelRef.current;
      if (e.key !== "Tab" || !panel) return;
      const nodes = panel.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled)"
      );
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const blockedReason = !isSupervisor
    ? "Only a supervisor can dispatch"
    : effectiveApprovedCount === 0
      ? "Approve the hold first"
      : null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="freeze-letter-title"
      data-testid="freeze-letter-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] backdrop-blur-[6px] flex items-center justify-center p-4"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-float)] focus:outline-none tabular-nums"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Logo variant="lockup" size="sm" />
            <div className="h-7 w-px bg-[var(--hairline)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--violet)]">
                {effectiveApprovedCount > 0
                  ? "PKCS#7 signed bank freeze order"
                  : "Draft bank requisition prepared with Kautilya"}
              </div>
              <h3
                id="freeze-letter-title"
                className="truncate text-[15px] font-semibold text-[var(--ink)]"
              >
                Freeze request letter — {bankName}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close freeze letter"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable A4 Preview + Dispatch Form */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {/* A4 Document Hero */}
          <div className="rounded-[var(--r-panel)] border border-[var(--hairline-strong)] bg-[var(--paper)] p-5 space-y-4 text-[13px] text-[var(--ink)]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--hairline)] pb-3.5">
              <div className="space-y-1 text-[12px]">
                <div>
                  <span className="text-[var(--ink-muted)]">To: </span>
                  <strong className="text-[var(--ink)]">
                    Nodal Officer, {bankName}
                  </strong>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">Case ID: </span>
                  <code className="font-mono text-[var(--ink)]">{caseId}</code>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">Logged at: </span>
                  <span className="tabular-nums text-[var(--ink)]">
                    {issuedIst}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">
                    Amount in this bank&apos;s letter:{" "}
                  </span>
                  <Money amount={totalHeld} className="font-semibold" />
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Synthetic demo data — verify statutory provisions with a legal
                  source before sending.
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

            <p className="text-[12px] leading-relaxed text-[var(--ink)]">
              <strong>Legal basis:</strong> Pursuant to Section 106 and Section
              94 of the Bharatiya Nagarik Suraksha Sanhita (BNSS, 2023), read
              with Sections 4 &amp; 5 of the Prevention of Money-Laundering Act
              (PMLA, 2002) and FIU-IND cyber-fraud reporting directions, please
              mark an immediate debit freeze / lien on the suspected mule or
              collector accounts listed below pending supervisory adjudication.
            </p>

            {/* Traced Money-Flow Proof Diagram for Bank Nodal Compliance */}
            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                  <GitBranch
                    className="w-3.5 h-3.5 text-[var(--violet)]"
                    aria-hidden="true"
                  />
                  <span>Traced fund-trail proof attached for bank review</span>
                </span>
                <span className="text-[var(--ink-muted)]">
                  Offline ledger conservation verified
                </span>
              </div>

              <svg
                viewBox="0 0 680 86"
                className="w-full h-[86px]"
                role="img"
                aria-label={`Traced money flow from victim complaints through mule hops into ${bankName}`}
              >
                {/* Connecting flow arrows */}
                <line
                  x1="126"
                  y1="43"
                  x2="158"
                  y2="43"
                  stroke="var(--hairline-strong)"
                  strokeWidth="1.5"
                />
                <polygon
                  points="158,39 166,43 158,47"
                  fill="var(--hairline-strong)"
                />

                <line
                  x1="290"
                  y1="43"
                  x2="322"
                  y2="43"
                  stroke="var(--violet)"
                  strokeWidth="2"
                />
                <polygon
                  points="322,39 330,43 322,47"
                  fill="var(--violet)"
                />

                <line
                  x1="536"
                  y1="43"
                  x2="564"
                  y2="43"
                  stroke="var(--critical-text)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <polygon
                  points="564,39 572,43 564,47"
                  fill="var(--critical-text)"
                />

                {/* Stage 1: Victims */}
                <rect
                  x="4"
                  y="14"
                  width="122"
                  height="58"
                  rx="6"
                  fill="var(--paper)"
                  stroke="var(--hairline-strong)"
                  strokeWidth="1"
                />
                <text
                  x="65"
                  y="38"
                  textAnchor="middle"
                  fill="var(--ink)"
                  fontSize="11"
                  fontWeight="600"
                >
                  Victim complaints
                </text>
                <text
                  x="65"
                  y="54"
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="10"
                >
                  FIR-verified origin
                </text>

                {/* Stage 2: Mule & Shell Hops */}
                <rect
                  x="166"
                  y="14"
                  width="124"
                  height="58"
                  rx="6"
                  fill="var(--paper)"
                  stroke="var(--hairline-strong)"
                  strokeWidth="1"
                />
                <text
                  x="228"
                  y="38"
                  textAnchor="middle"
                  fill="var(--ink)"
                  fontSize="11"
                  fontWeight="600"
                >
                  Mule &amp; shell hops
                </text>
                <text
                  x="228"
                  y="54"
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="10"
                >
                  Rapid layering trail
                </text>

                {/* Stage 3: This Bank (Freeze Target) */}
                <rect
                  x="330"
                  y="6"
                  width="206"
                  height="74"
                  rx="6"
                  fill="var(--violet-tint)"
                  stroke="var(--violet)"
                  strokeWidth="1.75"
                />
                <text
                  x="433"
                  y="24"
                  textAnchor="middle"
                  fill="var(--violet)"
                  fontSize="10"
                  fontWeight="700"
                >
                  FREEZE TARGET
                </text>
                {bankLabelLines.length === 1 ? (
                  <text
                    x="433"
                    y="44"
                    textAnchor="middle"
                    fill="var(--ink)"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {bankLabelLines[0]}
                  </text>
                ) : (
                  <text
                    x="433"
                    y="38"
                    textAnchor="middle"
                    fill="var(--ink)"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    <tspan x="433" dy="0">
                      {bankLabelLines[0]}
                    </tspan>
                    <tspan x="433" dy="13">
                      {bankLabelLines[1]}
                    </tspan>
                  </text>
                )}
                <text
                  x="433"
                  y="68"
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="10"
                >
                  {items.length} acct(s) targeted
                </text>

                {/* Stage 4: Exit Risk */}
                <rect
                  x="572"
                  y="14"
                  width="104"
                  height="58"
                  rx="6"
                  fill="var(--critical-tint)"
                  stroke="var(--critical-rule)"
                  strokeWidth="1"
                />
                <text
                  x="624"
                  y="38"
                  textAnchor="middle"
                  fill="var(--critical-text)"
                  fontSize="10.5"
                  fontWeight="600"
                >
                  Off-ramp risk
                </text>
                <text
                  x="624"
                  y="54"
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="9.5"
                >
                  Urgent lien needed
                </text>
              </svg>
            </div>

            <div className="overflow-x-auto rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)]">
              <table className="w-full text-[12px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-[var(--paper)] text-[var(--ink-muted)]">
                    <th className="py-2 px-3 font-medium">Account holder</th>
                    <th className="py-2 px-2.5 font-medium">Account &amp; IFSC</th>
                    <th className="py-2 px-2.5 font-medium">
                      Why freeze this account
                    </th>
                    <th className="py-2 px-3 text-right font-medium">
                      Traced balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {items.map((item) => {
                    const info = getEntityDisplay(item.account_id, role);
                    return (
                      <tr key={item.account_id} className="text-[var(--ink)]">
                        <td className="py-2 px-3 align-top">
                          <div className="font-medium">{info.displayName}</div>
                          <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                            {info.idTag}
                          </code>
                        </td>
                        <td className="py-2 px-2.5 align-top font-mono text-[11px]">
                          <div>{info.maskedAccount ?? info.idTag}</div>
                          <div className="text-[var(--ink-muted)]">
                            {info.ifscCode ?? "—"}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 align-top text-[11px] text-[var(--ink-muted)] max-w-[230px] leading-snug">
                          {buildAccountFreezeRationale(item)}
                        </td>
                        <td className="py-2 px-3 align-top text-right whitespace-nowrap">
                          <Money
                            amount={item.balance}
                            className="font-semibold"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Formal Supervisor PKCS#7 / Demo DSC Signature Block */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[var(--hairline)] pt-3.5">
              <div className="space-y-1 text-[11px] text-[var(--ink-muted)]">
                <div className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                  <ShieldCheck
                    className={`w-3.5 h-3.5 ${effectiveApprovedCount > 0
                      ? "text-[var(--verified-text)]"
                      : "text-[var(--gate-text)]"
                      }`}
                    aria-hidden="true"
                  />
                  <span>
                    {effectiveApprovedCount > 0
                      ? "PKCS#7 Digital Seal Attached"
                      : "Pending Supervisor PKCS#7 Seal"}
                  </span>
                </div>
                <div className="font-mono text-[10px]">
                  Cert: KTY-DSC-DEMO-2026 · Case {caseId.slice(0, 10)}…
                </div>
                <div className="text-[10px]">
                  Synthetic demo certificate — for offline hackathon evaluation
                  only.
                </div>
              </div>

              <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3.5 py-2.5 min-w-[230px] space-y-1.5">
                {effectiveApprovedCount > 0 ? (
                  <svg
                    viewBox="0 0 180 34"
                    className="w-36 h-7 text-[var(--violet)]"
                    aria-label="Supervisor PKCS#7 signature"
                  >
                    <path
                      d="M8 26 C 22 6, 32 28, 46 16 C 58 6, 66 26, 82 18 C 96 11, 108 24, 126 14 C 140 8, 154 22, 172 15"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <line
                      x1="8"
                      y1="30"
                      x2="172"
                      y2="30"
                      stroke="var(--hairline-strong)"
                      strokeWidth="0.8"
                      strokeDasharray="2 2"
                    />
                  </svg>
                ) : (
                  <div
                    data-testid="signature-awaiting-placeholder"
                    className="rounded-[4px] border border-dashed border-[var(--hairline-strong)] bg-[var(--paper)] px-2.5 py-2 text-center text-[11px] font-medium text-[var(--ink-muted)]"
                  >
                    Awaiting Supervisor PKCS#7 signature
                  </div>
                )}
                <div className="text-[12px] font-semibold text-[var(--ink)]">
                  {effectiveApprovedCount > 0
                    ? actorName
                    : "Pending Supervisor Sign-off"}
                </div>
                <div className="text-[10px] text-[var(--ink-muted)]">
                  Authorising Supervisor · Cyber Crime Cell
                </div>
                <div className="text-[10px] tabular-nums text-[var(--ink-muted)]">
                  Logged at {issuedIst}
                </div>
              </div>
            </div>
          </div>

          {/* Supervisor-Gated Nodal Bank Dispatch Section */}
          <div
            data-testid="freeze-dispatch-panel"
            className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--violet)]" />
                <span className="text-[13px] font-semibold text-[var(--ink)]">
                  Supervisor-gated nodal officer dispatch
                </span>
              </div>
              <span
                className={
                  canDispatchOfficial
                    ? "k-chip-success text-[11px] font-medium px-2 py-0.5 rounded-[var(--r-input)]"
                    : "k-chip-warning text-[11px] font-medium px-2 py-0.5 rounded-[var(--r-input)]"
                }
              >
                {effectiveApprovedCount > 0
                  ? `${effectiveApprovedCount}/${items.length} dispatched`
                  : "Verify & approve request first to unlock dispatch"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_1fr] gap-3 text-[12px]">
              <div className="space-y-1 min-w-0">
                <label
                  htmlFor="nodal-recipient-input"
                  className="block text-[11px] font-medium text-[var(--ink-muted)]"
                >
                  {demoGmail ? "Demo bank inbox" : "Bank nodal officer address (synthetic .example)"}
                </label>
                <input
                  id="nodal-recipient-input"
                  type="email"
                  value={recipientEmail}
                  readOnly={demoGmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  disabled={isViewer}
                  className="w-full h-8 px-2.5 text-[12px] font-mono disabled:opacity-60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label
                  htmlFor="dispatch-mode-select"
                  className="block text-[11px] font-medium text-[var(--ink-muted)]"
                >
                  Dispatch channel
                </label>
                <select
                  id="dispatch-mode-select"
                  value={deliveryMode}
                  onChange={(e) =>
                    setDeliveryMode(e.target.value as "local_outbox" | "smtp")
                  }
                  disabled={!isSupervisor}
                  className="w-full h-8 px-2.5 pr-8 text-[12px] truncate disabled:opacity-60"
                >
                  <option value="local_outbox">Air-gapped local outbox</option>
                  <option value="smtp" disabled={!smtpConfigured || (demoGmail && !recipientEmail.endsWith("@gmail.com"))}>
                    {demoGmail
                      ? !recipientEmail.endsWith("@gmail.com") ? "Gmail unavailable for this bank"
                        : smtpConfigured ? "Send demo email via Gmail" : "Gmail needs a sample case and supervisor setup"
                      : smtpConfigured
                      ? `SMTP relay (${smtpHost})`
                      : "SMTP relay (configure KAUTILYA_SMTP_HOST)"}
                  </option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dispatch-note-input"
                className="block text-[11px] font-medium text-[var(--ink-muted)]"
              >
                Optional dispatch reference / covering note
              </label>
              <input
                id="dispatch-note-input"
                type="text"
                value={dispatchNote}
                onChange={(e) => setDispatchNote(e.target.value)}
                disabled={isViewer}
                placeholder="e.g. URGENT BNSS s.106 debit freeze requisition; retain lien pending SHO dossier"
                className="w-full h-8 px-2.5 text-[12px] disabled:opacity-60"
              />
            </div>

            {lastDispatch && (
              <div
                data-testid="modal-dispatch-receipt"
                className="rounded-[var(--r-input)] border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-3 py-2 text-[12px] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2 text-[var(--verified-text)] font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{lastDispatch.delivery_status}</span>
                  </span>
                  <code className="font-mono text-[11px]">
                    {lastDispatch.dispatch_id}
                  </code>
                </div>
                <div className="text-[var(--ink)] font-mono text-[11px] break-all">
                  To: {lastDispatch.recipient_email} | PDF SHA-256:{" "}
                  {lastDispatch.pdf_sha256.slice(0, 16)}…
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Modal Footer */}
        <footer className="shrink-0 border-t border-[var(--hairline)] bg-[var(--surface)] px-5 py-3.5 space-y-2.5">
          {dispatchErr && (
            <div
              role="alert"
              className="w-full rounded-[var(--r-input)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-3 py-2 text-[12px] text-[var(--critical-text)]"
            >
              {dispatchErr}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
              >
                Close
              </button>
              {blockedReason && (
                <span
                  id="dispatch-blocked-reason"
                  className="inline-flex items-center gap-1 text-[12px] text-[var(--gate-text)]"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{blockedReason}</span>
                </span>
              )}
            </div>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <ReportPdfActions
                caseId={caseId}
                role={role}
                actor={actorName}
                reportType="freeze_letter"
                bankName={bankName}
                primaryLabel="Download draft A4 PDF"
                primaryTestId="download-freeze-letter-pdf-btn"
                primaryVariant={canDispatchOfficial ? "secondary" : "primary"}
                hideApproveSign
                onAuditUpdated={onAuditUpdated}
              />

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
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
              >
                {downloadingEml ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[var(--violet)]" />
                )}
                <span>Download .eml</span>
              </button>

              <button
                type="button"
                data-testid="dispatch-freeze-email-btn"
                disabled={!canDispatchOfficial || sendingDispatch}
                aria-describedby={
                  blockedReason ? "dispatch-blocked-reason" : undefined
                }
                title={
                  !isSupervisor
                    ? "Supervisor role required to dispatch official freeze orders"
                    : effectiveApprovedCount === 0
                      ? "Approve at least one freeze hold for this bank first"
                      : "Sign and dispatch freeze order to Nodal Officer"
                }
                onClick={() => void handleDispatchOrder()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-3.5 text-[12px] font-medium transition-colors ${canDispatchOfficial
                  ? "bg-[var(--violet)] text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                  : "border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] cursor-not-allowed opacity-75"
                  }`}
              >
                {sendingDispatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isSupervisor ? (
                  <Send className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>
                  {sendingDispatch ? "Dispatching..." : "Dispatch signed order"}
                </span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : modalContent;
};
