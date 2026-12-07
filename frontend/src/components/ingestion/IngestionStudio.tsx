import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  MoreHorizontal,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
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
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { emitToast } from "../common/Toast";
import { CaseCard } from "./CaseCard";
import { FilterPopover, type SourceFilterType } from "./FilterPopover";
import { ImportTile } from "./ImportTile";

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
  const [sourceFilter, setSourceFilter] = useState<SourceFilterType>("all");
  const [typologyFilters, setTypologyFilters] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isGeneratorModalOpen, setIsGeneratorModalOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [downloadingPresetId, setDownloadingPresetId] = useState<string | null>(
    null
  );
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMoreMenuOpen]);

  useEffect(() => {
    if (!isImportModalOpen && !isGeneratorModalOpen && !inspectedBundle) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsImportModalOpen(false);
        setIsGeneratorModalOpen(false);
        setInspectedBundle(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isImportModalOpen, isGeneratorModalOpen, inspectedBundle]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = presets.filter((p) => {
      if (sourceFilter === "pdf" && !p.has_pdf) return false;
      if (sourceFilter === "fir" && !p.has_complaint) return false;
      if (sourceFilter === "csv" && p.source_kind !== "csv_bundle") return false;
      if (typologyFilters.length > 0) {
        const normalizedTypology = p.typology.toLowerCase().replace(/_/g, " ");
        if (!typologyFilters.some((tf) => normalizedTypology.includes(tf))) {
          return false;
        }
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.typology.toLowerCase().replace(/_/g, " ").includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      if (a.preset_id === "demo_case") return -1;
      if (b.preset_id === "demo_case") return 1;
      return 0;
    });
  }, [presets, sourceFilter, typologyFilters, searchQuery]);

  const handleFilesDropped = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadFormatError(null);
    for (const file of files) {
      const lowerName = file.name.toLowerCase();
      if (isSupportedCsvFile(file)) {
        const text = await readFileAsText(file);
        if (lowerName.includes("account")) {
          setAccountsCsv(text);
        } else {
          setTxnsCsv(text);
        }
      } else if (
        lowerName.endsWith(".pdf") ||
        file.type === "application/pdf"
      ) {
        const b64 = await readFileAsBase64(file);
        if (!isSupportedPdfFile(file, b64)) {
          setUploadFormatError(
            `Invalid PDF file '${file.name}'. Please provide a valid %PDF document.`
          );
          continue;
        }
        setPdfBase64(b64);
        setPdfFileName(file.name);
      } else if (
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".log") ||
        lowerName.endsWith(".md")
      ) {
        setComplaintText(await readFileAsText(file));
      } else {
        setUploadFormatError(
          `Unsupported file format '${file.name}'. Drop a valid .pdf, .csv, or FIR .txt file.`
        );
      }
    }
    setIsImportModalOpen(true);
  };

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
    setIsImportModalOpen(false);
  };

  const hasUploadInput = Boolean(
    txnsCsv.trim() || pdfBase64.trim() || complaintText.trim()
  );

  return (
    <div data-testid="ingestion-studio" className="space-y-4">
      {/* Page Header */}
      <div className="space-y-3">
        <div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-[20px] font-semibold text-[var(--text)] leading-tight">
              Cases &amp; intake
            </h1>
            <span
              data-testid="cases-count-label"
              className="text-[14px] font-medium text-[var(--text-secondary)] tabular-nums"
            >
              · {presets.length}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Open a prepared scenario, import bank data, or generate a synthetic ring.
          </p>
        </div>

        {/* Single-Line Toolbar (Search + Filter + Overflow Menu) */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              aria-label="Search test cases"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cases or typologies..."
              className="h-10 w-full rounded-[8px] border border-[var(--border-control)] bg-[var(--surface)] pl-9 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-secondary)] focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            />
          </div>

          <FilterPopover
            sourceFilter={sourceFilter}
            typologyFilters={typologyFilters}
            onApply={(nextSource, nextTypologies) => {
              setSourceFilter(nextSource);
              setTypologyFilters(nextTypologies);
            }}
            onClear={() => {
              setSourceFilter("all");
              setTypologyFilters([]);
            }}
          />

          <div ref={moreMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              aria-label="More case tools"
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              data-testid="ingestion-more-menu-btn"
              className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border-control)] bg-[var(--surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {isMoreMenuOpen && (
              <div
                role="menu"
                aria-label="Case tools"
                className="absolute right-0 top-12 z-30 w-56 rounded-[10px] border border-[var(--border)] bg-[var(--overlay)] p-1.5"
                style={{ boxShadow: "var(--shadow-overlay)" }}
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-item-demo-tools"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setIsGeneratorModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <FlaskConical className="h-4 w-4 shrink-0 text-[var(--link)]" />
                  <div>
                    <div>Demo Tools</div>
                    <div className="text-[11px] font-normal text-[var(--text-secondary)]">
                      Synthetic ring generator
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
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

      {/* Case Vault Grid */}
      <div className="space-y-4">
        {presetsLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-[212px] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
              >
                <div className="h-4 w-28 glass-skeleton" />
                <div className="h-5 w-48 glass-skeleton" />
                <div className="h-10 w-full glass-skeleton" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {filteredPresets.length === 0 && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-center py-6 px-6 space-y-3">
                <p className="text-[14px] text-[var(--text-secondary)]">
                  {presets.length === 0
                    ? "No cases in vault yet."
                    : "No scenarios match your search filter."}
                </p>
                {presets.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setIsGeneratorModalOpen(true)}
                    className="btn-glass-primary h-9 px-4 text-[13px] font-medium"
                  >
                    Generate synthetic case
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSourceFilter("all");
                      setTypologyFilters([]);
                    }}
                    className="h-8 px-3.5 rounded-[8px] border border-[var(--border-control)] bg-[var(--surface-muted)] text-[13px] font-medium text-[var(--text)] hover:border-[var(--primary)]"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            )}

            <div
              data-testid="cases-grid"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {filteredPresets.map((p) => (
                <CaseCard
                  key={p.preset_id}
                  preset={p}
                  role={role}
                  loading={loading}
                  downloading={downloadingPresetId === p.preset_id}
                  onOpen={(presetId) => {
                    void onLoadPreset(presetId);
                  }}
                  onDownload={async (presetId) => {
                    setDownloadingPresetId(presetId);
                    try {
                      const files = await onFetchPresetFiles(presetId);
                      if (files) setInspectedBundle(files);
                    } finally {
                      setDownloadingPresetId(null);
                    }
                  }}
                />
              ))}

              <ImportTile
                onOpenImport={() => setIsImportModalOpen(true)}
                onFilesDropped={(files) => {
                  void handleFilesDropped(files);
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* Bundle Files Inspector Modal */}
      {inspectedBundle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Bundle Files: ${inspectedBundle.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
          onClick={() => setInspectedBundle(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
            style={{ boxShadow: "var(--shadow-overlay)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[15px] font-semibold text-[var(--text)]">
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
                <button
                  type="button"
                  aria-label="Close bundle files modal"
                  onClick={() => setInspectedBundle(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="text-xs font-mono text-[var(--text)] bg-[var(--surface-muted)] rounded-xl p-4 max-h-80 overflow-auto border border-[var(--border)]">
              {inspectedBundle.transactions_csv ||
                inspectedBundle.complaint_text ||
                "Binary PDF bundle ready to load."}
            </pre>
          </div>
        </div>
      )}

      {/* Modal: Import Case Data */}
      {isImportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Import Case Data"
          data-testid="import-case-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
          onClick={() => setIsImportModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5"
            style={{ boxShadow: "var(--shadow-overlay)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Import Case Data
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                  Upload CSV ledgers, bank statement PDFs, or FIR complaint transcripts.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close import modal"
                onClick={() => setIsImportModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleUploadSubmit}
              className="space-y-6"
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
          </div>
        </div>
      )}

      {/* Modal: Demo Tools — Synthetic Generator */}
      {isGeneratorModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Demo Tools"
          data-testid="demo-tools-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
          onClick={() => setIsGeneratorModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5"
            style={{ boxShadow: "var(--shadow-overlay)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Demo Tools · Synthetic Case Generator
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                  Generate reproducible fraud rings and transaction ledgers for investigation demos.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close demo tools modal"
                onClick={() => setIsGeneratorModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-6">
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
                onClick={async () => {
                  await onGenerateSynthetic({
                    typology: genTypology,
                    seed: genSeed,
                    noise_level: genNoise,
                    load_immediately: true,
                    include_complaint: genIncludeComplaint,
                  });
                  setIsGeneratorModalOpen(false);
                }}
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
          </div>
        </div>
      )}
    </div>
  );
};
