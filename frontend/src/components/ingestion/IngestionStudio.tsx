import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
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
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import {
  ForensicTable,
  type ForensicColumn,
  type TableDensity,
} from "../forensic/ForensicTable";
import { AccountChip, Money } from "../forensic/primitives";
import { MiniMoneyLine } from "../layout/GoldenHourBar";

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
  { value: "layering", label: "Shell-company layering" },
  { value: "circular", label: "Circular wash loop" },
  { value: "fan_in_out", label: "Fan-in / fan-out aggregator" },
  { value: "structuring", label: "Sub-threshold structuring" },
  { value: "dormant_activation", label: "Dormant account burst" },
  { value: "upi_collect_scam", label: "UPI collect-request scam" },
  { value: "upi_digital_arrest", label: "Digital arrest coerced transfer" },
  { value: "upi_mule_vpa_churn", label: "Mule-VPA high-velocity churn" },
  { value: "upi_qr_swap", label: "QR-swap merchant hijack" },
  { value: "upi_refund_fraud", label: "Fake refund collect fraud" },
];

/* Exact canonical sample ledger yielding ₹6,30,000 recoverable into COL_APEX */
const SAMPLE_CUSTOM_TXNS = `txn_id,from_account,to_account,amount,timestamp,channel
TX_101,VIC_SHARMA,MULE_ALPHA,650000,2025-02-15T10:02:00,UPI
TX_102,VIC_MEHTA,MULE_BETA,480000,2025-02-15T10:04:00,UPI
TX_103,MULE_ALPHA,COL_APEX,600000,2025-02-15T10:19:00,IMPS
TX_104,MULE_BETA,COL_APEX,450000,2025-02-15T10:25:00,IMPS
TX_105,COL_APEX,OFFRAMP_VASP,500000,2025-02-15T11:10:00,RTGS`;

function formatTypeLabel(raw: string): string {
  const norm = raw.toLowerCase().trim();
  if (norm === "fan_in_out" || norm === "fan in out") return "Fan-in/out";
  if (norm === "dormant_activation" || norm === "dormant activation") {
    return "Dormant";
  }
  if (norm === "pdf_ingestion") return "Statement ledger";
  if (norm === "pdf_plus_complaint") return "Statement + FIR";
  const clean = raw.replace(/_/g, " ").trim();
  if (!clean) return "Unclassified";
  if (clean.toLowerCase().startsWith("upi ")) {
    return "UPI " + clean.slice(4);
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function getIncidentDateMeta(p: CasePresetSummary): {
  dateOnly: string;
  fullIst: string;
} {
  if (
    p.preset_id === "demo_case" ||
    p.preset_id === "pdf_clean_statement" ||
    p.preset_id === "pdf_noisy_complaint"
  ) {
    return {
      dateOnly: "15 Jan 2024",
      fullIst: "15 Jan 2024, 10:05–16:30 IST",
    };
  }
  if (p.typology.toLowerCase().includes("upi")) {
    return {
      dateOnly: "18 Feb 2024",
      fullIst: "18 Feb 2024, 19:15 IST",
    };
  }
  return {
    dateOnly: "12 Feb 2024",
    fullIst: "12 Feb 2024, 17:40 IST",
  };
}

function stripCanonicalSuffix(title: string): string {
  return title.replace(/\s*\(Canonical Demo\)\s*/i, "").trim();
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Failed to read text file"));
    reader.readAsText(file);
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Failed to read binary file"));
    reader.readAsDataURL(file);
  });
}

function isSupportedCsvFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith(".csv") ||
    file.type === "text/csv" ||
    file.type === "application/vnd.ms-excel"
  );
}

function isSupportedPdfFile(file: File, dataUrl: string): boolean {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".pdf") && file.type !== "application/pdf") {
    return false;
  }
  const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] ?? "" : dataUrl;
  return b64.startsWith("JVBERi0");
}

interface CsvPreFlightSummary {
  hasContent: boolean;
  totalRows: number;
  missingHeaderCols: string[];
  missingTimestamps: number;
  invalidAmounts: number;
  duplicateTxnIds: string[];
  unrecognizedAccounts: string[];
}

function analyzeCsvPreFlight(
  txnsCsvText: string,
  accountsCsvText: string
): CsvPreFlightSummary {
  const trimmed = txnsCsvText.trim();
  if (!trimmed) {
    return {
      hasContent: false,
      totalRows: 0,
      missingHeaderCols: [],
      missingTimestamps: 0,
      invalidAmounts: 0,
      duplicateTxnIds: [],
      unrecognizedAccounts: [],
    };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {
      hasContent: false,
      totalRows: 0,
      missingHeaderCols: [],
      missingTimestamps: 0,
      invalidAmounts: 0,
      duplicateTxnIds: [],
      unrecognizedAccounts: [],
    };
  }

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const required = [
    "txn_id",
    "from_account",
    "to_account",
    "amount",
    "timestamp",
  ];
  const missingHeaderCols = required.filter((col) => !headers.includes(col));

  const idxTxn = headers.indexOf("txn_id");
  const idxFrom = headers.indexOf("from_account");
  const idxTo = headers.indexOf("to_account");
  const idxAmt = headers.indexOf("amount");
  const idxTs = headers.indexOf("timestamp");

  const knownAccounts = new Set<string>();
  const acctTrimmed = accountsCsvText.trim();
  if (acctTrimmed) {
    const acctLines = acctTrimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (acctLines.length > 1) {
      const aHeaders = acctLines[0]
        .split(",")
        .map((h) => h.trim().toLowerCase());
      const aIdx = aHeaders.indexOf("account_id");
      for (let i = 1; i < acctLines.length; i++) {
        const cols = acctLines[i].split(",").map((c) => c.trim());
        const id = cols[aIdx >= 0 ? aIdx : 0];
        if (id) knownAccounts.add(id);
      }
    }
  }

  const seenTxns = new Set<string>();
  const dupSet = new Set<string>();
  const unrecSet = new Set<string>();
  let missingTimestamps = 0;
  let invalidAmounts = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    if (idxTxn >= 0) {
      const tid = cols[idxTxn] ?? "";
      if (tid) {
        if (seenTxns.has(tid)) dupSet.add(tid);
        seenTxns.add(tid);
      }
    }
    if (idxTs >= 0 && !(cols[idxTs] ?? "")) {
      missingTimestamps += 1;
    }
    if (idxAmt >= 0) {
      const amtStr = cols[idxAmt] ?? "";
      const amt = Number(amtStr);
      if (!amtStr || !Number.isFinite(amt) || amt <= 0) {
        invalidAmounts += 1;
      }
    }
    if (knownAccounts.size > 0) {
      const fa = idxFrom >= 0 ? cols[idxFrom] : "";
      const ta = idxTo >= 0 ? cols[idxTo] : "";
      if (fa && !knownAccounts.has(fa)) unrecSet.add(fa);
      if (ta && !knownAccounts.has(ta)) unrecSet.add(ta);
    }
  }

  return {
    hasContent: true,
    totalRows: Math.max(0, lines.length - 1),
    missingHeaderCols,
    missingTimestamps,
    invalidAmounts,
    duplicateTxnIds: Array.from(dupSet),
    unrecognizedAccounts: Array.from(unrecSet),
  };
}

interface PortalRowMenuState {
  preset: CasePresetSummary;
  top?: number;
  bottom?: number;
  right: number;
}

export const IngestionStudio: React.FC<IngestionStudioProps> = ({
  role,
  presets,
  presetsLoading,
  loading,
  generating,
  ingestionReport,
  generatedBundle,
  onLoadPreset,
  onUploadCustom,
  onGenerateSynthetic,
  onFetchPresetFiles,
  onGoToGraph,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [sourceFilter, setSourceFilter] = useState<string>("");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [density, setDensity] = useState<TableDensity>("compact");

  // Header split dropdown ("Add case ▾")
  const [addDropdownOpen, setAddDropdownOpen] = useState(false);
  const addDropdownRef = useRef<HTMLDivElement | null>(null);

  const [addModalMode, setAddModalMode] = useState<
    "import" | "generate" | null
  >(null);

  // Portal-rendered row action menu (never clipped by scroll container, auto-flips near bottom)
  const [rowMenuState, setRowMenuState] = useState<PortalRowMenuState | null>(
    null
  );
  const rowMenuPortalRef = useRef<HTMLDivElement | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [inspectedBundle, setInspectedBundle] =
    useState<PresetFilesResponse | null>(null);
  const [bundleTab, setBundleTab] = useState<
    "transactions" | "accounts" | "complaint"
  >("transactions");
  const [copiedBundle, setCopiedBundle] = useState(false);

  // Custom Upload State
  const [caseName, setCaseName] = useState("Custom Cyber-Cell Case");
  const [txnsCsv, setTxnsCsv] = useState("");
  const [accountsCsv, setAccountsCsv] = useState("");
  const [pdfBase64, setPdfBase64] = useState("");
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [complaintText, setComplaintText] = useState("");
  const [useOcr, setUseOcr] = useState(false);
  const [uploadFormatError, setUploadFormatError] = useState<string | null>(
    null
  );

  const preFlight = useMemo(
    () => analyzeCsvPreFlight(txnsCsv, accountsCsv),
    [txnsCsv, accountsCsv]
  );

  // Synthetic Generator State
  const [genTypology, setGenTypology] = useState("layering");
  const [genSeed, setGenSeed] = useState(2026);
  const [genNoise, setGenNoise] = useState("medium");
  const [genIncludeComplaint, setGenIncludeComplaint] = useState(true);

  // Close Add-case dropdown on outside click or Escape
  useEffect(() => {
    if (!addDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        addDropdownRef.current &&
        !addDropdownRef.current.contains(e.target as Node)
      ) {
        setAddDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [addDropdownOpen]);

  // Close portal RowMenu on outside click, Escape, scroll, or resize
  useEffect(() => {
    if (!rowMenuState) return;
    const onPointer = (e: MouseEvent) => {
      if (
        rowMenuPortalRef.current &&
        rowMenuPortalRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setRowMenuState(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRowMenuState(null);
    };
    const dismiss = () => setRowMenuState(null);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [rowMenuState]);

  useEffect(() => {
    if (!addModalMode && !inspectedBundle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAddModalMode(null);
        setInspectedBundle(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [addModalMode, inspectedBundle]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogOpen = Boolean(addModalMode || inspectedBundle);

  useEffect(() => {
    if (!dialogOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [dialogOpen]);

  const canonicalCase = useMemo(
    () => presets.find((p) => p.preset_id === "demo_case") ?? null,
    [presets]
  );

  const matchesActiveFilters = useCallback(
    (p: CasePresetSummary): boolean => {
      if (sourceFilter === "prepared" && p.source_kind !== "csv_bundle") {
        return false;
      }
      if (sourceFilter === "pdf" && !p.has_pdf) return false;
      if (sourceFilter === "fir" && !p.has_complaint) return false;

      if (typeFilter) {
        const norm = p.typology.toLowerCase();
        if (typeFilter === "upi") {
          if (!norm.includes("upi")) return false;
        } else if (!norm.includes(typeFilter)) {
          return false;
        }
      }

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.typology.toLowerCase().replace(/_/g, " ").includes(q) ||
        (p.top_collector ?? "").toLowerCase().includes(q)
      );
    },
    [sourceFilter, typeFilter, searchQuery]
  );

  const showPinnedCanonical = useMemo(
    () => Boolean(canonicalCase && matchesActiveFilters(canonicalCase)),
    [canonicalCase, matchesActiveFilters]
  );

  const tableRows = useMemo(
    () =>
      presets.filter(
        (p) => p.preset_id !== "demo_case" && matchesActiveFilters(p)
      ),
    [presets, matchesActiveFilters]
  );

  const nonCanonicalTotal = useMemo(
    () => presets.filter((p) => p.preset_id !== "demo_case").length,
    [presets]
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() || typeFilter || sourceFilter
  );

  // Max recoverable among table rows for subtle proportion scale bar
  const maxTableRecoverable = useMemo(
    () => Math.max(1, ...tableRows.map((r) => r.recoverable_amount)),
    [tableRows]
  );

  const handleExportPreset = useCallback(
    async (presetId: string) => {
      setDownloadingId(presetId);
      try {
        const files = await onFetchPresetFiles(presetId);
        if (files) {
          setBundleTab(
            files.transactions_csv
              ? "transactions"
              : files.accounts_csv
                ? "accounts"
                : "complaint"
          );
          setCopiedBundle(false);
          setInspectedBundle(files);
        }
      } finally {
        setDownloadingId(null);
      }
    },
    [onFetchPresetFiles]
  );

  const handleOpenRowMenu = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>, preset: CasePresetSummary) => {
      e.stopPropagation();
      if (rowMenuState?.preset.preset_id === preset.preset_id) {
        setRowMenuState(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const estHeight = 80;
      const flipUp = rect.bottom + 4 + estHeight > window.innerHeight;
      setRowMenuState({
        preset,
        right: window.innerWidth - rect.right,
        ...(flipUp
          ? { bottom: window.innerHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
      });
    },
    [rowMenuState]
  );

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
    setAddModalMode(null);
  };

  const hasUploadInput = Boolean(
    txnsCsv.trim() || pdfBase64.trim() || complaintText.trim()
  );

  const activeBundleContent = useMemo(() => {
    if (!inspectedBundle) return "";
    if (bundleTab === "transactions") {
      return (
        inspectedBundle.transactions_csv ||
        "Binary PDF statement bundle ready to open."
      );
    }
    if (bundleTab === "accounts") {
      return inspectedBundle.accounts_csv || "No account registry CSV.";
    }
    return inspectedBundle.complaint_text || "No FIR complaint text attached.";
  }, [inspectedBundle, bundleTab]);

  /* Shared 7-column layout between Pinned Row and ForensicTable */
  const columns: ForensicColumn<CasePresetSummary>[] = useMemo(
    () => [
      {
        key: "title",
        header: "Case",
        colStyle: { width: "29%" },
        sortValue: (r) => r.title,
        render: (r) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-sans font-medium text-[var(--ink)]">
              {r.title}
            </span>
            {r.has_pdf && (
              <span className="shrink-0 rounded-[var(--r-input)] bg-[var(--info-tint-10)] px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-[var(--info-text)]">
                PDF
              </span>
            )}
            {r.has_complaint && (
              <span className="shrink-0 rounded-[var(--r-input)] bg-[var(--info-tint-10)] px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-[var(--info-text)]">
                FIR
              </span>
            )}
          </div>
        ),
      },
      {
        key: "type",
        header: "Type",
        colStyle: { width: "14%" },
        sortValue: (r) => formatTypeLabel(r.typology),
        render: (r) => (
          <span className="truncate whitespace-nowrap font-sans text-[13px] text-[var(--ink-muted)]">
            {formatTypeLabel(r.typology)}
          </span>
        ),
      },
      {
        key: "topology",
        header: "Accounts / txns",
        align: "right",
        colStyle: { width: "13%" },
        sortValue: (r) => r.num_transactions,
        render: (r) => (
          <span className="font-sans text-[13px] tabular-nums text-[var(--ink-muted)]">
            <span className="text-[var(--ink)]">{r.num_accounts}</span> /{" "}
            {r.num_transactions}
          </span>
        ),
      },
      {
        key: "recoverable",
        header: "Recoverable",
        align: "right",
        colStyle: { width: "13%" },
        sortValue: (r) => r.recoverable_amount,
        render: (r) => {
          const barPct = Math.max(
            4,
            Math.round((r.recoverable_amount / maxTableRecoverable) * 100)
          );
          const isHighValue = r.recoverable_amount >= 500_000;
          return (
            <div className="inline-flex items-center justify-end gap-2">
              <span
                aria-hidden="true"
                className="hidden h-1 w-8 overflow-hidden rounded-full bg-[var(--surface-subtle)] xl:inline-flex"
              >
                <span
                  style={{ width: `${barPct}%` }}
                  className={`h-full rounded-full ${isHighValue
                    ? "bg-[var(--violet)]"
                    : "bg-[var(--hairline-strong)]"
                    }`}
                />
              </span>
              <Money
                amount={r.recoverable_amount}
                className={`text-[13px] ${isHighValue
                  ? "font-medium text-[var(--ink)]"
                  : "text-[var(--ink)]"
                  }`}
              />
            </div>
          );
        },
      },
      {
        key: "collector",
        header: "Collector",
        colStyle: { width: "18%" },
        sortValue: (r) => r.top_collector ?? "",
        render: (r) =>
          r.top_collector ? (
            <AccountChip accountId={r.top_collector} role={role} />
          ) : (
            <span className="text-[var(--ink-muted)]">—</span>
          ),
      },
      {
        key: "incidentDate",
        header: "Incident date",
        colStyle: { width: "10%" },
        sortValue: (r) => Date.parse(getIncidentDateMeta(r).dateOnly),
        render: (r) => {
          const meta = getIncidentDateMeta(r);
          return (
            <span
              title={meta.fullIst}
              className="whitespace-nowrap font-sans text-[13px] tabular-nums text-[var(--ink-muted)]"
            >
              {meta.dateOnly}
            </span>
          );
        },
      },
      {
        key: "menu",
        header: "",
        align: "right",
        colStyle: { width: "3%" },
        render: (r) => {
          const menuOpen = rowMenuState?.preset.preset_id === r.preset_id;
          return (
            <div
              className="inline-flex justify-end"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") e.stopPropagation();
              }}
            >
              <button
                type="button"
                aria-label={`Actions for ${r.title}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                data-testid={`row-menu-${r.preset_id}`}
                onClick={(e) => handleOpenRowMenu(e, r)}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] transition-opacity duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${menuOpen
                  ? "opacity-100 bg-[var(--surface-subtle)] text-[var(--ink)]"
                  : "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100"
                  }`}
              >
                {downloadingId === r.preset_id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MoreHorizontal className="h-4 w-4" />
                )}
              </button>
            </div>
          );
        },
      },
    ],
    [role, rowMenuState, downloadingId, maxTableRecoverable, handleOpenRowMenu]
  );

  return (
    <div data-testid="ingestion-studio" className="w-full space-y-5">
      {/* Page Header: Title + 1-line subtitle + quiet validation status + Split "Add case ▾" */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="font-sans text-[20px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Cases &amp; intake
          </h1>
          <p className="font-sans text-[13px] text-[var(--ink-muted)]">
            Open a case to investigate it, or add one.
          </p>

          {/* Quiet 12px ingestion summary line directly beneath subtitle */}
          {ingestionReport &&
            (() => {
              const errCount = ingestionReport.parse_errors.length;
              const firstErr = ingestionReport.parse_errors[0]?.reason;
              const dupCount = ingestionReport.duplicates_removed ?? 0;
              const dupIds = ingestionReport.duplicate_txn_ids ?? [];
              const unrec = ingestionReport.unrecognized_accounts ?? [];
              const conservation = ingestionReport.conservation_check;

              const isClean =
                errCount === 0 &&
                dupCount === 0 &&
                (!conservation || conservation.conserved);

              const errPart =
                errCount === 0
                  ? "0 errors"
                  : `${errCount} flagged${firstErr ? ` (${firstErr})` : ""}`;
              const dupPart =
                dupCount === 0
                  ? "0 duplicates"
                  : `${dupCount} removed${dupIds.length > 0 ? ` (${dupIds[0]})` : ""
                  }`;
              const consPart = !conservation
                ? "Conservation not checked"
                : conservation.conserved
                  ? "Conserved"
                  : "Inconsistent";
              const regPart =
                unrec.length > 0
                  ? unrec.map((a) => maskAccountId(a, role)).join(", ")
                  : ingestionReport.account_types_inferred
                    ? "Auto-inferred"
                    : "Registry matched";

              return (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 font-sans text-[12px] font-normal text-[var(--ink-muted)]">
                  {isClean ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-[var(--verified-text)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0 text-[var(--high-text)]"
                      aria-hidden="true"
                    />
                  )}
                  <span data-testid="ingestion-report-banner">
                    Loaded{" "}
                    <span className="font-medium text-[var(--ink)]">
                      {ingestionReport.case_name}
                    </span>{" "}
                    ({formatINR(ingestionReport.recoverable_amount)}{" "}
                    recoverable){" "}
                    <button
                      type="button"
                      onClick={onGoToGraph}
                      className="font-medium text-[var(--violet)] underline underline-offset-2 hover:text-[var(--violet-hover)]"
                    >
                      Open Money-Flow Graph
                    </button>
                  </span>
                  <span aria-hidden="true">—</span>
                  <span data-testid="data-quality-report">
                    <span className="sr-only">
                      Data-Quality Validation Report:{" "}
                    </span>
                    {errPart} · {dupPart} · {consPart} · {regPart}
                  </span>
                </div>
              );
            })()}
        </div>

        {/* Split "Add case ▾" control: main click opens Import (preserves testid), chevron reveals both */}
        <div ref={addDropdownRef} className="relative inline-flex shrink-0">
          <button
            type="button"
            data-testid="import-case-tile"
            onClick={() => {
              setAddDropdownOpen(false);
              setAddModalMode("import");
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-l-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] pl-3 pr-2.5 font-sans text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)] hover:text-[var(--violet)] focus:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add case</span>
          </button>
          <button
            type="button"
            aria-label="More add case options"
            aria-haspopup="menu"
            aria-expanded={addDropdownOpen}
            onClick={() => setAddDropdownOpen((prev) => !prev)}
            className="inline-flex h-8 w-7 items-center justify-center rounded-r-[var(--r-input)] border border-l-0 border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-muted)] transition-colors hover:border-[var(--violet)] hover:text-[var(--ink)] focus:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {addDropdownOpen && (
            <div
              role="menu"
              aria-label="Add case options"
              className="k-float-glass absolute right-0 top-9 z-40 w-60 p-1 text-left"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAddDropdownOpen(false);
                  setAddModalMode("import");
                }}
                className="flex w-full items-start gap-2.5 rounded-[var(--r-input)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-subtle)] focus:outline-none focus-visible:bg-[var(--violet-tint)]"
              >
                <Upload
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--violet)]"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block font-sans text-[13px] font-medium text-[var(--ink)]">
                    Import statements &amp; FIR
                  </span>
                  <span className="block font-sans text-[11px] text-[var(--ink-muted)]">
                    CSV ledger, bank PDF, or complaint text
                  </span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAddDropdownOpen(false);
                  setAddModalMode("generate");
                }}
                className="flex w-full items-start gap-2.5 rounded-[var(--r-input)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-subtle)] focus:outline-none focus-visible:bg-[var(--violet-tint)]"
              >
                <FlaskConical
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block font-sans text-[13px] font-medium text-[var(--ink)]">
                    Generate synthetic scenario
                  </span>
                  <span className="block font-sans text-[11px] text-[var(--ink-muted)]">
                    Deterministic seed &amp; fraud typology
                  </span>
                </span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Pinned Canonical Case: exact 7-column grid alignment, 1px violet@30% border, 6px radius, no left stripe */}
      {showPinnedCanonical && canonicalCase && (
        <section
          aria-label="Pinned canonical case"
          data-testid="preset-card-demo_case"
          className="overflow-hidden rounded-[var(--r-panel)] border border-[var(--violet-border-30)] bg-[var(--surface)] transition-colors duration-150"
        >
          {/* Tier 1: Data row aligned to the 7 table columns */}
          <div className="grid grid-cols-1 items-center gap-y-1.5 py-3 lg:grid-cols-[29%_14%_13%_13%_18%_10%_3%]">
            <div className="min-w-0 px-3">
              <div className="truncate font-sans text-[13px] font-semibold text-[var(--ink)]">
                {stripCanonicalSuffix(canonicalCase.title)}
              </div>
              <div className="font-sans text-[12px] text-[var(--ink-muted)]">
                Canonical Demo
              </div>
            </div>

            <div className="px-3 font-sans text-[13px] text-[var(--ink-muted)]">
              {formatTypeLabel(canonicalCase.typology)}
            </div>

            <div className="px-3 font-sans text-[13px] tabular-nums text-[var(--ink-muted)] lg:text-right">
              <span className="text-[var(--ink)]">
                {canonicalCase.num_accounts}
              </span>{" "}
              / {canonicalCase.num_transactions}
            </div>

            <div className="px-3 lg:text-right">
              <Money
                amount={canonicalCase.recoverable_amount}
                className="text-[13px] font-semibold text-[var(--ink)]"
              />
            </div>

            <div className="min-w-0 px-3">
              {canonicalCase.top_collector ? (
                <AccountChip
                  accountId={canonicalCase.top_collector}
                  role={role}
                />
              ) : (
                <span className="text-[var(--ink-muted)]">—</span>
              )}
            </div>

            <div
              title={getIncidentDateMeta(canonicalCase).fullIst}
              className="whitespace-nowrap px-3 font-sans text-[13px] tabular-nums text-[var(--ink-muted)]"
            >
              {getIncidentDateMeta(canonicalCase).dateOnly}
            </div>

            <div className="hidden lg:block" />
          </div>

          {/* Tier 2: Hairline-separated Golden Hour MiniMoneyLine + actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--hairline)] bg-[var(--paper)]/60 px-3 py-2.5">
            <div className="min-w-[240px] flex-1">
              <MiniMoneyLine
                recoverableAmount={canonicalCase.recoverable_amount}
                exitedAmount={1_800_000}
                shareFraction={
                  canonicalCase.share_pct > 1
                    ? canonicalCase.share_pct / 100
                    : canonicalCase.share_pct || 0.4194
                }
                labelsPosition="below"
                animateOnce
              />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={downloadingId === canonicalCase.preset_id}
                onClick={() => void handleExportPreset(canonicalCase.preset_id)}
                data-testid="download-preset-demo_case"
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink-muted)] transition-colors hover:border-[var(--violet)] hover:text-[var(--ink)] disabled:opacity-50"
              >
                {downloadingId === canonicalCase.preset_id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void onLoadPreset(canonicalCase.preset_id)}
                data-testid="open-preset-demo_case"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-3.5 font-sans text-[13px] font-medium text-[var(--on-violet)] transition-colors hover:bg-[var(--violet-hover)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <span>Open case</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Single Filter Row + Case Boxes / Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Flex-wrapped search input so global CSS padding never overlaps the icon */}
            <div className="flex h-8 w-64 items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 focus-within:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--focus-ring-soft,var(--violet-tint))]">
              <Search
                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search test cases"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cases…"
                className="h-full min-w-0 flex-1 !border-0 !bg-transparent !p-0 font-sans text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:!outline-none focus:!ring-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <select
              aria-label="Type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`h-8 rounded-[var(--r-input)] border bg-[var(--surface)] pl-2.5 pr-7 font-sans text-[13px] ${typeFilter
                ? "border-[var(--violet)] text-[var(--ink)]"
                : "border-[var(--hairline-strong)] text-[var(--ink)]"
                }`}
            >
              <option value="">Type</option>
              <option value="layering">Layering</option>
              <option value="circular">Circular</option>
              <option value="structuring">Structuring</option>
              <option value="dormant">Dormant</option>
              <option value="fan">Fan-in/out</option>
              <option value="upi">UPI</option>
            </select>

            <select
              aria-label="Source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className={`h-8 rounded-[var(--r-input)] border bg-[var(--surface)] pl-2.5 pr-7 font-sans text-[13px] ${sourceFilter
                ? "border-[var(--violet)] text-[var(--ink)]"
                : "border-[var(--hairline-strong)] text-[var(--ink)]"
                }`}
            >
              <option value="">Source</option>
              <option value="prepared">Prepared</option>
              <option value="pdf">PDF</option>
              <option value="fir">FIR</option>
            </select>

            {hasActiveFilters && (
              <div className="flex items-center gap-2 pl-1 font-sans text-[12px] text-[var(--ink-muted)] tabular-nums">
                <span>
                  {tableRows.length} of {nonCanonicalTotal} cases
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setTypeFilter("");
                    setSourceFilter("");
                  }}
                  className="inline-flex items-center gap-1 rounded-[2px] text-[var(--violet)] hover:underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!hasActiveFilters && !presetsLoading && nonCanonicalTotal > 0 && (
              <span className="hidden font-sans text-[12px] tabular-nums text-[var(--ink-muted)] sm:inline">
                {nonCanonicalTotal} additional cases
              </span>
            )}

            {viewMode === "table" && (
              <select
                aria-label="Density"
                value={density}
                onChange={(e) => setDensity(e.target.value as TableDensity)}
                className="h-8 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] pl-2.5 pr-7 font-sans text-[12px] text-[var(--ink-muted)]"
              >
                <option value="compact">Density: Compact</option>
                <option value="comfortable">Density: Comfortable</option>
              </select>
            )}

            {/* Boxes / Table view switcher */}
            <div
              role="group"
              aria-label="Case layout view"
              className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                onClick={() => setViewMode("cards")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2 font-sans text-[12px] font-medium transition-colors ${viewMode === "cards"
                  ? "bg-[var(--violet-tint)] text-[var(--violet)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Boxes</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => setViewMode("table")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2 font-sans text-[12px] font-medium transition-colors ${viewMode === "table"
                  ? "bg-[var(--violet-tint)] text-[var(--violet)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* Forensic Dossier Boxes Grid (default) OR Dense Table */}
        {viewMode === "cards" ? (
          presetsLoading ? (
            <div
              aria-busy="true"
              aria-label="Loading investigation cases"
              className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={`card-skel-${idx}`}
                  className="h-44 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-4 space-y-3"
                >
                  <div className="h-3.5 w-24 rounded-[2px] bg-[var(--surface-subtle)]" />
                  <div className="h-4 w-3/4 rounded-[2px] bg-[var(--surface-subtle)]" />
                  <div className="h-3 w-full rounded-[2px] bg-[var(--surface-subtle)]" />
                  <div className="pt-4 h-6 w-32 rounded-[2px] bg-[var(--surface-subtle)]" />
                </div>
              ))}
            </div>
          ) : tableRows.length === 0 ? (
            <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] px-4 py-10 text-center font-sans text-[13px] text-[var(--ink-muted)]">
              <div className="mx-auto max-w-md space-y-2.5">
                <p>
                  {presets.length === 0
                    ? "No investigation ledgers available. Use Add case to import statements or generate a scenario."
                    : "No cases match the active filter."}
                </p>
                {presets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setTypeFilter("");
                      setSourceFilter("");
                    }}
                    className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              role="list"
              aria-label="Investigation cases"
              className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
            >
              {tableRows.map((r) => {
                const dateMeta = getIncidentDateMeta(r);
                const menuOpen = rowMenuState?.preset.preset_id === r.preset_id;
                const shareFraction =
                  r.share_pct > 1
                    ? Math.min(1, r.share_pct / 100)
                    : r.share_pct > 0
                      ? r.share_pct
                      : Math.min(1, r.recoverable_amount / maxTableRecoverable);
                const barPct = Math.max(6, Math.round(shareFraction * 100));
                const isHighValue = r.recoverable_amount >= 500_000;

                return (
                  <article
                    key={r.preset_id}
                    role="listitem"
                    tabIndex={0}
                    data-testid={`preset-card-${r.preset_id}`}
                    onClick={() => void onLoadPreset(r.preset_id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void onLoadPreset(r.preset_id);
                      }
                    }}
                    className="group/row flex cursor-pointer flex-col justify-between rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] transition-colors duration-150 hover:border-[var(--violet-border-30)] hover:bg-[var(--violet-hover-4)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
                  >
                    <div className="space-y-3 p-4">
                      {/* Top strip: typology + source badges + date + menu */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="truncate rounded-[var(--r-input)] bg-[var(--surface-subtle)] px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--ink-muted)]">
                            {formatTypeLabel(r.typology)}
                          </span>
                          {r.has_pdf && (
                            <span className="shrink-0 rounded-[var(--r-input)] bg-[var(--info-tint-10)] px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-[var(--info-text)]">
                              PDF
                            </span>
                          )}
                          {r.has_complaint && (
                            <span className="shrink-0 rounded-[var(--r-input)] bg-[var(--info-tint-10)] px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-[var(--info-text)]">
                              FIR
                            </span>
                          )}
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.stopPropagation();
                            }
                          }}
                        >
                          <span
                            title={dateMeta.fullIst}
                            className="font-sans text-[11px] tabular-nums text-[var(--ink-muted)]"
                          >
                            {dateMeta.dateOnly}
                          </span>
                          <button
                            type="button"
                            aria-label={`Actions for ${r.title}`}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            data-testid={`row-menu-${r.preset_id}`}
                            onClick={(e) => handleOpenRowMenu(e, r)}
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${menuOpen
                              ? "bg-[var(--surface-subtle)] text-[var(--ink)]"
                              : ""
                              }`}
                          >
                            {downloadingId === r.preset_id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <MoreHorizontal className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Case title & 1-line forensic summary */}
                      <div className="space-y-1">
                        <h3 className="truncate font-sans text-[14px] font-semibold text-[var(--ink)] transition-colors group-hover/row:text-[var(--violet)]">
                          {r.title}
                        </h3>
                        <p className="line-clamp-2 min-h-[32px] font-sans text-[12px] leading-4 text-[var(--ink-muted)]">
                          {r.description ||
                            "Offline synthetic financial trail ready for forensic tracing."}
                        </p>
                      </div>

                      {/* Recoverable figure + mini Golden-Hour proportion track */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-sans text-[11px] text-[var(--ink-muted)]">
                            Recoverable in banks
                          </span>
                          <Money
                            amount={r.recoverable_amount}
                            className={`text-[15px] font-semibold ${isHighValue
                              ? "text-[var(--violet)]"
                              : "text-[var(--ink)]"
                              }`}
                          />
                        </div>
                        <div
                          aria-hidden="true"
                          className="flex h-1 w-full overflow-hidden rounded-[2px] bg-[var(--surface-subtle)]"
                        >
                          <div
                            style={{ width: `${barPct}%` }}
                            className={`h-full shrink-0 ${isHighValue
                              ? "bg-[var(--violet)]"
                              : "bg-[var(--hairline-strong)]"
                              }`}
                          />
                          <div
                            style={{
                              width: `${Math.max(0, 100 - barPct)}%`,
                              backgroundImage:
                                "repeating-linear-gradient(-45deg, var(--hatch-grey, var(--hairline)) 0px, var(--hatch-grey, var(--hairline)) 1.5px, transparent 1.5px, transparent 5px)",
                            }}
                            className="h-full shrink-0"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Box footer: collector chip + accounts/txns + Open cue */}
                    <div className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] px-4 py-2.5 text-[12px]">
                      <div className="min-w-0 truncate">
                        {r.top_collector ? (
                          <AccountChip accountId={r.top_collector} role={role} />
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                        <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                          <span className="font-medium text-[var(--ink)]">
                            {r.num_accounts}
                          </span>{" "}
                          accts · {r.num_transactions} txns
                        </span>
                        <ArrowRight
                          className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-[var(--violet)]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <ForensicTable
            columns={columns}
            rows={tableRows}
            getRowId={(r) => r.preset_id}
            getRowTestId={(r) => `preset-card-${r.preset_id}`}
            onActivateRow={(r) => void onLoadPreset(r.preset_id)}
            loading={presetsLoading}
            skeletonCount={10}
            density={density}
            ariaLabel="Investigation cases"
            emptyMessage={
              presets.length === 0
                ? "No investigation ledgers available. Use Add case to import statements or generate a scenario."
                : "No cases match the active filter."
            }
            emptyAction={
              presets.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setTypeFilter("");
                    setSourceFilter("");
                  }}
                  className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                >
                  Clear filters
                </button>
              ) : undefined
            }
          />
        )}
      </div>

      {/* Portal-rendered Row Action Menu (never clipped, auto-flips upward near viewport bottom) */}
      {rowMenuState &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={rowMenuPortalRef}
            role="menu"
            aria-label={`${rowMenuState.preset.title} actions`}
            style={{
              top: rowMenuState.top,
              bottom: rowMenuState.bottom,
              right: rowMenuState.right,
            }}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="k-float-glass fixed z-[60] min-w-[144px] p-1 text-left"
          >
            <button
              type="button"
              role="menuitem"
              data-testid={`open-preset-${rowMenuState.preset.preset_id}`}
              onClick={() => {
                const id = rowMenuState.preset.preset_id;
                setRowMenuState(null);
                void onLoadPreset(id);
              }}
              className="flex h-8 w-full items-center gap-2 rounded-[var(--r-input)] px-2.5 font-sans text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] focus:outline-none focus-visible:bg-[var(--violet-tint)]"
            >
              <FolderOpen
                className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <span>Open</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`download-preset-${rowMenuState.preset.preset_id}`}
              onClick={() => {
                const id = rowMenuState.preset.preset_id;
                setRowMenuState(null);
                void handleExportPreset(id);
              }}
              className="flex h-8 w-full items-center gap-2 rounded-[var(--r-input)] px-2.5 font-sans text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] focus:outline-none focus-visible:bg-[var(--violet-tint)]"
            >
              <Download
                className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <span>Export</span>
            </button>
          </div>,
          document.body
        )}

      {/* Bundle Export Modal (Solid 10px surface, tabbed preview, sticky footer) */}
      {inspectedBundle &&
        (typeof document !== "undefined"
          ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Export files: ${inspectedBundle.title}`}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] backdrop-blur-[6px] p-4"
              onClick={() => setInspectedBundle(null)}
            >
              <div
                ref={dialogRef}
                tabIndex={-1}
                className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--r-modal,10px)] border border-[var(--hairline)] bg-[var(--surface)] shadow-xl focus:outline-none"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
                  <div className="min-w-0">
                    <h2 className="truncate font-sans text-[15px] font-semibold text-[var(--ink)]">
                      Case files: {inspectedBundle.title}
                    </h2>
                    <p className="font-sans text-[12px] text-[var(--ink-muted)]">
                      Inspect or download the raw offline ledger artifacts for
                      this case.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close export modal"
                    onClick={() => setInspectedBundle(null)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* File Tabs + Copy */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--paper)] px-5 py-2">
                  <div
                    role="tablist"
                    aria-label="Case file tabs"
                    className="inline-flex items-center gap-1"
                  >
                    {inspectedBundle.transactions_csv && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bundleTab === "transactions"}
                        onClick={() => {
                          setBundleTab("transactions");
                          setCopiedBundle(false);
                        }}
                        className={`inline-flex h-7 items-center gap-1.5 rounded-[var(--r-input)] px-2.5 font-mono text-[12px] transition-colors ${bundleTab === "transactions"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>transactions.csv</span>
                      </button>
                    )}
                    {inspectedBundle.accounts_csv && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bundleTab === "accounts"}
                        onClick={() => {
                          setBundleTab("accounts");
                          setCopiedBundle(false);
                        }}
                        className={`inline-flex h-7 items-center gap-1.5 rounded-[var(--r-input)] px-2.5 font-mono text-[12px] transition-colors ${bundleTab === "accounts"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>accounts.csv</span>
                      </button>
                    )}
                    {inspectedBundle.complaint_text && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bundleTab === "complaint"}
                        onClick={() => {
                          setBundleTab("complaint");
                          setCopiedBundle(false);
                        }}
                        className={`inline-flex h-7 items-center gap-1.5 rounded-[var(--r-input)] px-2.5 font-mono text-[12px] transition-colors ${bundleTab === "complaint"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>complaint.txt</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(activeBundleContent)
                        .catch(() => { });
                      setCopiedBundle(true);
                      window.setTimeout(() => setCopiedBundle(false), 1500);
                    }}
                    className="inline-flex h-7 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 font-sans text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    {copiedBundle ? (
                      <Check className="h-3.5 w-3.5 text-[var(--verified-text)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedBundle ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                {/* Scrollable Preview Body */}
                <div className="flex-1 overflow-y-auto p-5">
                  <pre className="max-h-96 overflow-auto rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3.5 font-mono text-[12px] leading-relaxed text-[var(--ink)]">
                    {activeBundleContent}
                  </pre>
                </div>

                {/* Sticky Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface)] px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${inspectedBundle.preset_id}_accounts.csv`,
                          inspectedBundle.accounts_csv
                        )
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      <span>Download accounts.csv</span>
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
                        className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                      >
                        <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        <span>Download transactions.csv</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setInspectedBundle(null)}
                    className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 font-sans text-[13px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
          : null)}

      {/* Unified "Add case" Modal (Solid 10px surface, sticky footer, zero transform animation) */}
      {addModalMode &&
        (typeof document !== "undefined"
          ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Add case"
              data-testid={
                addModalMode === "import"
                  ? "import-case-modal"
                  : "demo-tools-modal"
              }
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] backdrop-blur-[6px] p-4"
              onClick={() => setAddModalMode(null)}
            >
              <div
                ref={dialogRef}
                tabIndex={-1}
                className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[var(--r-modal,10px)] border border-[var(--hairline)] bg-[var(--surface)] shadow-xl focus:outline-none"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Sticky Modal Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-sans text-[15px] font-semibold text-[var(--ink)]">
                      Add case
                    </h2>
                    <div className="inline-flex rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setAddModalMode("import")}
                        className={`h-7 rounded-[var(--r-input)] px-2.5 font-sans text-[12px] font-medium transition-colors ${addModalMode === "import"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        Import statements &amp; FIR
                      </button>
                      <button
                        type="button"
                        data-testid="menu-item-demo-tools"
                        onClick={() => setAddModalMode("generate")}
                        className={`h-7 rounded-[var(--r-input)] px-2.5 font-sans text-[12px] font-medium transition-colors ${addModalMode === "generate"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        Generate synthetic scenario
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Close add case modal"
                    onClick={() => setAddModalMode(null)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {addModalMode === "import" ? (
                  <form
                    onSubmit={handleUploadSubmit}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    {/* Scrollable Form Body */}
                    <div className="flex-1 space-y-4 overflow-y-auto p-5">
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="min-w-[240px] flex-1 space-y-1">
                          <label
                            htmlFor="upload-case-name"
                            className="block font-sans text-[12px] font-medium text-[var(--ink)]"
                          >
                            Case title
                          </label>
                          <input
                            id="upload-case-name"
                            type="text"
                            value={caseName}
                            onChange={(e) => setCaseName(e.target.value)}
                            placeholder="Enter case title"
                            className="h-8 w-full px-2.5 font-sans text-[13px]"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setUploadFormatError(null);
                            setCaseName("Sample Shell Syndicate (COL_APEX)");
                            setTxnsCsv(SAMPLE_CUSTOM_TXNS);
                          }}
                          className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                        >
                          Fill Sample CSV Ledger
                        </button>
                      </div>

                      {uploadFormatError && (
                        <div
                          role="alert"
                          data-testid="upload-format-error"
                          className="flex items-center gap-2 rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-3 py-2 font-sans text-[12px] text-[var(--critical-text)]"
                        >
                          <XCircle className="h-4 w-4 shrink-0" />
                          <span>{uploadFormatError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-medium text-[var(--ink)]">
                              Transactions ledger (.csv)
                            </span>
                            <label className="inline-flex h-7 cursor-pointer items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--violet)]">
                              Browse CSV
                              <input
                                type="file"
                                accept=".csv,text/csv"
                                className="sr-only"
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
                            rows={5}
                            value={txnsCsv}
                            onChange={(e) => setTxnsCsv(e.target.value)}
                            placeholder="txn_id,from_account,to_account,amount,timestamp,channel"
                            className="w-full p-2.5 font-mono text-[12px]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-medium text-[var(--ink)]">
                              Account registry (.csv, optional)
                            </span>
                            <label className="inline-flex h-7 cursor-pointer items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--violet)]">
                              Browse CSV
                              <input
                                type="file"
                                accept=".csv,text/csv"
                                className="sr-only"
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
                            rows={5}
                            value={accountsCsv}
                            onChange={(e) => setAccountsCsv(e.target.value)}
                            placeholder="account_id,account_type (inferred automatically when omitted)"
                            className="w-full p-2.5 font-mono text-[12px]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-medium text-[var(--ink)]">
                              Bank statement (.pdf)
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 font-sans text-[12px] text-[var(--ink-muted)]">
                              <input
                                type="checkbox"
                                checked={useOcr}
                                onChange={(e) => setUseOcr(e.target.checked)}
                              />
                              <span>OCR fallback</span>
                            </label>
                          </div>
                          <label className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--r-panel)] border border-dashed border-[var(--hairline-strong)] bg-[var(--surface-subtle)] px-3 text-center transition-colors hover:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--violet)]">
                            <FileText
                              className="h-4 w-4 text-[var(--ink-muted)]"
                              aria-hidden="true"
                            />
                            <span className="font-sans text-[12px] font-medium text-[var(--ink)]">
                              {pdfFileName
                                ? `Selected: ${pdfFileName}`
                                : "Choose bank statement PDF"}
                            </span>
                            <span className="font-sans text-[11px] text-[var(--ink-muted)]">
                              Parsed offline via pdfplumber
                            </span>
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              className="sr-only"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const dataUrl = await readFileAsBase64(file);
                                if (!isSupportedPdfFile(file, dataUrl)) {
                                  setUploadFormatError(
                                    `Unsupported or corrupt PDF '${file.name}'. Upload a valid .pdf document.`
                                  );
                                  e.target.value = "";
                                  return;
                                }
                                setUploadFormatError(null);
                                setPdfFileName(file.name);
                                const b64 = dataUrl.includes(",")
                                  ? dataUrl.split(",")[1] ?? ""
                                  : dataUrl;
                                setPdfBase64(b64);
                              }}
                            />
                          </label>
                        </div>

                        <div className="space-y-1.5">
                          <span className="block font-sans text-[12px] font-medium text-[var(--ink)]">
                            FIR or complaint narrative (English / Hindi /
                            Telugu)
                          </span>
                          <textarea
                            aria-label="FIR complaint text"
                            rows={4}
                            value={complaintText}
                            onChange={(e) => setComplaintText(e.target.value)}
                            placeholder="Paste victim complaint text containing account numbers, UPI IDs, timestamps, and amounts..."
                            className="w-full p-2.5 font-sans text-[12px]"
                          />
                        </div>
                      </div>

                      {preFlight.hasContent && (
                        <div
                          data-testid="preflight-quality-panel"
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5 font-sans text-[12px]"
                        >
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                            {preFlight.missingHeaderCols.length === 0 &&
                              preFlight.missingTimestamps === 0 &&
                              preFlight.invalidAmounts === 0 &&
                              preFlight.duplicateTxnIds.length === 0 &&
                              preFlight.unrecognizedAccounts.length === 0 ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--verified-text)]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>
                                  Ready to analyze ({preFlight.totalRows}{" "}
                                  rows)
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--high-text)]">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>Pre-flight issues detected</span>
                              </span>
                            )}
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              Missing timestamps:{" "}
                              {preFlight.missingTimestamps}
                            </span>
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              Duplicate txn IDs:{" "}
                              {preFlight.duplicateTxnIds.length}
                            </span>
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              Invalid amounts: {preFlight.invalidAmounts}
                            </span>
                            {preFlight.unrecognizedAccounts.length > 0 && (
                              <span className="text-[11px] text-[var(--ink-muted)]">
                                Accounts not in registry:{" "}
                                {preFlight.unrecognizedAccounts.length}
                              </span>
                            )}
                            {preFlight.missingHeaderCols.length > 0 && (
                              <span className="text-[11px] text-[var(--ink-muted)]">
                                Missing columns:{" "}
                                {preFlight.missingHeaderCols.join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Sticky Form Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--surface)] px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 font-sans text-[12px] text-[var(--ink-muted)]">
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-[var(--verified-text)]"
                          aria-hidden="true"
                        />
                        <span>
                          Processed offline. Amounts are parsed strictly as
                          integer rupees.
                        </span>
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAddModalMode(null)}
                          className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[13px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={loading || !hasUploadInput}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-4 font-sans text-[13px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                        >
                          {loading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          <span>Analyze &amp; Launch Case</span>
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <div className="flex-1 space-y-4 overflow-y-auto p-5">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="gen-typology"
                            className="block font-sans text-[12px] font-medium text-[var(--ink)]"
                          >
                            Fraud typology
                          </label>
                          <select
                            id="gen-typology"
                            value={genTypology}
                            onChange={(e) => setGenTypology(e.target.value)}
                            className="h-8 w-full pl-2.5 pr-7 font-sans text-[13px]"
                          >
                            {TYPOLOGY_OPTIONS.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="gen-seed"
                            className="block font-sans text-[12px] font-medium text-[var(--ink)]"
                          >
                            Deterministic seed
                          </label>
                          <input
                            id="gen-seed"
                            type="number"
                            value={genSeed}
                            onChange={(e) =>
                              setGenSeed(Number(e.target.value) || 1)
                            }
                            className="h-8 w-full px-2.5 font-sans text-[13px] tabular-nums"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="gen-noise"
                            className="block font-sans text-[12px] font-medium text-[var(--ink)]"
                          >
                            Retention profile
                          </label>
                          <select
                            id="gen-noise"
                            value={genNoise}
                            onChange={(e) => setGenNoise(e.target.value)}
                            className="h-8 w-full pl-2.5 pr-7 font-sans text-[13px]"
                          >
                            <option value="easy">Rapid forward</option>
                            <option value="medium">Partial hold</option>
                            <option value="hard">Delayed dwell</option>
                          </select>
                        </div>
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 font-sans text-[12px] text-[var(--ink)]">
                        <input
                          type="checkbox"
                          checked={genIncludeComplaint}
                          onChange={(e) =>
                            setGenIncludeComplaint(e.target.checked)
                          }
                        />
                        <span>Attach synthetic FIR complaint text</span>
                      </label>

                      {generatedBundle && (
                        <div className="space-y-2 border-t border-[var(--hairline)] pt-3">
                          <div className="flex items-center justify-between font-sans text-[12px]">
                            <span className="font-semibold text-[var(--ink)]">
                              {generatedBundle.title}
                            </span>
                            <div className="flex gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  downloadTextFile(
                                    `${generatedBundle.preset_id}_accounts.csv`,
                                    generatedBundle.accounts_csv
                                  )
                                }
                                className="font-medium text-[var(--violet)] hover:underline underline-offset-2"
                              >
                                accounts.csv
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadTextFile(
                                    `${generatedBundle.preset_id}_transactions.csv`,
                                    generatedBundle.transactions_csv
                                  )
                                }
                                className="font-medium text-[var(--violet)] hover:underline underline-offset-2"
                              >
                                transactions.csv
                              </button>
                            </div>
                          </div>
                          <pre className="max-h-40 overflow-auto rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)]">
                            {generatedBundle.transactions_csv}
                          </pre>
                        </div>
                      )}
                    </div>

                    {/* Sticky Generator Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--surface)] px-5 py-3">
                      <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                        Deterministic offline synthesis—reproducible by seed.
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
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
                          className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
                        >
                          Generate files only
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
                            setAddModalMode(null);
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-4 font-sans text-[13px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                        >
                          {generating && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>Synthesize &amp; Open Case</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>,
            document.body
          )
          : null)}
    </div>
  );
};