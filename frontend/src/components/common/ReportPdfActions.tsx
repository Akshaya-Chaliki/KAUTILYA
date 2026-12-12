import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileDown,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  extractApiError,
  fetchReportPdfBlob,
  fetchSignedReportPdfBlob,
  getReportQrMetadata,
  signReportPdf,
} from "../../api/client";
import type {
  AttributionMethod,
  ReportMetadataResponse,
  ReportType,
  Role,
} from "../../api/types";
import { canApproveFreezes } from "../../utils/rbac";
import { emitToast } from "./Toast";

function saveBlobAsFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function openBlobInTab(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

interface ServerQrPreviewProps {
  caseId: string;
  role: Role;
  reportType: ReportType;
  bankName?: string;
  method?: AttributionMethod;
  victimId?: string | null;
  accountId?: string;
  size?: number;
  testId?: string;
}

export const ServerQrPreview: React.FC<ServerQrPreviewProps> = ({
  caseId,
  role,
  reportType,
  bankName,
  method,
  victimId,
  accountId,
  size = 84,
  testId,
}) => {
  const [meta, setMeta] = useState<ReportMetadataResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setMeta(null);
    setFailed(false);
    void getReportQrMetadata(caseId, {
      reportType,
      bankName,
      method,
      victimId,
      accountId,
    })
      .then((res) => {
        if (active) setMeta(res);
      })
      .catch(() => {
        if (active) {
          setMeta(null);
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [caseId, role, reportType, bankName, method, victimId, accountId]);

  if (!meta?.qr_svg) {
    return (
      <div
        data-testid={testId}
        style={{ width: size, height: size }}
        className="rounded bg-[var(--surface-muted)] border border-[var(--border)] flex items-center justify-center text-label text-[var(--text-secondary)] text-center p-1.5"
      >
        {failed ? "QR unavailable" : "Preparing QR"}
      </div>
    );
  }

  return (
    <img
      data-testid={testId}
      src={`data:image/svg+xml;utf8,${encodeURIComponent(meta.qr_svg)}`}
      alt={`Verification QR code ${meta.report_number}`}
      width={size}
      height={size}
      className="rounded bg-[var(--surface)] border border-[var(--border)] p-1 shrink-0"
    />
  );
};

interface ReportPdfActionsProps {
  caseId: string;
  role: Role;
  actor?: string;
  reportType: ReportType;
  bankName?: string;
  method?: AttributionMethod;
  victimId?: string | null;
  accountId?: string;
  primaryLabel?: string;
  primaryTestId?: string;
  primaryVariant?: "primary" | "secondary";
  compact?: boolean;
  hideApproveSign?: boolean;
  onAuditUpdated?: () => Promise<void> | void;
}

export const ReportPdfActions: React.FC<ReportPdfActionsProps> = ({
  caseId,
  role,
  actor = "Supervisor",
  reportType,
  bankName,
  method,
  victimId,
  accountId,
  primaryLabel = "Download Draft A4 PDF",
  primaryTestId,
  primaryVariant = "primary",
  compact = false,
  hideApproveSign = false,
  onAuditUpdated,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signedMeta, setSignedMeta] = useState<ReportMetadataResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSupervisor = canApproveFreezes(role);

  useEffect(() => {
    setSignedMeta(null);
    setErrorMsg(null);
  }, [caseId, role, reportType, bankName, method, victimId, accountId]);

  const handleDraftPdf = async (download: boolean) => {
    setDownloading(true);
    setErrorMsg(null);
    try {
      const { blob, filename } = await fetchReportPdfBlob(caseId, {
        reportType,
        bankName,
        method,
        victimId,
        accountId,
        actor,
        download,
      });
      if (download) {
        saveBlobAsFile(blob, filename);
        emitToast({
          title: "Draft PDF Downloaded",
          detail: filename,
          tone: "info",
        });
      } else {
        openBlobInTab(blob);
      }
      await onAuditUpdated?.();
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleSignPdf = async () => {
    if (!isSupervisor) return;
    setSigning(true);
    setErrorMsg(null);
    try {
      const meta = await signReportPdf(caseId, {
        report_type: reportType,
        actor: actor.trim() || "Supervisor",
        bank_name: bankName,
        method,
        victim_id: victimId,
        account_id: accountId,
      });
      setSignedMeta(meta);
      const { blob, filename } = await fetchSignedReportPdfBlob(
        caseId,
        meta.report_number,
        true
      );
      saveBlobAsFile(blob, filename);
      emitToast({
        title: "PKCS#7 Signed PDF Ready",
        detail: `${meta.report_number} · Signed by ${meta.signed_by}`,
        tone: "success",
      });
      await onAuditUpdated?.();
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setSigning(false);
    }
  };

  const handleDownloadSigned = async () => {
    if (!signedMeta) return;
    setDownloading(true);
    setErrorMsg(null);
    try {
      const { blob, filename } = await fetchSignedReportPdfBlob(
        caseId,
        signedMeta.report_number,
        true
      );
      saveBlobAsFile(blob, filename);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid={primaryTestId}
          disabled={downloading || signing}
          onClick={() => void handleDraftPdf(true)}
          className={
            primaryVariant === "secondary"
              ? "k-btn-secondary px-3 text-label"
              : "k-btn-primary px-3 text-label"
          }
        >
          {downloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FileDown className="w-3.5 h-3.5" />
          )}
          <span>{primaryLabel}</span>
        </button>

        {!compact && (
          <button
            type="button"
            disabled={downloading || signing}
            onClick={() => void handleDraftPdf(false)}
            className="k-btn-secondary px-3 text-label"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--link)]" />
            <span>Open Draft PDF</span>
          </button>
        )}

        {!hideApproveSign && (
          <button
            type="button"
            data-testid={`approve-sign-pdf-${reportType}`}
            disabled={!isSupervisor || signing || downloading}
            title={
              isSupervisor
                ? "Cryptographically approve and sign A4 PDF using pyHanko PKCS#7"
                : "Supervisor role required to approve and sign PDFs"
            }
            onClick={() => void handleSignPdf()}
            className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-label font-semibold ${isSupervisor
              ? "border-2 border-[var(--violet,var(--primary))] bg-[var(--gate-tint,var(--surface-muted))] text-[var(--gate-text,var(--text))] hover:opacity-90"
              : "bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)] opacity-55 cursor-not-allowed"
              }`}
          >
            {signing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isSupervisor ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>{signedMeta ? "Re-sign PDF" : "Approve & Sign PDF"}</span>
          </button>
        )}

        {!hideApproveSign && signedMeta && isSupervisor && (
          <button
            type="button"
            data-testid={`download-signed-pdf-${reportType}`}
            disabled={downloading}
            onClick={() => void handleDownloadSigned()}
            className="k-btn-secondary px-3 text-label border-[var(--success-border)] text-[var(--safe-text)]"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--safe-text)]" />
            <span>Signed PDF</span>
          </button>
        )}
      </div>

      {!hideApproveSign && !isSupervisor && (
        <p className="text-label text-[var(--text-secondary)]">
          A supervisor must approve and sign before this report is final.
        </p>
      )}

      {signedMeta && (
        <div
          data-testid={`signed-pdf-status-${reportType}`}
          className="text-label text-[var(--safe-text)]"
        >
          Signed by {signedMeta.signed_by} · {signedMeta.report_number} · Cert{" "}
          {signedMeta.cert_fingerprint?.slice(0, 12)}...
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="text-label text-[var(--critical-text)]">
          {errorMsg}
        </div>
      )}
    </div>
  );
};