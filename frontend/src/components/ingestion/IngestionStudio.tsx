import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  XCircle,
} from "lucide-react";
import type {
  CasePresetSummary,
  CustomUploadRequest,
  CustomUploadResponse,
  GenerateCaseRequest,
  PresetFilesResponse,
  Role,
} from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { emitToast } from "../common/Toast";

interface IngestionStudioProps {
  role: Role;
  presets: CasePresetSummary[];
  presetsLoading: boolean;
  loading: boolean;
  generating: boolean;
  ingestionReport: CustomUploadResponse | null;
  generatedBundle: PresetFilesResponse | null;
  hasCaseLoaded?: boolean;
  onContinueCase?: () => void;
  onLoadPreset: (presetId: string) => Promise<void>;
  onUploadCustom: (payload: CustomUploadRequest) => Promise<void>;
  onGenerateSynthetic: (payload: GenerateCaseRequest) => Promise<void>;
  onFetchPresetFiles: (presetId: string) => Promise<PresetFilesResponse | null>;
  onGoToGraph: () => void;
}

const TYPOLOGY_OPTIONS = [
  { value: "layering", label: "Shell-Company Layering" },
  { value: "circular", label: "Circular Wash Loop" },
  { value: "fan_in_out", label: "Fan-In / Fan-Out Aggregator" },
  { value: "structuring", label: "Sub-Threshold Structuring (Smurfing)" },
  { value: "dormant_activation", label: "Dormant Account Burst" },
  { value: "upi_collect_scam", label: "UPI Collect-Request Scam" },
  { value: "upi_digital_arrest", label: "Digital Arrest Coerced Transfer" },
  { value: "upi_mule_vpa_churn", label: "Mule-VPA High-Velocity Churn" },
  { value: "upi_qr_swap", label: "QR-Swap Merchant Hijack" },
  { value: "upi_refund_fraud", label: "Fake Refund Collect Fraud" },
];

const SAMPLE_CUSTOM_TXNS = `txn_id,from_account,to_account,amount,timestamp,channel
TX_101,VIC_SHARMA,MULE_ALPHA,650000,2025-02-15T10:02:00,UPI
TX_102,VIC_MEHTA,MULE_BETA,480000,2025-02-15T10:04:00,UPI
TX_103,MULE_ALPHA,COL_APEX,600000,2025-02-15T10:19:00,IMPS
TX_104,MULE_BETA,COL_APEX,450000,2025-02-15T10:25:00,IMPS
TX_105,COL_APEX,OFFRAMP_VASP,500000,2025-02-15T11:10:00,RTGS`;

function typologyBadgeClass(typology: string): string {
  if (typology.includes("layering") || typology.includes("circular")) {
    return "k-chip-danger";
  }
  if (typology.includes("upi")) {
    return "k-chip-accent";
  }
  if (typology.includes("pdf")) {
    return "k-chip-warning";
  }
  return "k-chip-neutral";
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  emitToast({
    title: "Downloaded Case File",
    detail: filename,
    tone: "info",
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsText(file);
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function isSupportedCsvFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv"
  );
}

function isSupportedPdfFile(file: File, dataUrl: string): boolean {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".pdf") && file.type !== "application/pdf") {
    return false;
  }
  const b64 = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
  return b64.startsWith("JVBERi0");
}

interface PreFlightValidationSummary {
  rowCount: number;
  missingHeaderCols: string[];
  missingTimestampRows: number;
  duplicateTxnIds: string[];
  invalidAmountRows: number;
  unrecognizedAccountIds: string[];
  accountsProvided: boolean;
  issueCount: number;
}

function analyzeCsvPreFlight(
  txnsCsv: string,
  accountsCsv: string
): PreFlightValidationSummary | null {
  const rawLines = txnsCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return null;

  const header = rawLines[0].split(",").map((c) => c.trim().toLowerCase());
  const required = [
    "txn_id",
    "from_account",
    "to_account",
    "amount",
    "timestamp",
    "channel",
  ];
  const missingHeaderCols = required.filter((col) => !header.includes(col));

  const idxTxn = header.indexOf("txn_id");
  const idxFrom = header.indexOf("from_account");
  const idxTo = header.indexOf("to_account");
  const idxAmt = header.indexOf("amount");
  const idxTs = header.indexOf("timestamp");

  const knownAccounts = new Set<string>();
  const acctLines = accountsCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const accountsProvided = acctLines.length > 1;
  if (accountsProvided) {
    const acctHeader = acctLines[0].split(",").map((c) => c.trim().toLowerCase());
    const idxAcctId = acctHeader.indexOf("account_id");
    if (idxAcctId >= 0) {
      for (let i = 1; i < acctLines.length; i += 1) {
        const cols = acctLines[i].split(",");
        const id = (cols[idxAcctId] ?? "").trim();
        if (id) knownAccounts.add(id);
      }
    }
  }

  const seenIds = new Set<string>();
  const duplicateTxnIds: string[] = [];
  const unrecognizedSet = new Set<string>();
  let missingTimestampRows = 0;
  let invalidAmountRows = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const cols = rawLines[i].split(",").map((c) => c.trim());
    const txnId = idxTxn >= 0 ? (cols[idxTxn] ?? "") : "";
    const fromAcc = idxFrom >= 0 ? (cols[idxFrom] ?? "") : "";
    const toAcc = idxTo >= 0 ? (cols[idxTo] ?? "") : "";
    const amtRaw = idxAmt >= 0 ? (cols[idxAmt] ?? "") : "";
    const ts = idxTs >= 0 ? (cols[idxTs] ?? "") : "";

    if (txnId) {
      if (seenIds.has(txnId)) {
        if (!duplicateTxnIds.includes(txnId)) duplicateTxnIds.push(txnId);
      } else {
        seenIds.add(txnId);
      }
    }
    if (idxTs >= 0 && !ts) {
      missingTimestampRows += 1;
    }
    if (idxAmt >= 0) {
      const parsedAmt = Number(amtRaw);
      if (!amtRaw || Number.isNaN(parsedAmt) || parsedAmt <= 0) {
        invalidAmountRows += 1;
      }
    }
    if (accountsProvided) {
      if (fromAcc && !knownAccounts.has(fromAcc)) unrecognizedSet.add(fromAcc);
      if (toAcc && !knownAccounts.has(toAcc)) unrecognizedSet.add(toAcc);
    }
  }

  const unrecognizedAccountIds = Array.from(unrecognizedSet).sort();
  const issueCount =
    missingHeaderCols.length +
    missingTimestampRows +
    duplicateTxnIds.length +
    invalidAmountRows +
    unrecognizedAccountIds.length;

  return {
    rowCount: Math.max(0, rawLines.length - 1),
    missingHeaderCols,
    missingTimestampRows,
    duplicateTxnIds,
    invalidAmountRows,
    unrecognizedAccountIds,
    accountsProvided,
    issueCount,
  };
}

export const IngestionStudio: React.FC<IngestionStudioProps> = ({
  role,
  presets,
  presetsLoading,
  loading,
  generating,
  ingestionReport,
  generatedBundle,
  hasCaseLoaded = false,
  onContinueCase,
  onLoadPreset,
  onUploadCustom,
  onGenerateSynthetic,
  onFetchPresetFiles,
  onGoToGraph,
}) => {
  const [studioTab, setStudioTab] = useState<"presets" | "upload" | "generator">(
    "presets"
  );
  const [filterKind, setFilterKind] = useState<"all" | "pdf" | "fir" | "csv">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllCases, setShowAllCases] = useState(false);

  // Custom Upload State
  const [caseName, setCaseName] = useState("Custom Cyber-Cell Case");
  const [txnsCsv, setTxnsCsv] = useState("");
  const [accountsCsv, setAccountsCsv] = useState("");
  const [pdfBase64, setPdfBase64] = useState("");
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [complaintText, setComplaintText] = useState("");
  const [useOcr, setUseOcr] = useState(false);
  const [uploadFormatError, setUploadFormatError] = useState<string | null>(null);
  const [showParseErrorRows, setShowParseErrorRows] = useState(false);

  const preFlight = useMemo(
    () => analyzeCsvPreFlight(txnsCsv, accountsCsv),
    [txnsCsv, accountsCsv]
  );

  // Generator State
  const [genTypology, setGenTypology] = useState("layering");
  const [genSeed, setGenSeed] = useState(2026);
  const [genNoise, setGenNoise] = useState("medium");
  const [genIncludeComplaint, setGenIncludeComplaint] = useState(true);

  const [inspectedBundle, setInspectedBundle] =
    useState<PresetFilesResponse | null>(null);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return presets.filter((p) => {
      if (filterKind === "pdf" && !p.has_pdf) return false;
      if (filterKind === "fir" && !p.has_complaint) return false;
      if (filterKind === "csv" && p.source_kind !== "csv_bundle") return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.typology.toLowerCase().includes(q)
      );
    });
  }, [presets, filterKind, searchQuery]);

  const visiblePresets = showAllCases
    ? filteredPresets
    : filteredPresets.slice(0, 6);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUploadCustom({
      case_name: caseName.trim() || "Custom Uploaded Case",
      accounts_csv_text: accountsCsv.trim() || undefined,
      transactions_csv_text: txnsCsv.trim() || undefined,
      statement_pdf_base64: pdfBase64.trim() || undefined,
      complaint_text: complaintText.trim() || undefined,
      use_ocr: useOcr,
      auto_generate_accounts: true,
    });
  };

  const hasUploadInput = Boolean(
    txnsCsv.trim() || pdfBase64.trim() || complaintText.trim()
  );

  return (
    <div data-testid="ingestion-studio" className="space-y-4">
      {/* Compact 2-Row Page Header (<= 96px total) */}
      <div className="space-y-3">
        {/* Row 1 (36px): Title + Mode Segmented Control */}
        <div className="min-h-[36px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3 min-w-0">
            <h1 className="text-[20px] font-semibold text-[var(--text)] leading-tight">
              Cases &amp; intake
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] truncate hidden xl:block">
              Open a prepared scenario, import bank data, or generate a synthetic ring.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Ingestion studio modes"
            className="inline-flex flex-wrap rounded-[10px] glass-subtle p-0.5 gap-1"
          >
            {[
              {
                id: "presets" as const,
                label: `Case vault (${presets.length})`,
                icon: Database,
              },
              {
                id: "upload" as const,
                label: "Import Case Data",
                icon: Upload,
              },
              {
                id: "generator" as const,
                label: "Demo Tools",
                icon: FlaskConical,
              },
            ].map((item) => {
              const Icon = item.icon;
              const active = studioTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStudioTab(item.id)}
                  className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-[8px] text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--focus)] ${
                    active
                      ? "bg-[var(--surface-muted)] text-[var(--text)] border border-[var(--border)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text)] border border-transparent"
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.5} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2 (32px, 12px below Row 1): Filter chips left + Search right */}
        {studioTab === "presets" && (
          <div className="min-h-[32px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "pdf", "fir", "csv"] as const).map((kind) => {
                const active = filterKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setFilterKind(kind)}
                    className={`h-7 px-3 rounded-[8px] text-[13px] font-medium border transition-colors duration-150 uppercase focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--focus)] ${
                      active
                        ? "bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)]"
                        : "glass-subtle text-[var(--text-secondary)] hover:text-[var(--text)]"
                    }`}
                  >
                    {kind === "all" ? "All" : kind}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full min-[1100px]:w-[260px]">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.5} />
              <input
                type="search"
                aria-label="Search test cases"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cases or typologies..."
                className="w-full h-8 pl-9 pr-3 text-[13px]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Slim Summary + Data Quality Validation Panel */}
      {ingestionReport &&
        (() => {
          const duplicatesRemoved = ingestionReport.duplicates_removed ?? 0;
          const duplicateIds = ingestionReport.duplicate_txn_ids ?? [];
          const unrecognizedAccounts =
            ingestionReport.unrecognized_accounts ?? [];
          const invalidAccountTypes =
            ingestionReport.invalid_account_types ?? [];
          const conservation = ingestionReport.conservation_check ?? null;
          const hasConservationIssue = conservation
            ? !conservation.conserved
            : false;
          const hasComplaintFlag = Boolean(
            ingestionReport.extracted_complaint?.flagged_for_human
          );
          const totalWarnings =
            ingestionReport.parse_errors.length +
            duplicatesRemoved +
            (hasConservationIssue ? 1 : 0) +
            unrecognizedAccounts.length +
            invalidAccountTypes.length +
            (ingestionReport.account_types_inferred ? 1 : 0) +
            (hasComplaintFlag ? 1 : 0);

          return (
            <div
              data-testid="ingestion-report-banner"
              className={`k-card space-y-4 k-page-enter ${
                totalWarnings > 0
                  ? "border-[var(--high-border)] bg-[var(--high)]/[0.07]"
                  : "border-[var(--success-border)] bg-[var(--safe)]/[0.07]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {totalWarnings > 0 ? (
                    <AlertTriangle className="w-5 h-5 text-[var(--high)] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-[var(--safe)] shrink-0" />
                  )}
                  <div className="text-sm text-[var(--text)]">
                    <span className="font-semibold">
                      Opened {ingestionReport.case_name}
                    </span>
                    <span className="text-[var(--text)] font-mono ml-2">
                      · {ingestionReport.num_accounts} accounts ·{" "}
                      {ingestionReport.num_transactions} txns ·{" "}
                      {formatINR(ingestionReport.recoverable_amount)} traced
                      remaining
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToGraph}
                  className="k-btn-primary shrink-0"
                >
                  Open Money-Flow Graph
                </button>
              </div>

              {/* Data Quality Validation Scorecard */}
              <div
                data-testid="data-quality-report"
                className="rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                    <ShieldCheck className="w-4 h-4 text-[var(--link)]" />
                    <span>Data-Quality Validation Report</span>
                  </div>
                  <span
                    className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                      totalWarnings > 0 ? "k-chip-warning" : "k-chip-success"
                    }`}
                  >
                    {totalWarnings > 0
                      ? "Review flagged items before freezing"
                      : "All validation checks passed"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                  {/* 1. Schema & Row Errors */}
                  <div className="k-tile space-y-1">
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Schema &amp; Row Parsing</span>
                      {ingestionReport.parse_errors.length === 0 ? (
                        <span className="text-[var(--safe)] font-semibold">
                          Clean
                        </span>
                      ) : (
                        <span className="text-[var(--high)] font-semibold">
                          {ingestionReport.parse_errors.length} flagged
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--text)] leading-relaxed">
                      {ingestionReport.parse_errors.length === 0
                        ? "All transaction rows, timestamps, and rupee amounts parsed cleanly."
                        : `First issue (line ${ingestionReport.parse_errors[0]?.line_number}): ${ingestionReport.parse_errors[0]?.reason}`}
                    </div>
                    {ingestionReport.parse_errors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowParseErrorRows((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--link)] hover:underline pt-1"
                      >
                        {showParseErrorRows ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Hide flagged rows</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>
                              Inspect {ingestionReport.parse_errors.length}{" "}
                              flagged row(s)
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* 2. Duplicate Records */}
                  <div className="k-tile space-y-1">
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Duplicate Records</span>
                      {duplicatesRemoved === 0 ? (
                        <span className="text-[var(--safe)] font-semibold">
                          0 removed
                        </span>
                      ) : (
                        <span className="text-[var(--high)] font-semibold">
                          {duplicatesRemoved} removed
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--text)] leading-relaxed">
                      {duplicatesRemoved === 0
                        ? "No duplicate transaction IDs detected."
                        : `Dropped duplicate txn_id(s): ${duplicateIds.slice(0, 4).join(", ")}${duplicateIds.length > 4 ? "…" : ""}`}
                    </div>
                  </div>

                  {/* 3. Balance Conservation */}
                  <div className="k-tile space-y-1">
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Balance Conservation</span>
                      {!conservation ? (
                        <span className="text-[var(--text-secondary)] font-semibold">
                          Summary
                        </span>
                      ) : conservation.conserved ? (
                        <span className="text-[var(--safe)] font-semibold">
                          Balanced
                        </span>
                      ) : (
                        <span className="text-[var(--critical)] font-semibold">
                          Inconsistent
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--text)] leading-relaxed">
                      {!conservation
                        ? `Traced remaining balance: ${formatINR(ingestionReport.recoverable_amount)}.`
                        : conservation.conserved
                          ? `Outflow ${formatINR(conservation.victim_outflow)} = Exit ${formatINR(conservation.offramp_inflow)} + Held ${formatINR(conservation.intermediary_balances)}`
                          : `Discrepancy of ${formatINR(Math.abs(conservation.discrepancy))}: Victim Outflow (${formatINR(conservation.victim_outflow)}) != Exit + Held (${formatINR(conservation.offramp_inflow + conservation.intermediary_balances)}).`}
                    </div>
                  </div>

                  {/* 4. Account Identifiers */}
                  <div className="k-tile space-y-1">
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Account Identifiers</span>
                      {!ingestionReport.account_types_inferred &&
                      unrecognizedAccounts.length === 0 &&
                      invalidAccountTypes.length === 0 ? (
                        <span className="text-[var(--safe)] font-semibold">
                          Verified
                        </span>
                      ) : (
                        <span className="text-[var(--high)] font-semibold">
                          Review
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--text)] leading-relaxed">
                      {unrecognizedAccounts.length > 0
                        ? `${unrecognizedAccounts.length} unrecognized account ID(s) in transactions auto-classified: ${unrecognizedAccounts.slice(0, 3).join(", ")}${unrecognizedAccounts.length > 3 ? "…" : ""}`
                        : invalidAccountTypes.length > 0
                          ? `Unrecognized account type tag(s): ${invalidAccountTypes.slice(0, 3).join(", ")}`
                          : ingestionReport.account_types_inferred
                            ? "No accounts registry CSV provided; account roles were auto-inferred from transfer flows."
                            : "All transaction account IDs matched the supplied accounts registry."}
                    </div>
                  </div>
                </div>

                {showParseErrorRows && ingestionReport.parse_errors.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="text-[var(--text-secondary)] border-b border-[var(--border)]">
                        <tr>
                          <th className="py-2 px-3">Source</th>
                          <th className="py-2 px-3">Line</th>
                          <th className="py-2 px-3">Reason</th>
                          <th className="py-2 px-3">Raw Data</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] text-[var(--text)]">
                        {ingestionReport.parse_errors.map((err, i) => (
                          <tr key={`${err.file}-${err.line_number}-${i}`}>
                            <td className="py-1.5 px-3">{err.file}</td>
                            <td className="py-1.5 px-3">{err.line_number}</td>
                            <td className="py-1.5 px-3 text-[var(--high)]">
                              {err.reason}
                            </td>
                            <td className="py-1.5 px-3 truncate max-w-[320px]">
                              {err.raw_line}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {ingestionReport.extracted_complaint && (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text)] pt-2 border-t border-[var(--border)]">
                    <span>
                      FIR Amounts:{" "}
                      <strong className="font-mono text-[var(--text)]">
                        {ingestionReport.extracted_complaint.amounts
                          .map((a) => formatINR(a))
                          .join(", ") || "—"}
                      </strong>
                    </span>
                    <span>
                      Suspects:{" "}
                      <strong className="font-mono text-[var(--text)]">
                        {ingestionReport.extracted_complaint.suspect_accounts
                          .map((s) => maskAccountId(s, role))
                          .join(", ") || "—"}
                      </strong>
                    </span>
                    {ingestionReport.extracted_complaint.flagged_for_human && (
                      <span className="text-[var(--high)]">
                        Complaint ambiguity:{" "}
                        {ingestionReport.extracted_complaint.ambiguity_reasons.join(
                          "; "
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      {/* TAB 1: Case Vault */}
      {studioTab === "presets" && (
        <div className="space-y-4">
          {presetsLoading ? (
            <div className="grid grid-cols-1 min-[1100px]:grid-cols-2 min-[1440px]:grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-44 glass p-4 space-y-3">
                  <div className="h-4 w-32 glass-skeleton" />
                  <div className="h-5 w-48 glass-skeleton" />
                  <div className="h-12 w-full glass-skeleton" />
                </div>
              ))}
            </div>
          ) : visiblePresets.length === 0 ? (
            <div className="glass text-center py-10 px-6 space-y-3">
              <p className="text-[14px] text-[var(--text-secondary)]">
                {presets.length === 0
                  ? "No cases in vault yet."
                  : "No scenarios match your search filter."}
              </p>
              {presets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setStudioTab("generator")}
                  className="btn-glass-primary h-9 px-4 text-[13px] font-medium"
                >
                  Generate synthetic case
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setFilterKind("all");
                  }}
                  className="h-8 px-3.5 rounded-[10px] glass-subtle text-[13px] text-[var(--text)] hover:border-[var(--border)]"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 min-[1100px]:grid-cols-2 min-[1440px]:grid-cols-3 gap-4">
                {visiblePresets.map((p) => {
                  const isDemo = p.preset_id === "demo_case";
                  const collectorLabel = p.top_collector
                    ? (() => {
                        const col = getEntityDisplay(p.top_collector, role);
                        return col.displayName !== col.idTag
                          ? `${col.displayName} (${col.idTag})`
                          : col.idTag;
                      })()
                    : "—";

                  if (isDemo) {
                    return (
                      <div
                        key={p.preset_id}
                        data-testid={`preset-card-${p.preset_id}`}
                        className="min-[1100px]:col-span-2 min-[1440px]:col-span-3 glass glass-interactive p-5 border-[var(--border)] flex flex-col gap-4"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[12px] font-medium px-2 py-0.5 rounded-[8px] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
                                {p.typology.replace(/_/g, " ")}
                              </span>
                              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium px-2.5 py-0.5 rounded-[8px] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text)]">
                                <Star className="w-3.5 h-3.5 text-[var(--link)]" strokeWidth={1.5} />
                                <span>Recommended starting case</span>
                              </span>
                            </div>
                            <h3 className="text-[18px] font-semibold text-[var(--text)] leading-snug">
                              {p.title}
                            </h3>
                            <p className="text-[14px] text-[var(--text-secondary)] truncate max-w-4xl">
                              5 victims routed through 4 Pragati/Kaveri/Nagarik mules and 2 shell firms into Bluepeak Enterprises.
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() =>
                                hasCaseLoaded && onContinueCase
                                  ? onContinueCase()
                                  : void onLoadPreset(p.preset_id)
                              }
                              className="btn-glass-primary h-9 px-4 text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                            >
                              <Play className="w-4 h-4" strokeWidth={1.5} />
                              <span>{hasCaseLoaded ? "Continue" : "Open case"}</span>
                            </button>
                            <button
                              type="button"
                              title="Download sample"
                              aria-label={`Download sample for ${p.title}`}
                              onClick={async () => {
                                const files = await onFetchPresetFiles(p.preset_id);
                                if (files) setInspectedBundle(files);
                              }}
                              className="h-9 w-9 rounded-[10px] glass-subtle inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text)] hover:border-[var(--border)] transition-colors shrink-0"
                            >
                              <Download className="w-4 h-4" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-4 pt-3 border-t border-[var(--border)] tabular-nums">
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Accounts / Txns
                            </div>
                            <div className="font-mono text-[14px] font-semibold text-[var(--text)]">
                              {p.num_accounts} / {p.num_transactions}
                            </div>
                          </div>
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Traced remaining
                            </div>
                            <div className="font-mono text-[14px] font-semibold text-[var(--safe)]">
                              {formatINR(p.recoverable_amount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Suspected collector
                            </div>
                            <div className="text-[14px] font-semibold text-[var(--text)] truncate">
                              {collectorLabel}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={p.preset_id}
                      data-testid={`preset-card-${p.preset_id}`}
                      className="glass glass-interactive p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[12px] font-medium px-2 py-0.5 rounded-[8px] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
                            {p.typology.replace(/_/g, " ")}
                          </span>
                          <div className="flex items-center gap-1">
                            {p.has_pdf && (
                              <span className="text-[12px] px-2 py-0.5 rounded-[8px] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
                                PDF
                              </span>
                            )}
                            {p.has_complaint && (
                              <span className="text-[12px] px-2 py-0.5 rounded-[8px] bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--high)]">
                                FIR
                              </span>
                            )}
                          </div>
                        </div>

                        <h3 className="text-[15px] font-semibold text-[var(--text)] leading-snug">
                          {p.title}
                        </h3>
                        <p className="text-[13px] text-[var(--text-secondary)] line-clamp-2">
                          {p.description}
                        </p>
                      </div>

                      <div className="space-y-3 pt-2.5 border-t border-[var(--border)]">
                        <div className="grid grid-cols-3 gap-2 tabular-nums">
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Accounts / Txns
                            </div>
                            <div className="font-mono text-[13px] font-semibold text-[var(--text)]">
                              {p.num_accounts} / {p.num_transactions}
                            </div>
                          </div>
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Recoverable
                            </div>
                            <div className="font-mono text-[13px] font-semibold text-[var(--safe)]">
                              {formatINR(p.recoverable_amount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                              Collector
                            </div>
                            <div className="text-[13px] font-semibold text-[var(--text)] truncate">
                              {collectorLabel}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void onLoadPreset(p.preset_id)}
                            className="h-8 px-3.5 rounded-[10px] glass-subtle text-[13px] font-medium text-[var(--text)] hover:border-[var(--border)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 text-[var(--link)]" strokeWidth={1.5} />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            title="Download sample"
                            aria-label={`Download sample for ${p.title}`}
                            onClick={async () => {
                              const files = await onFetchPresetFiles(
                                p.preset_id
                              );
                              if (files) setInspectedBundle(files);
                            }}
                            className="h-8 w-8 rounded-[10px] glass-subtle inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text)] hover:border-[var(--border)] transition-colors shrink-0"
                          >
                            <Download className="w-4 h-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredPresets.length > 6 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllCases((s) => !s)}
                    className="h-8 px-4 rounded-[10px] glass-subtle text-[13px] font-medium text-[var(--text)] hover:border-[var(--border)] transition-colors"
                  >
                    {showAllCases
                      ? "Show fewer cases"
                      : `Show more (${filteredPresets.length - 6} remaining)`}
                  </button>
                </div>
              )}
            </>
          )}

          {inspectedBundle && (
            <div className="k-card space-y-3 k-page-enter">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-[var(--text)]">
                  Bundle Files: {inspectedBundle.title}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${inspectedBundle.preset_id}_accounts.csv`,
                        inspectedBundle.accounts_csv
                      )
                    }
                    className="k-btn-secondary !h-9 text-xs"
                  >
                    Download accounts.csv
                  </button>
                  {inspectedBundle.transactions_csv && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${inspectedBundle.preset_id}_transactions.csv`,
                          inspectedBundle.transactions_csv
                        )
                      }
                      className="k-btn-secondary !h-9 text-xs"
                    >
                      Download transactions.csv
                    </button>
                  )}
                </div>
              </div>
              <pre className="text-xs font-mono text-[var(--text)] bg-[var(--surface-muted)] rounded-xl p-4 max-h-40 overflow-auto border border-[var(--border)]">
                {inspectedBundle.transactions_csv ||
                  inspectedBundle.complaint_text ||
                  "Binary PDF bundle ready to load."}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Import Case Data */}
      {studioTab === "upload" && (
        <form
          onSubmit={handleUploadSubmit}
          className="k-card space-y-6 k-page-enter"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex-1 min-w-[240px] space-y-1.5">
              <label
                htmlFor="upload-case-name"
                className="block text-sm font-medium text-[var(--text)]"
              >
                Investigation Case Name
              </label>
              <input
                id="upload-case-name"
                type="text"
                value={caseName}
                onChange={(e) => setCaseName(e.target.value)}
                placeholder="Enter case title"
                className="w-full h-10 px-3"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setUploadFormatError(null);
                setCaseName("Sample Shell Syndicate (COL_APEX)");
                setTxnsCsv(SAMPLE_CUSTOM_TXNS);
              }}
              className="k-btn-secondary"
            >
              Fill Sample CSV Ledger
            </button>
          </div>

          {uploadFormatError && (
            <div
              role="alert"
              data-testid="upload-format-error"
              className="rounded-xl bg-[var(--critical-soft)] border border-[var(--critical-border)] px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--critical)]"
            >
              <XCircle className="w-4 h-4 text-[var(--critical)] shrink-0" />
              <span>{uploadFormatError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="k-tile p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <FileSpreadsheet className="w-4 h-4 text-[var(--link)]" />
                  <span>Transactions Ledger (.csv)</span>
                </div>
                <label className="cursor-pointer text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--link)] transition-colors">
                  Browse CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (!isSupportedCsvFile(file)) {
                        setUploadFormatError(
                          `Unsupported file format '${file.name}'. Transactions upload requires a UTF-8 .csv file.`
                        );
                        e.target.value = "";
                        return;
                      }
                      setUploadFormatError(null);
                      setTxnsCsv(await readFileAsText(file));
                    }}
                  />
                </label>
              </div>
              <textarea
                aria-label="Transactions CSV content"
                rows={6}
                value={txnsCsv}
                onChange={(e) => setTxnsCsv(e.target.value)}
                placeholder="txn_id,from_account,to_account,amount,timestamp,channel"
                className="w-full p-3 font-mono text-xs"
              />
            </div>

            <div className="k-tile p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <FileSpreadsheet className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Account Types CSV (Optional)</span>
                </div>
                <label className="cursor-pointer text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--link)] transition-colors">
                  Browse CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (!isSupportedCsvFile(file)) {
                        setUploadFormatError(
                          `Unsupported file format '${file.name}'. Accounts registry upload requires a UTF-8 .csv file.`
                        );
                        e.target.value = "";
                        return;
                      }
                      setUploadFormatError(null);
                      setAccountsCsv(await readFileAsText(file));
                    }}
                  />
                </label>
              </div>
              <textarea
                aria-label="Accounts CSV content"
                rows={6}
                value={accountsCsv}
                onChange={(e) => setAccountsCsv(e.target.value)}
                placeholder="account_id,account_type (roles auto-inferred if omitted)"
                className="w-full p-3 font-mono text-xs"
              />
            </div>

            <div className="k-tile p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <FileText className="w-4 h-4 text-[var(--link)]" />
                  <span>Bank Statement PDF</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useOcr}
                    onChange={(e) => setUseOcr(e.target.checked)}
                    className="accent-[#2F6BFF]"
                  />
                  <span>OCR Fallback</span>
                </label>
              </div>
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] hover:border-[var(--primary)] bg-[var(--surface-muted)] p-5 cursor-pointer text-center space-y-1.5 transition-colors">
                <Upload className="w-5 h-5 text-[var(--link)]" />
                <span className="text-sm font-medium text-[var(--text)]">
                  {pdfFileName
                    ? `Selected: ${pdfFileName}`
                    : "Drop or choose .pdf statement"}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  Parsed offline with pdfplumber
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await readFileAsBase64(file);
                    if (!isSupportedPdfFile(file, dataUrl)) {
                      setUploadFormatError(
                        `Unsupported file format '${file.name}'. Bank Statement upload requires a valid .pdf document.`
                      );
                      e.target.value = "";
                      return;
                    }
                    setUploadFormatError(null);
                    setPdfFileName(file.name);
                    setPdfBase64(dataUrl);
                  }}
                />
              </label>
            </div>

            <div className="k-tile p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                <FileText className="w-4 h-4 text-[var(--high)]" />
                <span>Victim Complaint / FIR Narrative</span>
              </div>
              <textarea
                aria-label="Complaint narrative text"
                rows={4}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Paste victim complaint e.g. 'Transferred Rs. 8,00,000 from V1 to suspect A1 via UPI...'"
                className="w-full p-3 text-sm"
              />
            </div>
          </div>

          {preFlight && (
            <div
              data-testid="preflight-quality-panel"
              className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
                preFlight.issueCount > 0
                  ? "bg-[var(--high-soft)] border-[var(--high-border)] text-[var(--high)]"
                  : "bg-[var(--safe-soft)] border-[var(--success-border)] text-[var(--safe)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span>
                  Pre-Import Data Check ({preFlight.rowCount} transaction row
                  {preFlight.rowCount === 1 ? "" : "s"})
                </span>
                <span>
                  {preFlight.issueCount === 0
                    ? "Ready to analyze"
                    : `${preFlight.issueCount} potential issue(s) detected`}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[var(--text)]">
                {preFlight.missingHeaderCols.length > 0 && (
                  <span className="text-[var(--high)]">
                    Missing columns: {preFlight.missingHeaderCols.join(", ")}
                  </span>
                )}
                <span>
                  Missing timestamps:{" "}
                  <strong className="font-mono">
                    {preFlight.missingTimestampRows}
                  </strong>
                </span>
                <span>
                  Duplicate txn IDs:{" "}
                  <strong className="font-mono">
                    {preFlight.duplicateTxnIds.length}
                  </strong>
                </span>
                <span>
                  Invalid amounts:{" "}
                  <strong className="font-mono">
                    {preFlight.invalidAmountRows}
                  </strong>
                </span>
                <span>
                  {preFlight.accountsProvided
                    ? `Unrecognized account IDs: ${preFlight.unrecognizedAccountIds.length}`
                    : "Account roles: auto-inferred"}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--border)]">
            <span className="text-xs text-[var(--text-secondary)]">
              Amounts parsed strictly as integer Indian rupees; malformed rows
              flagged transparently.
            </span>
            <button
              type="submit"
              disabled={loading || !hasUploadInput}
              className="k-btn-primary px-6"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>Analyze & Launch Case</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Demo Tools — Synthetic Generator */}
      {studioTab === "generator" && (
        <div className="k-card space-y-6 k-page-enter">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="gen-typology"
                className="block text-sm font-medium text-[var(--text)]"
              >
                Fraud Typology
              </label>
              <select
                id="gen-typology"
                value={genTypology}
                onChange={(e) => setGenTypology(e.target.value)}
                className="w-full h-10 px-3"
              >
                {TYPOLOGY_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-seed"
                className="block text-sm font-medium text-[var(--text)]"
              >
                Seed
              </label>
              <input
                id="gen-seed"
                type="number"
                value={genSeed}
                onChange={(e) => setGenSeed(Number(e.target.value) || 1)}
                className="w-full h-10 px-3 font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-noise"
                className="block text-sm font-medium text-[var(--text)]"
              >
                Retention Noise
              </label>
              <select
                id="gen-noise"
                value={genNoise}
                onChange={(e) => setGenNoise(e.target.value)}
                className="w-full h-10 px-3"
              >
                <option value="easy">Easy (Rapid Forward)</option>
                <option value="medium">Medium (Partial Hold)</option>
                <option value="hard">Hard (Delayed Dwell)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--border)]">
            <label className="inline-flex items-center gap-2 text-sm text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={genIncludeComplaint}
                onChange={(e) => setGenIncludeComplaint(e.target.checked)}
                className="accent-[#2F6BFF]"
              />
              <span>Attach FIR complaint template</span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={generating}
                onClick={() =>
                  void onGenerateSynthetic({
                    typology: genTypology,
                    seed: genSeed,
                    noise_level: genNoise,
                    load_immediately: false,
                    include_complaint: genIncludeComplaint,
                  })
                }
                className="k-btn-secondary"
              >
                <Sparkles className="w-4 h-4 text-[var(--link)]" />
                <span>Generate Files Only</span>
              </button>

              <button
                type="button"
                disabled={generating || loading}
                onClick={() =>
                  void onGenerateSynthetic({
                    typology: genTypology,
                    seed: genSeed,
                    noise_level: genNoise,
                    load_immediately: true,
                    include_complaint: genIncludeComplaint,
                  })
                }
                className="k-btn-primary px-5"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>Synthesize &amp; Open Case</span>
              </button>
            </div>
          </div>

          {generatedBundle && (
            <div className="k-tile p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[var(--text)]">
                    {generatedBundle.title}
                  </div>
                  {generatedBundle.loaded_case && (
                    <div className="text-xs font-mono text-[var(--safe)]">
                      Opened · Traced Remaining:{" "}
                      {formatINR(generatedBundle.loaded_case.recoverable_amount)}{" "}
                      (
                      {formatSharePercent(
                        generatedBundle.loaded_case.share_pct / 100
                      )}
                      )
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${generatedBundle.preset_id}_accounts.csv`,
                        generatedBundle.accounts_csv
                      )
                    }
                    className="k-btn-secondary !h-9 text-xs"
                  >
                    Download accounts.csv
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${generatedBundle.preset_id}_transactions.csv`,
                        generatedBundle.transactions_csv
                      )
                    }
                    className="k-btn-secondary !h-9 text-xs"
                  >
                    Download transactions.csv
                  </button>
                </div>
              </div>
              <pre className="text-xs font-mono text-[var(--text)] bg-[var(--surface-muted)] rounded-xl p-4 max-h-40 overflow-auto border border-[var(--border)]">
                {generatedBundle.transactions_csv}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
