import React, { useEffect, useMemo } from "react";
import { Printer, X } from "lucide-react";
import type { FreezeItem, Role } from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { Logo } from "../common/Logo";

interface FreezeLetterModalProps {
  bankName: string;
  caseId: string;
  items: FreezeItem[];
  totalHeld: number;
  role: Role;
  onClose: () => void;
}

function buildLetterQrCells(seedText: string, size = 13): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const grid: boolean[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c += 1) {
      const corner =
        (r < 3 && c < 3) ||
        (r < 3 && c >= size - 3) ||
        (r >= size - 3 && c < 3);
      if (corner) {
        row.push(true);
      } else {
        const bit = ((hash >>> ((r * size + c) % 24)) ^ (r * 7 + c * 13)) & 1;
        row.push(bit === 1);
      }
    }
    grid.push(row);
  }
  return grid;
}

export const FreezeLetterModal: React.FC<FreezeLetterModalProps> = ({
  bankName,
  caseId,
  items,
  totalHeld,
  role,
  onClose,
}) => {
  const issuedIso = useMemo(() => new Date().toISOString().slice(0, 19), []);
  const issuedIst = useMemo(() => formatIstTimestamp(issuedIso), [issuedIso]);
  const qrGrid = useMemo(
    () => buildLetterQrCells(`${caseId}|${bankName}|${totalHeld}`),
    [caseId, bankName, totalHeld]
  );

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
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-[#121826] border border-white/[0.1] p-6 space-y-5 shadow-2xl my-auto"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
          <div className="flex items-center gap-3">
            <Logo variant="lockup" size="sm" />
            <div className="h-8 w-px bg-white/[0.1]" />
            <div>
              <div className="text-xs font-medium text-[#22D3EE]">
                RBI / CERT-In Cyber-Cell Debit Freeze Notice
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
            className="p-2 rounded-xl bg-[#1A2233] text-[#94A3B8] hover:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Letter Content */}
        <div className="rounded-xl bg-[#0B0F17] border border-white/[0.06] p-5 space-y-4 text-sm text-[#CBD5E1]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div>
                <span className="text-[#94A3B8]">To: </span>
                <strong className="text-[#F1F5F9]">
                  Nodal Officer, {bankName}
                </strong>
              </div>
              <div>
                <span className="text-[#94A3B8]">Case ID: </span>
                <code className="font-mono text-[#F1F5F9]">{caseId}</code>
              </div>
              <div>
                <span className="text-[#94A3B8]">Timestamp: </span>
                <span className="font-mono text-[#F1F5F9]">{issuedIst}</span>
              </div>
              <div>
                <span className="text-[#94A3B8]">Total Freeze Amount: </span>
                <strong className="font-mono text-[#10B981]">
                  {formatINR(totalHeld)}
                </strong>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-white shrink-0">
              <svg
                width="76"
                height="76"
                viewBox="0 0 13 13"
                aria-label="Verification QR code for freeze request letter"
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
          </div>

          <p className="text-xs leading-relaxed text-[#CBD5E1]">
            <strong>Legal Basis:</strong> Pursuant to Section 106 and Section 94
            of the Bharatiya Nagarik Suraksha Sanhita (BNSS, 2023), read with
            Sections 4 & 5 of the Prevention of Money-Laundering Act (PMLA,
            2002) and FIU-IND cyber-fraud reporting directions, please mark an
            immediate debit freeze / lien on the suspected mule/collector
            accounts listed below pending supervisory adjudication.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-[#94A3B8] border-b border-white/[0.06]">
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
                      <td className="py-2 pr-3 font-mono text-[#94A3B8]">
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

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-[#94A3B8]">
            Generated strictly from API balances and entity directory
            metadata.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="k-btn-secondary"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="k-btn-primary px-4"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
