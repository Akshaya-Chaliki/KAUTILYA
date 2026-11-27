import React, { useEffect, useMemo } from "react";
import { X } from "lucide-react";
import type { FreezeItem, Role } from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { Logo } from "../common/Logo";
import { ReportPdfActions, ServerQrPreview } from "../common/ReportPdfActions";

interface FreezeLetterModalProps {
  bankName: string;
  caseId: string;
  items: FreezeItem[];
  totalHeld: number;
  role: Role;
  actorName?: string;
  onAuditUpdated?: () => Promise<void> | void;
  onClose: () => void;
}

export const FreezeLetterModal: React.FC<FreezeLetterModalProps> = ({
  bankName,
  caseId,
  items,
  totalHeld,
  role,
  actorName = "Supervisor",
  onAuditUpdated,
  onClose,
}) => {
  const issuedIso = useMemo(() => new Date().toISOString(), []);
  const issuedIst = useMemo(() => formatIstTimestamp(issuedIso), [issuedIso]);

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
      </div>
    </div>
  );
};
