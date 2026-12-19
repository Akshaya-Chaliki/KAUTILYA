import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Columns2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  FolderOpen,
  GitBranch,
  Layers,
  List,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  CasePresetSummary,
  CustomUploadRequest,
  CustomUploadResponse,
  GenerateCaseRequest,
  PresetFilesResponse,
  Role,
  SupervisorStatsResponse,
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
import { SupervisorOverviewBar } from "../layout/SupervisorOverviewBar";

interface IngestionStudioProps {
  role: Role;
  presets: CasePresetSummary[];
  presetsLoading: boolean;
  loading: boolean;
  generating: boolean;
  ingestionReport: CustomUploadResponse | null;
  generatedBundle: PresetFilesResponse | null;
  supervisorStats?: SupervisorStatsResponse | null;
  onRefreshSupervisorStats?: () => void;
  onOpenFreezeQueue?: (caseId?: string) => void;
  hasCaseLoaded?: boolean;
  onContinueCase?: () => void;
  onLoadPreset: (presetId: string) => Promise<void>;
  onUploadCustom: (payload: CustomUploadRequest) => Promise<void>;
  onGenerateSynthetic: (payload: GenerateCaseRequest) => Promise<void>;
  onFetchPresetFiles: (presetId: string) => Promise<PresetFilesResponse | null>;
  onGoToGraph: () => void;
}

type SortKey = "featured" | "recoverable_desc" | "txns_desc" | "title_asc";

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

const QUICK_FILTER_CHIPS: {
  id: string;
  label: string;
  typeValue: string;
  sourceValue: string;
}[] = [
    { id: "all", label: "All cases", typeValue: "", sourceValue: "" },
    { id: "upi", label: "UPI scams", typeValue: "upi", sourceValue: "" },
    { id: "layering", label: "Layering", typeValue: "layering", sourceValue: "" },
    { id: "circular", label: "Circular", typeValue: "circular", sourceValue: "" },
    { id: "structuring", label: "Structuring", typeValue: "structuring", sourceValue: "" },
    { id: "dormant", label: "Dormant", typeValue: "dormant", sourceValue: "" },
    { id: "pdf", label: "PDF", typeValue: "", sourceValue: "pdf" },
    { id: "fir", label: "FIR", typeValue: "", sourceValue: "fir" },
  ];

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

interface TypologyVisual {
  icon: LucideIcon;
  badgeClass: string;
  iconBgClass: string;
  hopLabel: string;
}

function getTypologyVisual(typology: string): TypologyVisual {
  const norm = typology.toLowerCase();
  if (norm.includes("upi")) {
    return {
      icon: Smartphone,
      badgeClass:
        "border-[var(--info-rule)] bg-[var(--info-tint)] text-[var(--info-text)]",
      iconBgClass: "bg-[var(--info-tint)] text-[var(--info-text)]",
      hopLabel: "VPA Churn & Split",
    };
  }
  if (norm.includes("circular")) {
    return {
      icon: RefreshCw,
      badgeClass:
        "border-[var(--high-rule)] bg-[var(--high-tint)] text-[var(--high-text)]",
      iconBgClass: "bg-[var(--high-tint)] text-[var(--high-text)]",
      hopLabel: "Round-Trip Wash Ring",
    };
  }
  if (norm.includes("structur")) {
    return {
      icon: ShieldAlert,
      badgeClass:
        "border-[var(--critical-rule)] bg-[var(--critical-tint)] text-[var(--critical-text)]",
      iconBgClass: "bg-[var(--critical-tint)] text-[var(--critical-text)]",
      hopLabel: "Sub-Threshold Smurfing",
    };
  }
  if (norm.includes("dormant")) {
    return {
      icon: Zap,
      badgeClass:
        "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]",
      iconBgClass: "bg-[var(--verified-tint)] text-[var(--verified-text)]",
      hopLabel: "Dormant Spike Relay",
    };
  }
  if (norm.includes("fan")) {
    return {
      icon: GitBranch,
      badgeClass:
        "border-[var(--gate-rule)] bg-[var(--gate-tint)] text-[var(--gate-text)]",
      iconBgClass: "bg-[var(--gate-tint)] text-[var(--gate-text)]",
      hopLabel: "Multi-Source Fan-In",
    };
  }
  if (norm.includes("pdf")) {
    return {
      icon: FileText,
      badgeClass:
        "border-[var(--info-rule)] bg-[var(--info-tint)] text-[var(--info-text)]",
      iconBgClass: "bg-[var(--info-tint)] text-[var(--info-text)]",
      hopLabel: "Extracted Statement Trail",
    };
  }
  return {
    icon: Layers,
    badgeClass:
      "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)]",
    iconBgClass: "bg-[var(--violet-tint)] text-[var(--violet)]",
    hopLabel: "Multi-Hop Shell Layering",
  };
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
    "channel",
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
    // Quoted amounts such as "125,000.00" occupy one column.
    const cols = lines[i].split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
      .map(c => c.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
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
      const amt = Number(amtStr.replace(/,/g, ""));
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
  supervisorStats = null,
  onRefreshSupervisorStats,
  onOpenFreezeQueue,
  hasCaseLoaded = false,
  onContinueCase,
  onLoadPreset,
  onUploadCustom,
  onGenerateSynthetic,
  onFetchPresetFiles,
  onGoToGraph,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [sourceFilter, setSourceFilter] = useState<string>("");
  const [sortBy, setSortBy] = useState<SortKey>("featured");
  const [viewMode, setViewMode] = useState<"stage" | "table">("stage");
  const [density, setDensity] = useState<TableDensity>("compact");
  const [selectedPreviewId, setSelectedPreviewId] = useState<string>("demo_case");

  const [addDropdownOpen, setAddDropdownOpen] = useState(false);
  const addDropdownRef = useRef<HTMLDivElement | null>(null);
  const [addModalMode, setAddModalMode] = useState<
    "import" | "generate" | null
  >(null);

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
  const [dragTarget, setDragTarget] = useState<
    "txns" | "accounts" | "pdf" | null
  >(null);

  const preFlight = useMemo(
    () => analyzeCsvPreFlight(txnsCsv, accountsCsv),
    [txnsCsv, accountsCsv]
  );

  // Synthetic Generator State
  const [genTypology, setGenTypology] = useState("layering");
  const [genSeed, setGenSeed] = useState(2026);
  const [genNoise, setGenNoise] = useState("medium");
  const [genIncludeComplaint, setGenIncludeComplaint] = useState(true);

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

  const vaultMetrics = useMemo(() => {
    const totalCases = presets.length;
    const totalRecoverable = presets.reduce(
      (sum, p) => sum + (p.recoverable_amount || 0),
      0
    );
    const multiModalCount = presets.filter(
      (p) => p.has_pdf || p.has_complaint
    ).length;
    return { totalCases, totalRecoverable, multiModalCount };
  }, [presets]);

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

  // Unified filtered & sorted list for Split-Stage Navigator
  const filteredCases = useMemo(() => {
    const filtered = presets.filter(matchesActiveFilters);
    return [...filtered].sort((a, b) => {
      if (sortBy === "featured") {
        if (a.preset_id === "demo_case") return -1;
        if (b.preset_id === "demo_case") return 1;
        return b.recoverable_amount - a.recoverable_amount;
      }
      if (sortBy === "txns_desc") {
        return b.num_transactions - a.num_transactions;
      }
      if (sortBy === "title_asc") {
        return a.title.localeCompare(b.title);
      }
      return b.recoverable_amount - a.recoverable_amount;
    });
  }, [presets, matchesActiveFilters, sortBy]);

  // Rows for dense Table view (excluding demo_case if pinned, or all filtered)
  const tableRows = useMemo(
    () => filteredCases.filter((p) => p.preset_id !== "demo_case"),
    [filteredCases]
  );

  // Active case displayed in the Right Briefing Stage
  const activeBriefingCase = useMemo(() => {
    if (filteredCases.length === 0) return null;
    return (
      filteredCases.find((p) => p.preset_id === selectedPreviewId) ??
      filteredCases[0]
    );
  }, [filteredCases, selectedPreviewId]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || typeFilter || sourceFilter
  );

  const maxRecoverable = useMemo(
    () => Math.max(1, ...presets.map((r) => r.recoverable_amount)),
    [presets]
  );

  const chipCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const chip of QUICK_FILTER_CHIPS) {
      map[chip.id] = presets.filter((p) => {
        if (chip.sourceValue === "pdf" && !p.has_pdf) return false;
        if (chip.sourceValue === "fir" && !p.has_complaint) return false;
        if (chip.typeValue) {
          const norm = p.typology.toLowerCase();
          if (!norm.includes(chip.typeValue)) return false;
        }
        return true;
      }).length;
    }
    return map;
  }, [presets]);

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
      const estHeight = 84;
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

  const processCsvFile = useCallback(
    async (file: File, target: "txns" | "accounts") => {
      if (!isSupportedCsvFile(file)) {
        setUploadFormatError(
          `Unsupported file format '${file.name}'. ${target === "txns" ? "Transactions" : "Accounts registry"
          } upload requires a UTF-8 .csv file.`
        );
        return;
      }
      setUploadFormatError(null);
      const text = await readFileAsText(file);
      if (target === "txns") setTxnsCsv(text);
      else setAccountsCsv(text);
    },
    []
  );

  const processPdfFile = useCallback(async (file: File) => {
    const dataUrl = await readFileAsBase64(file);
    if (!isSupportedPdfFile(file, dataUrl)) {
      setUploadFormatError(
        `Unsupported or corrupt PDF '${file.name}'. Upload a valid .pdf document.`
      );
      return;
    }
    setUploadFormatError(null);
    setPdfFileName(file.name);
    const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] ?? "" : dataUrl;
    setPdfBase64(b64);
  }, []);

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

  const activeBundleLineCount = useMemo(
    () => (activeBundleContent ? activeBundleContent.split(/\r?\n/).length : 0),
    [activeBundleContent]
  );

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
              <span className="shrink-0 rounded-[4px] border border-[var(--info-rule)] bg-[var(--info-tint)] px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-[var(--info-text)]">
                PDF
              </span>
            )}
            {r.has_complaint && (
              <span className="shrink-0 rounded-[4px] border border-[var(--gate-rule)] bg-[var(--gate-tint)] px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-[var(--gate-text)]">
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
        render: (r) => {
          const vis = getTypologyVisual(r.typology);
          return (
            <span
              className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-sans text-[11px] font-medium whitespace-nowrap ${vis.badgeClass}`}
            >
              {formatTypeLabel(r.typology)}
            </span>
          );
        },
      },
      {
        key: "topology",
        header: "Accounts / txns",
        align: "right",
        colStyle: { width: "13%" },
        sortValue: (r) => r.num_transactions,
        render: (r) => (
          <span className="font-sans text-[13px] tabular-nums text-[var(--ink-muted)]">
            <span className="font-medium text-[var(--ink)]">
              {r.num_accounts}
            </span>{" "}
            / {r.num_transactions}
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
            Math.round((r.recoverable_amount / maxRecoverable) * 100)
          );
          const isHighValue = r.recoverable_amount >= 500_000;
          return (
            <div className="inline-flex items-center justify-end gap-2">
              <span
                aria-hidden="true"
                className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-[var(--surface-subtle)] xl:inline-flex"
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
                  ? "font-semibold text-[var(--ink)]"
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
    [role, rowMenuState, downloadingId, maxRecoverable, handleOpenRowMenu]
  );

  const complaintReview = ingestionReport
    ? (
      ingestionReport as CustomUploadResponse & {
        extracted_complaint?: {
          flagged_for_human?: boolean;
          ambiguity_reasons?: string[];
        } | null;
      }
    ).extracted_complaint
    : null;

  return (
    <div data-testid="ingestion-studio" className="w-full space-y-4">
      {role === "supervisor" && (
        <SupervisorOverviewBar
          stats={supervisorStats}
          onRefresh={() => onRefreshSupervisorStats?.()}
          onOpenPendingQueue={(cid) => onOpenFreezeQueue?.(cid)}
        />
      )}

      {/* Compact Command Header + Inline Vault Metrics */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--hairline)] pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {role === "supervisor" ? (
              <h2 className="font-sans text-[20px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
                Cases &amp; intake
              </h2>
            ) : (
              <h1 className="font-sans text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
                Cases &amp; intake
              </h1>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--verified-text)]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Offline Vault</span>
            </span>
          </div>
          <p className="font-sans text-[13px] text-[var(--ink-muted)]">
            {presetsLoading ? (
              "Loading prepared investigation ledgers…"
            ) : (
              <>
                <span className="font-medium text-[var(--ink)]">
                  {vaultMetrics.totalCases} prepared scenarios
                </span>{" "}
                ·{" "}
                <span className="font-mono font-semibold text-[var(--violet)]">
                  {formatINR(vaultMetrics.totalRecoverable)}
                </span>{" "}
                total traceable pool · {vaultMetrics.multiModalCount} multi-modal
                PDF/FIR bundles
              </>
            )}
          </p>
        </div>

        {/* Action Cluster */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasCaseLoaded && onContinueCase && (
            <button
              type="button"
              onClick={onContinueCase}
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-3 font-sans text-[13px] font-medium text-[var(--verified-text)] transition-colors hover:border-[var(--verified-text)]"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume active case</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAddModalMode("generate")}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)] hover:text-[var(--violet)]"
          >
            <FlaskConical
              className="h-3.5 w-3.5 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <span>Synthesize</span>
          </button>

          {/* Split "Add case ▾" control (preserves import-case-tile testid) */}
          <div ref={addDropdownRef} className="relative inline-flex shrink-0">
            <button
              type="button"
              data-testid="import-case-tile"
              onClick={() => {
                setAddDropdownOpen(false);
                setAddModalMode("import");
              }}
              className="btn-glass-primary inline-flex h-9 items-center gap-1.5 !rounded-r-none pl-3.5 pr-3 font-sans text-[13px] font-semibold focus:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add case</span>
            </button>
            <button
              type="button"
              aria-label="More add case options"
              aria-haspopup="menu"
              aria-expanded={addDropdownOpen}
              onClick={() => setAddDropdownOpen((prev) => !prev)}
              className="btn-glass-primary inline-flex h-9 w-8 items-center justify-center !rounded-l-none border-l border-white/20 focus:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {addDropdownOpen && (
              <div
                role="menu"
                aria-label="Add case options"
                className="k-float-glass absolute right-0 top-10 z-40 w-68 p-1.5 text-left"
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
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--violet)]"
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
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]"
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
        </div>
      </header>

      {/* Structured Ingestion Diagnostics & Review Banner */}
      {ingestionReport &&
        (() => {
          const errCount = ingestionReport.parse_errors.length;
          const firstErr = ingestionReport.parse_errors[0]?.reason;
          const dupCount = ingestionReport.duplicates_removed ?? 0;
          const dupIds = ingestionReport.duplicate_txn_ids ?? [];
          const unrec = ingestionReport.unrecognized_accounts ?? [];
          const conservation = ingestionReport.conservation_check;
          const needsComplaintReview = Boolean(
            complaintReview?.flagged_for_human
          );

          const isClean =
            errCount === 0 &&
            dupCount === 0 &&
            !needsComplaintReview &&
            (!conservation || conservation.conserved);

          const errPart =
            errCount === 0
              ? "0 errors"
              : `${errCount} flagged${firstErr ? ` (${firstErr})` : ""}`;
          const dupPart =
            dupCount === 0
              ? "0 duplicates"
              : `${dupCount} removed${dupIds.length > 0 ? ` (${dupIds[0]})` : ""}`;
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
            <section
              aria-label="Latest case ingestion status"
              className={`rounded-[var(--r-panel)] border px-4 py-3 space-y-2 shadow-[var(--card-shadow)] ${isClean
                ? "border-[var(--verified-rule)] bg-[var(--verified-tint)]/55"
                : "border-[var(--high-rule)] bg-[var(--high-tint)]/55"
                }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isClean ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[var(--verified-text)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-[var(--high-text)]"
                      aria-hidden="true"
                    />
                  )}
                  <div
                    data-testid="ingestion-report-banner"
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 font-sans text-[13px] text-[var(--ink)]"
                  >
                    <span>
                      Loaded{" "}
                      <span className="font-semibold">
                        {ingestionReport.case_name}
                      </span>{" "}
                      <span className="font-mono text-[12px] text-[var(--ink-muted)]">
                        ({formatINR(ingestionReport.recoverable_amount)}{" "}
                        recoverable)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onGoToGraph}
                      className="inline-flex items-center gap-1 rounded-[var(--r-input)] bg-[var(--surface)] border border-[var(--violet-border-30)] px-2.5 py-1 text-[12px] font-semibold text-[var(--violet)] hover:border-[var(--violet)] transition-colors"
                    >
                      <span>Open Money-Flow Graph</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div
                  data-testid="data-quality-report"
                  className="flex flex-wrap items-center gap-1.5 font-sans text-[11px] text-[var(--ink-muted)]"
                >
                  <span className="sr-only">
                    Data-Quality Validation Report:{" "}
                  </span>
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--ink)]">
                    {errPart}
                  </span>
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5">
                    {dupPart}
                  </span>
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5">
                    {consPart}
                  </span>
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5">
                    {regPart}
                  </span>
                </div>
              </div>

              {needsComplaintReview && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--high-rule)]/60 pt-2 text-[12px] text-[var(--high-text)]">
                  <span className="rounded-[4px] border border-[var(--high-rule)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    Review required
                  </span>
                  <span>
                    Incomplete complaint fields were kept unverified rather than
                    guessed:{" "}
                    {(complaintReview?.ambiguity_reasons ?? []).join(" · ") ||
                      "verify extracted dates and channels."}
                  </span>
                </div>
              )}
            </section>
          );
        })()}

      {/* Filter & Search Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Quick Typology Pills */}
          <div
            role="group"
            aria-label="Quick scenario filters"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {QUICK_FILTER_CHIPS.map((chip) => {
              const isSelected =
                typeFilter === chip.typeValue &&
                sourceFilter === chip.sourceValue;
              const count = chipCounts[chip.id] ?? 0;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setTypeFilter(chip.typeValue);
                    setSourceFilter(chip.sourceValue);
                  }}
                  className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-sans text-[12px] font-medium transition-all ${isSelected
                    ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)]"
                    : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--hairline-strong)] hover:text-[var(--ink)]"
                    }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums px-1.5 py-0.2 rounded-full ${isSelected
                      ? "bg-[var(--violet)] text-[var(--on-violet)]"
                      : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                      }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search, Sort & Layout Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-8 w-56 items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 focus-within:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--focus-ring-soft,var(--violet-tint))]">
              <Search
                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search test cases"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter cases…"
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
              className="sr-only"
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
              className="sr-only"
            >
              <option value="">Source</option>
              <option value="prepared">Prepared</option>
              <option value="pdf">PDF</option>
              <option value="fir">FIR</option>
            </select>

            <div className="inline-flex items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2 h-8">
              <ArrowUpDown
                className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0"
                aria-hidden="true"
              />
              <select
                aria-label="Sort cases"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="!border-0 !bg-transparent !p-0 pr-1 font-sans text-[12px] text-[var(--ink)] focus:!outline-none"
              >
                <option value="featured">Featured first</option>
                <option value="recoverable_desc">Highest recoverable</option>
                <option value="txns_desc">Most transactions</option>
                <option value="title_asc">Title A–Z</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setTypeFilter("");
                  setSourceFilter("");
                }}
                className="inline-flex h-8 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--violet)] hover:border-[var(--violet)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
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

            {/* Split Stage / Dense Table View Switcher */}
            <div
              role="group"
              aria-label="Case layout view"
              className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === "stage"}
                onClick={() => setViewMode("stage")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2.5 font-sans text-[12px] font-medium transition-colors ${viewMode === "stage"
                  ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stage</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => setViewMode("table")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2.5 font-sans text-[12px] font-medium transition-colors ${viewMode === "table"
                  ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* OPTION A: Interactive Split-Stage Dossier (Default) OR Dense Table */}
        {viewMode === "stage" ? (
          presetsLoading ? (
            <div
              aria-busy="true"
              aria-label="Loading investigation cases"
              className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-4"
            >
              <div className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] p-3 space-y-2 animate-pulse">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={`nav-skel-${idx}`}
                    className="h-14 rounded-[var(--r-input)] bg-[var(--surface-subtle)]"
                  />
                ))}
              </div>
              <div className="h-[440px] rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] p-6 space-y-4 animate-pulse">
                <div className="h-5 w-40 rounded bg-[var(--surface-subtle)]" />
                <div className="h-7 w-2/3 rounded bg-[var(--surface-subtle)]" />
                <div className="h-24 w-full rounded bg-[var(--surface-subtle)]" />
              </div>
            </div>
          ) : filteredCases.length === 0 || !activeBriefingCase ? (
            <div className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] px-4 py-14 text-center font-sans text-[13px] text-[var(--ink-muted)]">
              <div className="mx-auto max-w-md space-y-3">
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
                    className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,390px)_minmax(0,1fr)] gap-4 items-start">
              {/* LEFT PANE: Clean, Calm Case Selector Rail */}
              <div
                role="list"
                aria-label="Investigation cases"
                className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] p-2 shadow-[var(--card-shadow)] space-y-1 max-h-[calc(100vh-270px)] overflow-y-auto glass-sidebar-scroll"
              >
                {filteredCases.map((r) => {
                  const isSelected =
                    r.preset_id === activeBriefingCase.preset_id;
                  const isCanonical = r.preset_id === "demo_case";
                  const vis = getTypologyVisual(r.typology);
                  const TypeIcon = vis.icon;

                  return (
                    <div
                      key={r.preset_id}
                      role="listitem"
                      tabIndex={0}
                      data-testid={`preset-card-${r.preset_id}`}
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => setSelectedPreviewId(r.preset_id)}
                      onDoubleClick={() => void onLoadPreset(r.preset_id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedPreviewId(r.preset_id);
                        }
                      }}
                      className={`group/item relative flex cursor-pointer items-center justify-between gap-3 rounded-[var(--r-input)] border px-3 py-2.5 transition-all ${isSelected
                        ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] shadow-sm"
                        : "border-transparent hover:border-[var(--hairline)] hover:bg-[var(--surface-subtle)]/70"
                        }`}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[var(--violet)]"
                        />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] ${vis.iconBgClass}`}
                        >
                          <TypeIcon className="h-4 w-4" aria-hidden="true" />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`truncate font-sans text-[13px] ${isSelected
                                ? "font-semibold text-[var(--ink)]"
                                : "font-medium text-[var(--ink)]"
                                }`}
                            >
                              {stripCanonicalSuffix(r.title)}
                            </span>
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                            <span>{formatTypeLabel(r.typology)}</span>
                            {isCanonical && (
                              <span className="rounded bg-[var(--violet-tint)] px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase tracking-wider text-[var(--violet)]">
                                Canonical Demo
                              </span>
                            )}
                            {r.has_pdf && (
                              <span className="rounded bg-[var(--info-tint)] px-1 py-0.2 font-mono text-[9px] font-semibold text-[var(--info-text)]">
                                PDF
                              </span>
                            )}
                            {r.has_complaint && (
                              <span className="rounded bg-[var(--gate-tint)] px-1 py-0.2 font-mono text-[9px] font-semibold text-[var(--gate-text)]">
                                FIR
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="text-right tabular-nums">
                          <Money
                            amount={r.recoverable_amount}
                            className={`block text-[13px] font-semibold ${isSelected
                              ? "text-[var(--violet)]"
                              : "text-[var(--ink)]"
                              }`}
                          />
                          <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                            {r.num_accounts}a · {r.num_transactions}t
                          </span>
                        </div>

                        <button
                          type="button"
                          aria-label={`Actions for ${r.title}`}
                          aria-haspopup="menu"
                          aria-expanded={
                            rowMenuState?.preset.preset_id === r.preset_id
                          }
                          data-testid={`row-menu-${r.preset_id}`}
                          onClick={(e) => handleOpenRowMenu(e, r)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--ink-muted)] opacity-60 hover:bg-[var(--surface)] hover:text-[var(--ink)] hover:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* RIGHT PANE: Executive Case Briefing Stage */}
              {(() => {
                const c = activeBriefingCase;
                const vis = getTypologyVisual(c.typology);
                const TypeIcon = vis.icon;
                const dateMeta = getIncidentDateMeta(c);
                const isCanonical = c.preset_id === "demo_case";
                const sharePct =
                  c.share_pct > 1
                    ? c.share_pct
                    : c.share_pct > 0
                      ? c.share_pct * 100
                      : Math.round((c.recoverable_amount / maxRecoverable) * 100);
                const shareFraction = Math.min(1, Math.max(0.04, sharePct / 100));
                const exitedEstimate = Math.max(
                  0,
                  (c.total_volume || c.recoverable_amount * 2) -
                  c.recoverable_amount
                );

                return (
                  <section
                    aria-label="Selected case briefing"
                    className="relative overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] lg:sticky lg:top-2"
                  >
                    {/* Top Cyber-Blue to Cyan Accent Bar */}
                    <div
                      aria-hidden="true"
                      className="h-[3px] w-full bg-gradient-to-r from-[var(--violet)] via-[var(--info-text)] to-[var(--verified-text)]"
                    />

                    <div className="p-6 space-y-6">
                      {/* Stage Header: Badges + Title + Full Description */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-0.5 font-sans text-[11px] font-semibold ${vis.badgeClass}`}
                            >
                              <TypeIcon className="h-3.5 w-3.5" />
                              <span>{formatTypeLabel(c.typology)}</span>
                            </span>
                            {isCanonical && (
                              <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--violet)]">
                                <Sparkles className="h-3 w-3" />
                                <span>Canonical Demo</span>
                              </span>
                            )}
                            {c.has_pdf && (
                              <span className="rounded-[4px] border border-[var(--info-rule)] bg-[var(--info-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--info-text)]">
                                PDF Statement
                              </span>
                            )}
                            {c.has_complaint && (
                              <span className="rounded-[4px] border border-[var(--gate-rule)] bg-[var(--gate-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--gate-text)]">
                                FIR Complaint
                              </span>
                            )}
                          </div>

                          <span
                            title={dateMeta.fullIst}
                            className="font-mono text-[12px] tabular-nums text-[var(--ink-muted)]"
                          >
                            {dateMeta.fullIst}
                          </span>
                        </div>

                        <h3 className="font-sans text-[22px] font-semibold leading-tight tracking-tight text-[var(--ink)]">
                          {stripCanonicalSuffix(c.title)}
                        </h3>

                        <p className="text-[14px] leading-relaxed text-[var(--ink-muted)] max-w-[66ch]">
                          {c.description ||
                            "Offline financial trail prepared for graph tracing, explainable risk scoring, and dual-control asset freeze."}
                        </p>
                      </div>

                      {/* Visual Fund-Flow Topology Schematic */}
                      <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--paper)]/75 p-4 space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                          <span>Trail Topology Preview</span>
                          <span className="font-mono text-[var(--info-text)]">
                            {vis.hopLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 items-center gap-2 pt-1">
                          <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                              <Users className="h-3.5 w-3.5 text-[var(--info-text)]" />
                              <span>Origin</span>
                            </div>
                            <div className="mt-0.5 font-sans text-[12px] font-semibold text-[var(--ink)]">
                              Victim Accounts
                            </div>
                          </div>

                          <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                              <GitBranch className="h-3.5 w-3.5 text-[var(--violet)]" />
                              <span>Layering</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--ink)]">
                              {c.num_accounts} nodes · {c.num_transactions} links
                            </div>
                          </div>

                          <div className="rounded-[var(--r-input)] border border-[var(--violet-border-30)] bg-[var(--violet-tint)]/45 px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--violet)]">
                              <Building2 className="h-3.5 w-3.5" />
                              <span>Primary Collector</span>
                            </div>
                            <div className="mt-0.5 truncate">
                              {c.top_collector ? (
                                <AccountChip
                                  accountId={c.top_collector}
                                  role={role}
                                />
                              ) : (
                                <span className="text-[12px] font-medium text-[var(--ink)]">
                                  Aggregated Mules
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="rounded-[var(--r-input)] border border-[var(--verified-rule)] bg-[var(--verified-tint)]/45 px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--verified-text)]">
                              <Wallet className="h-3.5 w-3.5" />
                              <span>Recovery Target</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--ink)]">
                              {sharePct.toFixed(1)}% still held
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Recoverable Funds & Proportion Meter */}
                      <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/55 p-4 space-y-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                              Recoverable in bank accounts
                            </div>
                            <div className="mt-0.5 flex items-baseline gap-2.5">
                              <Money
                                amount={c.recoverable_amount}
                                className="text-[28px] font-semibold tracking-tight text-[var(--violet)]"
                              />
                              {c.total_volume > 0 && (
                                <span className="font-mono text-[12px] text-[var(--ink-muted)]">
                                  of {formatINR(c.total_volume)} total flow
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="inline-flex items-center rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-3 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--verified-text)]">
                            {sharePct.toFixed(1)}% retained share
                          </span>
                        </div>

                        <MiniMoneyLine
                          recoverableAmount={c.recoverable_amount}
                          exitedAmount={exitedEstimate}
                          shareFraction={shareFraction}
                          labelsPosition="below"
                          animateOnce
                        />
                      </div>

                      {/* Primary Action Footer */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--hairline)]">
                        <div className="flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
                          <ShieldCheck className="h-4 w-4 text-[var(--verified-text)] shrink-0" />
                          <span>
                            Ready for graph trace, XAI scoring &amp; Maker–Checker freeze
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={downloadingId === c.preset_id}
                            onClick={() => void handleExportPreset(c.preset_id)}
                            data-testid={`download-preset-${c.preset_id}`}
                            className="inline-flex h-10 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 font-sans text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)] disabled:opacity-50"
                          >
                            {downloadingId === c.preset_id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download
                                className="h-4 w-4 text-[var(--ink-muted)]"
                                aria-hidden="true"
                              />
                            )}
                            <span>Export CSV</span>
                          </button>

                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void onLoadPreset(c.preset_id)}
                            data-testid={`open-preset-${c.preset_id}`}
                            className="btn-glass-primary inline-flex h-10 shrink-0 items-center gap-2 px-5 font-sans text-[13px] font-semibold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                          >
                            {loading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <span>Open case</span>
                                <ArrowRight
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}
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

      {/* Portal-rendered Row Action Menu */}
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
            className="k-float-glass fixed z-[60] min-w-[152px] p-1 text-left"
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
                className="h-3.5 w-3.5 text-[var(--violet)]"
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

      {/* Bundle Export Inspector Modal */}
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
                className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-float)] focus:outline-none"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="truncate font-sans text-[16px] font-semibold text-[var(--ink)]">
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

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/55 px-5 py-2">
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
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)] shadow-sm"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--violet)]" />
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
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)] shadow-sm"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--info-text)]" />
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
                          ? "border border-[var(--hairline)] bg-[var(--surface)] font-medium text-[var(--ink)] shadow-sm"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        <FileText className="h-3.5 w-3.5 text-[var(--gate-text)]" />
                        <span>complaint.txt</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {activeBundleLineCount} lines
                    </span>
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
                </div>

                <div className="flex-1 overflow-y-auto p-5">
                  <pre className="max-h-96 overflow-auto rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-4 font-mono text-[12px] leading-relaxed text-[var(--ink)]">
                    {activeBundleContent}
                  </pre>
                </div>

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

      {/* Unified "Add case" Modal with Drag-and-Drop Support */}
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
                className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-float)] focus:outline-none"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-sans text-[16px] font-semibold text-[var(--ink)]">
                      Add case
                    </h2>
                    <div className="inline-flex rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setAddModalMode("import")}
                        className={`h-7 rounded-[4px] px-3 font-sans text-[12px] font-medium transition-colors ${addModalMode === "import"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] shadow-sm"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                      >
                        Import statements &amp; FIR
                      </button>
                      <button
                        type="button"
                        data-testid="menu-item-demo-tools"
                        onClick={() => setAddModalMode("generate")}
                        className={`h-7 rounded-[4px] px-3 font-sans text-[12px] font-medium transition-colors ${addModalMode === "generate"
                          ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] shadow-sm"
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
                            className="h-9 w-full px-3 font-sans text-[13px]"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setUploadFormatError(null);
                            setCaseName("Sample Shell Syndicate (COL_APEX)");
                            setTxnsCsv(SAMPLE_CUSTOM_TXNS);
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-3.5 font-sans text-[12px] font-medium text-[var(--violet)] hover:border-[var(--violet)] transition-colors"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Fill Sample CSV Ledger</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-medium text-[var(--ink-muted)]">
                          Attached sources:
                        </span>
                        {[
                          { label: "Transactions CSV", active: Boolean(txnsCsv.trim()) },
                          { label: "Account Registry", active: Boolean(accountsCsv.trim()) },
                          { label: "Statement PDF", active: Boolean(pdfBase64.trim()) },
                          { label: "FIR Narrative", active: Boolean(complaintText.trim()) },
                        ].map((s) => (
                          <span
                            key={s.label}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${s.active
                              ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
                              : "border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                              }`}
                          >
                            {s.active && <Check className="h-3 w-3" aria-hidden="true" />}
                            <span>{s.label}</span>
                          </span>
                        ))}
                      </div>

                      {uploadFormatError && (
                        <div
                          role="alert"
                          data-testid="upload-format-error"
                          className="flex items-center gap-2 rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-3.5 py-2.5 font-sans text-[12px] text-[var(--critical-text)]"
                        >
                          <XCircle className="h-4 w-4 shrink-0" />
                          <span>{uploadFormatError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragTarget("txns");
                          }}
                          onDragLeave={() => setDragTarget(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragTarget(null);
                            const file = e.dataTransfer.files?.[0];
                            if (file) void processCsvFile(file, "txns");
                          }}
                          className={`rounded-[var(--r-panel)] border p-3 space-y-2 transition-colors ${dragTarget === "txns"
                            ? "border-[var(--violet)] bg-[var(--violet-tint)]/40"
                            : "border-[var(--hairline)] bg-[var(--surface-subtle)]/35"
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-semibold text-[var(--ink)]">
                              Transactions ledger (.csv)
                            </span>
                            <div className="flex items-center gap-1.5">
                              {txnsCsv && (
                                <button
                                  type="button"
                                  onClick={() => setTxnsCsv("")}
                                  className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] px-1"
                                >
                                  Clear
                                </button>
                              )}
                              <label className="inline-flex h-7 cursor-pointer items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--violet)]">
                                Browse CSV
                                <input
                                  type="file"
                                  accept=".csv,text/csv"
                                  className="sr-only"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    await processCsvFile(file, "txns");
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                          <textarea
                            aria-label="Transactions CSV content"
                            rows={5}
                            value={txnsCsv}
                            onChange={(e) => setTxnsCsv(e.target.value)}
                            placeholder="Drop a .csv here or paste: txn_id,from_account,to_account,amount,timestamp,channel"
                            className="w-full p-2.5 font-mono text-[12px]"
                          />
                        </div>

                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragTarget("accounts");
                          }}
                          onDragLeave={() => setDragTarget(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragTarget(null);
                            const file = e.dataTransfer.files?.[0];
                            if (file) void processCsvFile(file, "accounts");
                          }}
                          className={`rounded-[var(--r-panel)] border p-3 space-y-2 transition-colors ${dragTarget === "accounts"
                            ? "border-[var(--violet)] bg-[var(--violet-tint)]/40"
                            : "border-[var(--hairline)] bg-[var(--surface-subtle)]/35"
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-semibold text-[var(--ink)]">
                              Account registry (.csv, optional)
                            </span>
                            <div className="flex items-center gap-1.5">
                              {accountsCsv && (
                                <button
                                  type="button"
                                  onClick={() => setAccountsCsv("")}
                                  className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] px-1"
                                >
                                  Clear
                                </button>
                              )}
                              <label className="inline-flex h-7 cursor-pointer items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] focus-within:ring-2 focus-within:ring-[var(--violet)]">
                                Browse CSV
                                <input
                                  type="file"
                                  accept=".csv,text/csv"
                                  className="sr-only"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    await processCsvFile(file, "accounts");
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                          <textarea
                            aria-label="Accounts CSV content"
                            rows={5}
                            value={accountsCsv}
                            onChange={(e) => setAccountsCsv(e.target.value)}
                            placeholder="Drop a .csv here or paste: account_id,account_type (inferred automatically when omitted)"
                            className="w-full p-2.5 font-mono text-[12px]"
                          />
                        </div>

                        <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-[12px] font-semibold text-[var(--ink)]">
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
                          <label
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragTarget("pdf");
                            }}
                            onDragLeave={() => setDragTarget(null)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setDragTarget(null);
                              const file = e.dataTransfer.files?.[0];
                              if (file) void processPdfFile(file);
                            }}
                            className={`flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--r-input)] border border-dashed px-3 text-center transition-colors focus-within:ring-2 focus-within:ring-[var(--violet)] ${dragTarget === "pdf"
                              ? "border-[var(--violet)] bg-[var(--violet-tint)]"
                              : pdfFileName
                                ? "border-[var(--verified-rule)] bg-[var(--verified-tint)]/45"
                                : "border-[var(--hairline-strong)] bg-[var(--surface)] hover:border-[var(--violet)]"
                              }`}
                          >
                            <FileText
                              className={`h-4 w-4 ${pdfFileName
                                ? "text-[var(--verified-text)]"
                                : "text-[var(--violet)]"
                                }`}
                              aria-hidden="true"
                            />
                            <span className="font-sans text-[12px] font-medium text-[var(--ink)]">
                              {pdfFileName
                                ? `Selected: ${pdfFileName}`
                                : "Drop bank statement PDF or click to browse"}
                            </span>
                            <span className="font-sans text-[11px] text-[var(--ink-muted)]">
                              Parsed offline via pdfplumber · Original bytes
                              archived
                            </span>
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              className="sr-only"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                await processPdfFile(file);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>

                        <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 p-3 space-y-2">
                          <span className="block font-sans text-[12px] font-semibold text-[var(--ink)]">
                            FIR or complaint narrative (English / Hindi /
                            Telugu)
                          </span>
                          <label className="block text-xs text-[var(--ink-muted)]">
                            Upload complaint (.txt)
                            <input type="file" accept=".txt,text/plain" className="block w-full"
                              onChange={async e => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                if (!/\.txt$/i.test(file.name) || file.size > 100000) {
                                  setUploadFormatError("Choose a complaint text file up to 100 KB.");
                                  return;
                                }
                                try {
                                  setComplaintText(await readFileAsText(file));
                                  setUploadFormatError(null);
                                } catch {
                                  setUploadFormatError("Could not read the complaint. Paste its text below.");
                                }
                              }} />
                          </label>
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

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--surface)] px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 font-sans text-[12px] text-[var(--ink-muted)]">
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-[var(--verified-text)]"
                          aria-hidden="true"
                        />
                        <span>
                          Processed offline. Missing dates or channels are
                          flagged for review rather than invented.
                        </span>
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAddModalMode(null)}
                          className="inline-flex h-9 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 font-sans text-[13px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={loading || !hasUploadInput}
                          className="btn-glass-primary inline-flex h-9 items-center gap-1.5 px-4 font-sans text-[13px] font-semibold disabled:opacity-50"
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
                            className="h-9 w-full pl-2.5 pr-7 font-sans text-[13px]"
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
                            className="h-9 w-full px-2.5 font-sans text-[13px] tabular-nums"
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
                            className="h-9 w-full pl-2.5 pr-7 font-sans text-[13px]"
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
                          className="inline-flex h-9 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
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
                          className="btn-glass-primary inline-flex h-9 items-center gap-1.5 px-4 font-sans text-[13px] font-semibold disabled:opacity-50"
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
