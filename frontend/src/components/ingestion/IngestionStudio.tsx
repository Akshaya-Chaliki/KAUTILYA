import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  Play,
  Search,
  Sparkles,
  Star,
  Upload,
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
import { PageHeader } from "../common/SkeletonLoader";

interface IngestionStudioProps {
  role: Role;
  presets: CasePresetSummary[];
  presetsLoading: boolean;
  loading: boolean;
  generating: boolean;
  ingestionReport: CustomUploadResponse | null;
  generatedBundle: PresetFilesResponse | null;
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
    return "bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/40";
  }
  if (typology.includes("upi")) {
    return "bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/40";
  }
  if (typology.includes("pdf")) {
    return "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40";
  }
  return "bg-[#1A2233] text-[#CBD5E1] border-[#263045]";
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
    <div data-testid="ingestion-studio" className="space-y-6">
      <PageHeader
        title="Ingestion & Case Vault"
        description="Load pre-built fraud typologies, upload custom bank CSVs or statement PDFs, or generate synthetic laundering rings."
        actions={
          <div
            role="tablist"
            aria-label="Ingestion studio modes"
            className="inline-flex rounded-xl bg-[#121826] p-1 border border-[#263045]"
          >
            {[
              {
                id: "presets" as const,
                label: `Case Vault (${presets.length})`,
                icon: Database,
              },
              {
                id: "upload" as const,
                label: "Custom File Upload",
                icon: Upload,
              },
              {
                id: "generator" as const,
                label: "Synthetic Generator",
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
                  className={`h-9 inline-flex items-center gap-2 px-3.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                    active
                      ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40"
                      : "text-[#CBD5E1] hover:text-[#F1F5F9] border border-transparent"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {/* Single Slim Success Bar */}
      {ingestionReport && (
        <div
          data-testid="ingestion-report-banner"
          className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/40 px-6 py-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
              <div className="text-sm text-[#F1F5F9]">
                <span className="font-semibold">
                  Loaded {ingestionReport.case_name}
                </span>
                <span className="text-[#CBD5E1] font-mono ml-2">
                  · {ingestionReport.num_accounts} accounts ·{" "}
                  {ingestionReport.num_transactions} txns ·{" "}
                  {formatINR(ingestionReport.recoverable_amount)} held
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

          {ingestionReport.parse_errors.length > 0 && (
            <div className="flex items-start gap-2 text-xs text-[#F59E0B] pt-2 border-t border-[#10B981]/25">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {ingestionReport.parse_errors.length} malformed row(s) flagged
                during parsing (first: {ingestionReport.parse_errors[0]?.reason}
                ).
              </span>
            </div>
          )}

          {ingestionReport.extracted_complaint && (
            <div className="flex flex-wrap gap-4 text-xs text-[#CBD5E1] pt-2 border-t border-[#10B981]/25">
              <span>
                FIR Amounts:{" "}
                <strong className="font-mono text-[#F1F5F9]">
                  {ingestionReport.extracted_complaint.amounts
                    .map((a) => formatINR(a))
                    .join(", ") || "—"}
                </strong>
              </span>
              <span>
                Suspects:{" "}
                <strong className="font-mono text-[#F1F5F9]">
                  {ingestionReport.extracted_complaint.suspect_accounts
                    .map((s) => maskAccountId(s, role))
                    .join(", ") || "—"}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: Test Case Vault */}
      {studioTab === "presets" && (
        <div className="space-y-4">
          {/* Search + Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {(["all", "pdf", "fir", "csv"] as const).map((kind) => {
                const active = filterKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setFilterKind(kind)}
                    className={`h-9 px-3.5 rounded-xl text-sm font-medium border transition-colors duration-150 uppercase ${
                      active
                        ? "bg-[#22D3EE]/15 border-[#22D3EE]/60 text-[#22D3EE]"
                        : "bg-[#121826] border-[#263045] text-[#CBD5E1] hover:border-[#22D3EE]/40"
                    }`}
                  >
                    {kind === "all" ? "All" : kind}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search test cases"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cases or typologies..."
                className="w-full h-10 pl-9 pr-3"
              />
            </div>
          </div>

          {presetsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-56 rounded-2xl bg-[#121826] border border-[#263045]"
                />
              ))}
            </div>
          ) : visiblePresets.length === 0 ? (
            <div className="k-card text-center py-12 text-sm text-[#94A3B8]">
              No test cases match your search filter. Clear the search box or
              switch filter chips.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visiblePresets.map((p) => {
                  const isDemo = p.preset_id === "demo_case";
                  return (
                    <div
                      key={p.preset_id}
                      data-testid={`preset-card-${p.preset_id}`}
                      className={`k-card flex flex-col justify-between gap-4 transition-colors duration-150 hover:border-[#22D3EE]/50 ${
                        isDemo ? "border-[#22D3EE]/50" : ""
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${typologyBadgeClass(
                              p.typology
                            )}`}
                          >
                            {p.typology.replace(/_/g, " ")}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isDemo && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                                <Star className="w-3 h-3" />
                                <span>Recommended</span>
                              </span>
                            )}
                            {p.has_pdf && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#1A2233] border border-[#263045] text-[#CBD5E1]">
                                PDF
                              </span>
                            )}
                            {p.has_complaint && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#1A2233] border border-[#263045] text-[#F59E0B]">
                                FIR
                              </span>
                            )}
                          </div>
                        </div>

                        <h3 className="text-base font-bold text-[#F1F5F9]">
                          {p.title}
                        </h3>
                        <p className="text-sm text-[#94A3B8] line-clamp-1">
                          {isDemo
                            ? "5 victims routed through 4 Pragati/Kaveri/Nagarik mules and 2 shell firms into Bluepeak Enterprises."
                            : p.description}
                        </p>
                      </div>

                      <div className="space-y-4 pt-3 border-t border-[#263045]">
                        <div className="grid grid-cols-3 gap-3 text-sm tabular-nums">
                          <div>
                            <div className="text-xs text-[#94A3B8]">
                              Nodes / Edges
                            </div>
                            <div className="font-mono font-semibold text-[#F1F5F9]">
                              {p.num_accounts} / {p.num_transactions}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-[#94A3B8]">
                              Held Amount
                            </div>
                            <div className="font-mono font-semibold text-[#10B981]">
                              {formatINR(p.recoverable_amount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-[#94A3B8]">
                              Collector
                            </div>
                            <div className="font-medium text-[#F1F5F9] truncate">
                              {p.top_collector
                                ? (() => {
                                    const col = getEntityDisplay(
                                      p.top_collector,
                                      role
                                    );
                                    return col.displayName !== col.idTag
                                      ? `${col.displayName} (${col.idTag})`
                                      : col.idTag;
                                  })()
                                : "—"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void onLoadPreset(p.preset_id)}
                            className="k-btn-primary flex-1"
                          >
                            <Play className="w-4 h-4" />
                            <span>Load Case</span>
                          </button>
                          <button
                            type="button"
                            title="Inspect or download case files"
                            aria-label={`Download ${p.title}`}
                            onClick={async () => {
                              const files = await onFetchPresetFiles(
                                p.preset_id
                              );
                              if (files) setInspectedBundle(files);
                            }}
                            className="k-btn-secondary !w-10 !px-0"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredPresets.length > 6 && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllCases((s) => !s)}
                    className="k-btn-secondary px-5"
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
            <div className="k-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-[#F1F5F9]">
                  Bundle Files: {inspectedBundle.title}
                </div>
                <div className="flex items-center gap-2">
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
              <pre className="text-xs font-mono text-[#CBD5E1] bg-[#0B0F17] rounded-xl p-4 max-h-40 overflow-auto border border-[#263045]">
                {inspectedBundle.transactions_csv ||
                  inspectedBundle.complaint_text ||
                  "Binary PDF bundle ready to load."}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Multi-Modal Custom Ingestion Upload */}
      {studioTab === "upload" && (
        <form onSubmit={handleUploadSubmit} className="k-card space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex-1 min-w-[260px] space-y-1.5">
              <label
                htmlFor="upload-case-name"
                className="block text-sm font-medium text-[#CBD5E1]"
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
                setCaseName("Sample Shell Syndicate (Apex Collector)");
                setTxnsCsv(SAMPLE_CUSTOM_TXNS);
              }}
              className="k-btn-secondary"
            >
              Fill Sample CSV Ledger
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#0B0F17] border border-[#263045] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                  <FileSpreadsheet className="w-4 h-4 text-[#22D3EE]" />
                  <span>Transactions Ledger (.csv)</span>
                </div>
                <label className="cursor-pointer text-xs font-medium px-3 py-1.5 rounded-lg bg-[#1A2233] border border-[#263045] text-[#CBD5E1] hover:border-[#22D3EE]">
                  Browse CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setTxnsCsv(await readFileAsText(file));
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

            <div className="rounded-2xl bg-[#0B0F17] border border-[#263045] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                  <FileSpreadsheet className="w-4 h-4 text-[#94A3B8]" />
                  <span>Account Types CSV (Optional)</span>
                </div>
                <label className="cursor-pointer text-xs font-medium px-3 py-1.5 rounded-lg bg-[#1A2233] border border-[#263045] text-[#CBD5E1] hover:border-[#22D3EE]">
                  Browse CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setAccountsCsv(await readFileAsText(file));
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

            <div className="rounded-2xl bg-[#0B0F17] border border-[#263045] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                  <FileText className="w-4 h-4 text-[#22D3EE]" />
                  <span>Bank Statement PDF</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={useOcr}
                    onChange={(e) => setUseOcr(e.target.checked)}
                    className="accent-[#22D3EE]"
                  />
                  <span>OCR Fallback</span>
                </label>
              </div>
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#263045] hover:border-[#22D3EE] bg-[#121826] p-5 cursor-pointer text-center space-y-1.5 transition-colors">
                <Upload className="w-5 h-5 text-[#22D3EE]" />
                <span className="text-sm font-medium text-[#F1F5F9]">
                  {pdfFileName
                    ? `Selected: ${pdfFileName}`
                    : "Drop or choose .pdf statement"}
                </span>
                <span className="text-xs text-[#94A3B8]">
                  Parsed offline with pdfplumber
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPdfFileName(file.name);
                      setPdfBase64(await readFileAsBase64(file));
                    }
                  }}
                />
              </label>
            </div>

            <div className="rounded-2xl bg-[#0B0F17] border border-[#263045] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                <FileText className="w-4 h-4 text-[#F59E0B]" />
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

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#263045]">
            <span className="text-xs text-[#94A3B8]">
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

      {/* TAB 3: Synthetic Generator */}
      {studioTab === "generator" && (
        <div className="k-card space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="gen-typology"
                className="block text-sm font-medium text-[#CBD5E1]"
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
                className="block text-sm font-medium text-[#CBD5E1]"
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
                className="block text-sm font-medium text-[#CBD5E1]"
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

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#263045]">
            <label className="inline-flex items-center gap-2 text-sm text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={genIncludeComplaint}
                onChange={(e) => setGenIncludeComplaint(e.target.checked)}
                className="accent-[#22D3EE]"
              />
              <span>Attach FIR complaint template</span>
            </label>

            <div className="flex items-center gap-3">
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
                <Sparkles className="w-4 h-4 text-[#22D3EE]" />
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
                <span>Synthesize & Load Case</span>
              </button>
            </div>
          </div>

          {generatedBundle && (
            <div className="rounded-2xl bg-[#0B0F17] border border-[#263045] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#F1F5F9]">
                    {generatedBundle.title}
                  </div>
                  {generatedBundle.loaded_case && (
                    <div className="text-xs font-mono text-[#10B981]">
                      Loaded · Held:{" "}
                      {formatINR(generatedBundle.loaded_case.recoverable_amount)}{" "}
                      (
                      {formatSharePercent(
                        generatedBundle.loaded_case.share_pct / 100
                      )}
                      )
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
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
              <pre className="text-xs font-mono text-[#CBD5E1] bg-[#121826] rounded-xl p-4 max-h-40 overflow-auto border border-[#263045]">
                {generatedBundle.transactions_csv}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
