import React, { useState } from "react";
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
  Sparkles,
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
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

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
  const [studioTab, setStudioTab] = useState<"upload" | "presets" | "generator">(
    "presets"
  );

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
    <div data-testid="ingestion-studio" className="space-y-5">
      {/* Studio Header & Mode Switch */}
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.16em] text-crimson-400 font-bold">
            <Database className="w-3.5 h-3.5" />
            <span>DATA INGESTION & TEST-CASE LAB</span>
          </div>
          <h2 className="text-lg font-extrabold text-white mt-0.5">
            Upload Custom Ledgers / PDFs / Complaints or Launch Test Typologies
          </h2>
          <p className="text-xs text-chrome-400">
            Ingest custom banking CSVs, pdfplumber bank statements, English FIR
            narratives, or generate multi-typology synthetic cases offline.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Ingestion studio modes"
          className="inline-flex rounded-xl bg-obsidian-950 p-1 border border-chrome-600/40"
        >
          {[
            {
              id: "presets" as const,
              label: `Test Case Vault (${presets.length})`,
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
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? "bg-crimson-500/20 text-white border border-crimson-500/70 shadow-laser"
                    : "text-chrome-300 hover:text-white border border-transparent"
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-crimson-400" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Ingestion Diagnostics Banner (after custom upload or noisy PDF) */}
      {ingestionReport && (
        <div
          data-testid="ingestion-report-banner"
          className="rounded-xl obsidian-glass border border-emerald-500/45 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-bold text-white">
                  Ingested & Scored: {ingestionReport.case_name}
                </div>
                <div className="text-[11px] font-mono text-chrome-300">
                  {ingestionReport.source_summary} •{" "}
                  {ingestionReport.num_accounts} accounts •{" "}
                  {ingestionReport.num_transactions} txns • Recoverable{" "}
                  <span className="text-emerald-300 font-bold">
                    {formatINR(ingestionReport.recoverable_amount)}
                  </span>
                  {ingestionReport.account_types_inferred &&
                    " • Account roles auto-inferred"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToGraph}
              className="rounded-lg bg-crimson-500/25 hover:bg-crimson-500/35 border border-crimson-500/60 px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Open Money-Flow Graph →
            </button>
          </div>

          {ingestionReport.parse_errors.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/40 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {ingestionReport.parse_errors.length} Malformed Row(s) Flagged
                  During Ingestion
                </span>
              </div>
              <ul className="space-y-1 text-[11px] font-mono text-amber-200 max-h-28 overflow-y-auto">
                {ingestionReport.parse_errors.map((err, i) => (
                  <li key={`${err.file}-${err.line_number}-${i}`}>
                    [{err.file} L{err.line_number}] {err.reason} —{" "}
                    <span className="text-chrome-300">{err.raw_line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {ingestionReport.extracted_complaint && (
            <div className="rounded-lg bg-obsidian-950/90 border border-chrome-600/40 p-3 text-xs space-y-1">
              <div className="font-bold text-chrome-100">
                Complaint Entity Extraction (
                {ingestionReport.extracted_complaint.complaint_id})
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] font-mono text-chrome-300">
                <span>
                  Victims:{" "}
                  {ingestionReport.extracted_complaint.victim_accounts.join(
                    ", "
                  ) || "—"}
                </span>
                <span>
                  Suspects:{" "}
                  {ingestionReport.extracted_complaint.suspect_accounts
                    .map((s) => maskAccountId(s, role))
                    .join(", ") || "—"}
                </span>
                <span>
                  Amounts:{" "}
                  {ingestionReport.extracted_complaint.amounts
                    .map((a) => formatINR(a))
                    .join(", ") || "—"}
                </span>
                {ingestionReport.extracted_complaint.flagged_for_human && (
                  <span className="text-amber-300 font-bold">
                    ⚠ Flagged for Human Review
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: Pre-Generated Test-Case Vault */}
      {studioTab === "presets" && (
        <div className="space-y-4">
          {presetsLoading ? (
            <div className="p-8 text-center text-xs text-chrome-400">
              Loading test-case bundles...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {presets.map((p) => (
                <div
                  key={p.preset_id}
                  data-testid={`preset-card-${p.preset_id}`}
                  className="rounded-xl chrome-card border border-chrome-600/40 hover:border-crimson-500/60 p-4 flex flex-col justify-between space-y-3 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-crimson-500/15 text-crimson-300 border border-crimson-500/40">
                        {p.typology}
                      </span>
                      <div className="flex items-center gap-1 text-[10px] font-mono">
                        {p.has_pdf && (
                          <span className="px-1.5 py-0.5 rounded bg-obsidian-950 border border-chrome-600/45 text-chrome-200">
                            PDF
                          </span>
                        )}
                        {p.has_complaint && (
                          <span className="px-1.5 py-0.5 rounded bg-obsidian-950 border border-chrome-600/45 text-amber-300">
                            FIR
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm font-extrabold text-white">
                      {p.title}
                    </h3>
                    <p className="text-[11px] text-chrome-400 leading-relaxed">
                      {p.description}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-chrome-600/30">
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                      <div className="rounded bg-obsidian-950/90 px-2 py-1.5">
                        <div className="text-[9px] text-chrome-400 uppercase">
                          Graph
                        </div>
                        <div className="text-white font-bold">
                          {p.num_accounts}N / {p.num_transactions}E
                        </div>
                      </div>
                      <div className="rounded bg-obsidian-950/90 px-2 py-1.5">
                        <div className="text-[9px] text-chrome-400 uppercase">
                          Held (M)
                        </div>
                        <div className="text-emerald-300 font-bold">
                          {formatINR(p.recoverable_amount)}
                        </div>
                      </div>
                      <div className="rounded bg-obsidian-950/90 px-2 py-1.5">
                        <div className="text-[9px] text-chrome-400 uppercase">
                          Collector
                        </div>
                        <div className="text-crimson-300 font-bold truncate">
                          {p.top_collector
                            ? maskAccountId(p.top_collector, role)
                            : "—"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void onLoadPreset(p.preset_id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-crimson-600 to-crimson-500 hover:brightness-110 disabled:opacity-50 text-white text-xs font-bold py-2 px-3"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Load Case</span>
                      </button>
                      <button
                        type="button"
                        title="Download sample CSVs"
                        onClick={async () => {
                          const files = await onFetchPresetFiles(p.preset_id);
                          if (files) setInspectedBundle(files);
                        }}
                        className="rounded-lg bg-obsidian-950 hover:bg-obsidian-800 border border-chrome-600/50 text-chrome-200 text-xs px-2.5 py-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {inspectedBundle && (
            <div className="rounded-xl obsidian-glass border border-chrome-600/45 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-white">
                  Bundle Inspector: {inspectedBundle.title}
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
                    className="text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200 hover:text-white"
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
                      className="text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200 hover:text-white"
                    >
                      Download transactions.csv
                    </button>
                  )}
                </div>
              </div>
              <pre className="text-[11px] font-mono text-chrome-300 bg-obsidian-950 rounded-lg p-3 max-h-40 overflow-auto border border-chrome-600/30">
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
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex-1 min-w-[240px]">
              <label
                htmlFor="upload-case-name"
                className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1"
              >
                Investigation Case Name
              </label>
              <input
                id="upload-case-name"
                type="text"
                value={caseName}
                onChange={(e) => setCaseName(e.target.value)}
                className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setCaseName("Sample Shell Syndicate (Apex Collector)");
                setTxnsCsv(SAMPLE_CUSTOM_TXNS);
              }}
              className="rounded-lg bg-obsidian-950 hover:bg-obsidian-800 border border-chrome-600/50 px-3 py-2 text-xs font-semibold text-chrome-200"
            >
              Fill Sample CSV Ledger
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Transactions CSV */}
            <div className="rounded-xl bg-obsidian-950/90 border border-chrome-600/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <FileSpreadsheet className="w-4 h-4 text-crimson-400" />
                  <span>Transactions Ledger (.csv)</span>
                </div>
                <label className="cursor-pointer text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200 hover:border-crimson-500">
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
                className="w-full rounded-lg bg-obsidian-900 border border-chrome-600/45 p-2.5 text-[11px] font-mono text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            </div>

            {/* Accounts CSV (Optional) */}
            <div className="rounded-xl bg-obsidian-950/90 border border-chrome-600/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <FileSpreadsheet className="w-4 h-4 text-chrome-300" />
                  <span>Account Types CSV (Optional — Auto-Inferred if blank)</span>
                </div>
                <label className="cursor-pointer text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200 hover:border-crimson-500">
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
                placeholder="account_id,account_type (victim | mule | company | control | offramp)"
                className="w-full rounded-lg bg-obsidian-900 border border-chrome-600/45 p-2.5 text-[11px] font-mono text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            </div>

            {/* Bank Statement PDF */}
            <div className="rounded-xl bg-obsidian-950/90 border border-chrome-600/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <FileText className="w-4 h-4 text-crimson-400" />
                  <span>Bank Statement PDF (pdfplumber + OCR)</span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-chrome-300">
                  <input
                    type="checkbox"
                    checked={useOcr}
                    onChange={(e) => setUseOcr(e.target.checked)}
                    className="accent-crimson-500"
                  />
                  <span>OCR Fallback</span>
                </label>
              </div>
              <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-chrome-600/60 hover:border-crimson-500/80 bg-obsidian-900/70 p-5 cursor-pointer text-center space-y-1.5">
                <Upload className="w-5 h-5 text-crimson-400" />
                <span className="text-xs font-semibold text-chrome-100">
                  {pdfFileName
                    ? `Selected: ${pdfFileName}`
                    : "Drop or choose .pdf statement"}
                </span>
                <span className="text-[10px] font-mono text-chrome-400">
                  Converted offline in browser (no external upload)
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

            {/* FIR / Complaint Narrative */}
            <div className="rounded-xl bg-obsidian-950/90 border border-chrome-600/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <FileText className="w-4 h-4 text-amber-400" />
                  <span>Victim Complaint / FIR Narrative (English)</span>
                </div>
              </div>
              <textarea
                aria-label="Complaint narrative text"
                rows={4}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Paste victim complaint e.g. 'I transferred Rs. 8,00,000 from my account V1 to suspect account A1 via UPI at 10:05 AM...'"
                className="w-full rounded-lg bg-obsidian-900 border border-chrome-600/45 p-2.5 text-xs text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] font-mono text-chrome-400">
              All values parsed strictly as integer Indian rupees; malformed rows
              reported individually.
            </span>
            <button
              type="submit"
              disabled={loading || !hasUploadInput}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-crimson-600 to-crimson-500 hover:brightness-110 disabled:opacity-40 text-white text-xs font-extrabold px-5 py-2.5 shadow-laser"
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

      {/* TAB 3: Live 10-Typology Synthetic Test Case Generator */}
      {studioTab === "generator" && (
        <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2">
              <label
                htmlFor="gen-typology"
                className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
              >
                Fraud Typology Generator
              </label>
              <select
                id="gen-typology"
                value={genTypology}
                onChange={(e) => setGenTypology(e.target.value)}
                className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
              >
                {TYPOLOGY_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="gen-seed"
                className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
              >
                Deterministic Seed
              </label>
              <input
                id="gen-seed"
                type="number"
                value={genSeed}
                onChange={(e) => setGenSeed(Number(e.target.value) || 1)}
                className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <div>
              <label
                htmlFor="gen-noise"
                className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
              >
                Layering Retention Noise
              </label>
              <select
                id="gen-noise"
                value={genNoise}
                onChange={(e) => setGenNoise(e.target.value)}
                className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2 text-xs text-white"
              >
                <option value="easy">Easy (Rapid Full Forward)</option>
                <option value="medium">Medium (Partial Hold)</option>
                <option value="hard">Hard (Low Forward + Dwell)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-chrome-300">
              <input
                type="checkbox"
                checked={genIncludeComplaint}
                onChange={(e) => setGenIncludeComplaint(e.target.checked)}
                className="accent-crimson-500"
              />
              <span>Attach realistic FIR complaint template if available</span>
            </label>

            <div className="flex items-center gap-2.5">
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian-950 hover:bg-obsidian-800 border border-chrome-600/55 text-chrome-100 text-xs font-bold px-4 py-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-chrome-300" />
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-crimson-600 to-crimson-500 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold px-5 py-2 shadow-laser"
              >
                {generating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>Synthesize & Load Case</span>
              </button>
            </div>
          </div>

          {generatedBundle && (
            <div className="rounded-xl bg-obsidian-950/90 border border-chrome-600/45 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">
                    {generatedBundle.title}
                  </div>
                  {generatedBundle.loaded_case && (
                    <div className="text-[11px] font-mono text-emerald-300">
                      Loaded active case • Recoverable:{" "}
                      {formatINR(generatedBundle.loaded_case.recoverable_amount)}{" "}
                      ({formatSharePercent(generatedBundle.loaded_case.share_pct / 100)})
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
                    className="text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200"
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
                    className="text-[11px] font-mono px-2.5 py-1 rounded bg-obsidian-900 border border-chrome-600/50 text-chrome-200"
                  >
                    Download transactions.csv
                  </button>
                </div>
              </div>
              <pre className="text-[11px] font-mono text-chrome-300 bg-obsidian-900 rounded-lg p-3 max-h-40 overflow-auto border border-chrome-600/30">
                {generatedBundle.transactions_csv}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
