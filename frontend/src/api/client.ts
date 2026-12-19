import axios, { AxiosError } from "axios";
import type {
  AccountDetailResponse,
  AgentsTraceResponse,
  AlertsResponse,
  AttributionMethod,
  AttributionReportResponse,
  AttributionResponse,
  AuditVerifyResponse,
  AuthSessionResponse,
  CaseLoadResponse,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  CustomUploadRequest,
  CustomUploadResponse,
  DispatchOutboxListResponse,
  DispatchOutboxRecord,
  DispatchSendRequest,
  DossierCitationItem,
  EnrollmentStartResponse,
  EvidenceAuditResponse,
  FreezeListResponse,
  FreezeRequestChecklist,
  FreezeRequestItem,
  FreezeRequestListResponse,
  GenerateCaseRequest,
  GraphResponse,
  HealthResponse,
  HoldDeadlineItem,
  LegalRagResponse,
  LoginPasswordResponse,
  NexusPresetsResponse,
  NexusScanResponse,
  PresetFilesResponse,
  PresetsListResponse,
  ReplayResponse,
  ReportMetadataResponse,
  ReportSignRequest,
  ReportType,
  RiskPolicyResponse,
  SupervisorStatsResponse,
  VerificationCheckItem,
  WhatIfResponse,
} from "./types";

export interface RequestOptions {
  signal?: AbortSignal;
}

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_BASE || "/api";

export const apiHttp = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

let memoryCsrfToken: string | null = null;
let unauthorizedCallback: (() => void) | null = null;

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("kautilya_csrf="));
  return match ? decodeURIComponent(match.slice("kautilya_csrf=".length)) : null;
}

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return memoryCsrfToken || readCsrfCookie();
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedCallback = handler;
}

export function isRequestCanceled(err: unknown): boolean {
  if (axios.isCancel(err)) return true;
  if (err instanceof AxiosError && err.code === "ERR_CANCELED") return true;
  if (
    err instanceof Error &&
    (err.name === "AbortError" || err.name === "CanceledError")
  ) {
    return true;
  }
  return false;
}

apiHttp.interceptors.request.use((config) => {
  const method = (config.method || "get").toLowerCase();
  if (method !== "get" && method !== "head" && method !== "options") {
    const token = getCsrfToken();
    if (token) {
      config.headers = config.headers ?? {};
      config.headers["X-CSRF-Token"] = token;
    }
  }
  return config;
});

apiHttp.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (error instanceof AxiosError && error.response?.status === 401) {
      const url = String(error.config?.url || "");
      const isPublicAuthRoute =
        url.includes("/auth/login") ||
        url.includes("/auth/enroll/") ||
        url.includes("/auth/verify-totp") ||
        url.includes("/auth/me");
      if (!isPublicAuthRoute && unauthorizedCallback) {
        memoryCsrfToken = null;
        unauthorizedCallback();
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = (err.response?.data as { detail?: string } | undefined)
      ?.detail;
    if (detail) {
      return detail;
    }
    return err.message || "Network request failed";
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Unknown API error";
}

export function extractVerificationChecks(
  err: unknown
): VerificationCheckItem[] | null {
  if (err instanceof AxiosError) {
    const raw = (
      err.response?.data as
      | { verification?: VerificationCheckItem[] }
      | undefined
    )?.verification;
    if (Array.isArray(raw)) {
      return raw;
    }
  }
  return null;
}

function signalConfig(options?: RequestOptions): { signal: AbortSignal } | undefined {
  return options?.signal ? { signal: options.signal } : undefined;
}

export async function loginWithPassword(
  username: string,
  password: string
): Promise<LoginPasswordResponse> {
  const { data } = await apiHttp.post<LoginPasswordResponse>("/auth/login", {
    username,
    password,
  });
  return data;
}

export async function startTotpEnrollment(
  pendingToken: string
): Promise<EnrollmentStartResponse> {
  const { data } = await apiHttp.post<EnrollmentStartResponse>(
    "/auth/enroll/start",
    { pending_token: pendingToken }
  );
  return data;
}

export async function confirmTotpEnrollment(
  pendingToken: string,
  code: string
): Promise<AuthSessionResponse> {
  const { data } = await apiHttp.post<AuthSessionResponse>(
    "/auth/enroll/confirm",
    { pending_token: pendingToken, code }
  );
  setCsrfToken(data.csrf_token);
  return data;
}

export async function verifyTotpCode(
  pendingToken: string,
  code: string
): Promise<AuthSessionResponse> {
  const { data } = await apiHttp.post<AuthSessionResponse>(
    "/auth/verify-totp",
    { pending_token: pendingToken, code }
  );
  setCsrfToken(data.csrf_token);
  return data;
}

export interface AccessPage {
  events: Array<{
    id: number;
    occurred_at: string;
    actor: string;
    role: string;
    action: string;
    resource: string;
    status: number;
  }>;
  before: number | null;
}

export async function fetchAccessPage(outcome: string, before?: number) {
  const { data } = await apiHttp.get<AccessPage>("/admin/audit", { params: { outcome, before } });
  return data;
}

export async function fetchCurrentSession(): Promise<AuthSessionResponse> {
  const { data } = await apiHttp.get<AuthSessionResponse>("/auth/me");
  setCsrfToken(data.csrf_token);
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiHttp.post("/auth/logout", {});
  } finally {
    setCsrfToken(null);
  }
}

export async function getHealth(
  options?: RequestOptions
): Promise<HealthResponse> {
  const { data } = await apiHttp.get<HealthResponse>(
    "/health",
    signalConfig(options)
  );
  return data;
}

export async function getRiskPolicy(
  options?: RequestOptions
): Promise<RiskPolicyResponse> {
  const { data } = await apiHttp.get<RiskPolicyResponse>(
    "/risk-policy",
    signalConfig(options)
  );
  return data;
}

export async function loadDemoCase(
  options?: RequestOptions
): Promise<CaseLoadResponse> {
  const { data } = await apiHttp.post<CaseLoadResponse>(
    "/cases/demo/load",
    {},
    signalConfig(options)
  );
  return data;
}

export async function getCaseSummary(
  caseId: string,
  options?: RequestOptions
): Promise<CaseLoadResponse> {
  const { data } = await apiHttp.get<CaseLoadResponse>(
    `/cases/${encodeURIComponent(caseId)}/summary`,
    signalConfig(options)
  );
  return data;
}

export async function getAlerts(
  caseId: string,
  options?: RequestOptions
): Promise<AlertsResponse> {
  const { data } = await apiHttp.get<AlertsResponse>(
    `/cases/${encodeURIComponent(caseId)}/alerts`,
    signalConfig(options)
  );
  return data;
}

export async function getGraph(
  caseId: string,
  options?: RequestOptions
): Promise<GraphResponse> {
  const { data } = await apiHttp.get<GraphResponse>(
    `/cases/${encodeURIComponent(caseId)}/graph`,
    signalConfig(options)
  );
  return data;
}

export async function getAccountDetail(
  caseId: string,
  accountId: string,
  options?: RequestOptions
): Promise<AccountDetailResponse> {
  const { data } = await apiHttp.get<AccountDetailResponse>(
    `/cases/${encodeURIComponent(caseId)}/accounts/${encodeURIComponent(accountId)}`,
    signalConfig(options)
  );
  return data;
}

export async function getReplay(
  caseId: string,
  options?: RequestOptions
): Promise<ReplayResponse> {
  const { data } = await apiHttp.get<ReplayResponse>(
    `/cases/${encodeURIComponent(caseId)}/replay`,
    signalConfig(options)
  );
  return data;
}

export async function getFreezeList(
  caseId: string,
  asOf?: string,
  options?: RequestOptions
): Promise<FreezeListResponse> {
  const config: { params?: { as_of: string }; signal?: AbortSignal } = {};
  if (asOf) config.params = { as_of: asOf };
  if (options?.signal) config.signal = options.signal;
  const { data } = await apiHttp.get<FreezeListResponse>(
    `/cases/${encodeURIComponent(caseId)}/freeze-list`,
    Object.keys(config).length > 0 ? config : undefined
  );
  return data;
}

export async function extendCaseHold(
  caseId: string,
  accountId: string,
  extensionDays: number,
  actor: string,
  asOf?: string
): Promise<HoldDeadlineItem> {
  const { data } = await apiHttp.post<HoldDeadlineItem>(
    `/cases/${encodeURIComponent(caseId)}/holds/${encodeURIComponent(accountId)}/extend`,
    { extension_days: extensionDays, actor, as_of: asOf || undefined }
  );
  return data;
}

export async function coverHoldLegalDirection(
  caseId: string,
  accountId: string,
  reference: string,
  actor: string,
  asOf?: string
): Promise<HoldDeadlineItem> {
  const { data } = await apiHttp.post<HoldDeadlineItem>(
    `/cases/${encodeURIComponent(caseId)}/holds/${encodeURIComponent(accountId)}/legal-direction`,
    { reference, actor, as_of: asOf || undefined }
  );
  return data;
}

export async function getAttribution(
  caseId: string,
  method: AttributionMethod,
  options?: RequestOptions
): Promise<AttributionResponse> {
  const { data } = await apiHttp.get<AttributionResponse>(
    `/cases/${encodeURIComponent(caseId)}/attribution`,
    { params: { method }, ...(options?.signal ? { signal: options.signal } : {}) }
  );
  return data;
}

export async function generateAttributionReport(
  caseId: string,
  method: AttributionMethod,
  victimId: string | null,
  actor: string
): Promise<AttributionReportResponse> {
  const { data } = await apiHttp.post<AttributionReportResponse>(
    `/cases/${encodeURIComponent(caseId)}/attribution/report`,
    { method, victim_id: victimId, actor }
  );
  return data;
}

export async function getDelayCurve(caseId: string, signal: AbortSignal) {
  const {data} = await apiHttp.get<WhatIfResponse[]>(
    `/cases/${encodeURIComponent(caseId)}/what-if/curve`, {signal}
  );
  return data;
}

export async function getWhatIf(
  caseId: string,
  delayHours: number,
  accounts?: string[],
  options?: RequestOptions
): Promise<WhatIfResponse> {
  const params: Record<string, string | number> = { delay_hours: delayHours };
  if (accounts && accounts.length > 0) {
    params.accounts = accounts.join(",");
  }
  const { data } = await apiHttp.get<WhatIfResponse>(
    `/cases/${encodeURIComponent(caseId)}/what-if`,
    { params, ...(options?.signal ? { signal: options.signal } : {}) }
  );
  return data;
}

export async function verifyAudit(
  options?: RequestOptions
): Promise<AuditVerifyResponse> {
  const { data } = await apiHttp.get<AuditVerifyResponse>(
    "/audit/verify",
    signalConfig(options)
  );
  return data;
}

export async function getAgentsTrace(
  caseId: string,
  options?: RequestOptions
): Promise<AgentsTraceResponse> {
  const { data } = await apiHttp.get<AgentsTraceResponse>(
    `/cases/${encodeURIComponent(caseId)}/agents`,
    signalConfig(options)
  );
  return data;
}

export async function getEvidenceAudit(
  caseId: string,
  options?: RequestOptions
): Promise<EvidenceAuditResponse> {
  const { data } = await apiHttp.get<EvidenceAuditResponse>(
    `/cases/${encodeURIComponent(caseId)}/evidence`,
    signalConfig(options)
  );
  return data;
}

export async function getCryptoWatchlist(
  caseId: string,
  options?: RequestOptions
): Promise<CryptoWatchlistResponse> {
  const { data } = await apiHttp.get<CryptoWatchlistResponse>(
    `/cases/${encodeURIComponent(caseId)}/crypto`,
    signalConfig(options)
  );
  return data;
}

export async function runCopilotQuery(
  caseId: string,
  query: string,
  options?: RequestOptions
): Promise<CopilotQueryResponse> {
  const { data } = await apiHttp.post<CopilotQueryResponse>(
    `/cases/${encodeURIComponent(caseId)}/copilot`,
    { query },
    signalConfig(options)
  );
  return data;
}

export async function getLegalRag(
  caseId: string,
  options?: {
    accountId?: string;
    query?: string;
    topK?: number;
    signal?: AbortSignal;
  }
): Promise<LegalRagResponse> {
  const params: Record<string, string | number> = {};
  if (options?.accountId) params.account_id = options.accountId;
  if (options?.query) params.query = options.query;
  if (options?.topK) params.top_k = options.topK;
  const { data } = await apiHttp.get<LegalRagResponse>(
    `/cases/${encodeURIComponent(caseId)}/legal`,
    { params, ...(options?.signal ? { signal: options.signal } : {}) }
  );
  return data;
}

export async function addLegalCitationToDossier(
  caseId: string,
  payload: {
    chunk_id: string;
    account_id?: string | null;
    query_used?: string;
    actor?: string;
  }
): Promise<DossierCitationItem> {
  const { data } = await apiHttp.post<DossierCitationItem>(
    `/cases/${encodeURIComponent(caseId)}/legal/citations`,
    payload
  );
  return data;
}

export async function listPresets(
  options?: RequestOptions
): Promise<PresetsListResponse> {
  const { data } = await apiHttp.get<PresetsListResponse>(
    "/cases/presets",
    signalConfig(options)
  );
  return data;
}

export async function getPresetFiles(
  presetId: string,
  options?: RequestOptions
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.get<PresetFilesResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/files`,
    signalConfig(options)
  );
  return data;
}

export async function loadPresetCase(
  presetId: string,
  options?: RequestOptions
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/load`,
    {},
    signalConfig(options)
  );
  return data;
}

export async function uploadCustomCase(
  payload: CustomUploadRequest,
  options?: RequestOptions
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    "/cases/upload",
    payload,
    { timeout: 30000, ...(options?.signal ? { signal: options.signal } : {}) }
  );
  return data;
}

export async function generateSyntheticCase(
  payload: GenerateCaseRequest,
  options?: RequestOptions
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.post<PresetFilesResponse>(
    "/cases/generate",
    payload,
    { timeout: 30000, ...(options?.signal ? { signal: options.signal } : {}) }
  );
  return data;
}

export interface ReportQueryParams {
  reportType: ReportType;
  bankName?: string;
  method?: AttributionMethod;
  victimId?: string | null;
  accountId?: string;
  actor?: string;
  download?: boolean;
}

function buildReportParams(
  opts: ReportQueryParams
): Record<string, string | boolean> {
  const params: Record<string, string | boolean> = {
    report_type: opts.reportType,
  };
  if (opts.bankName) params.bank_name = opts.bankName;
  if (opts.method) params.method = opts.method;
  if (opts.victimId) params.victim_id = opts.victimId;
  if (opts.accountId) params.account_id = opts.accountId;
  if (opts.actor) params.actor = opts.actor;
  if (opts.download !== undefined) params.download = opts.download;
  return params;
}

export async function getReportQrMetadata(
  caseId: string,
  opts: ReportQueryParams
): Promise<ReportMetadataResponse> {
  const { data } = await apiHttp.get<ReportMetadataResponse>(
    `/cases/${encodeURIComponent(caseId)}/reports/qr`,
    { params: buildReportParams(opts) }
  );
  return data;
}

export async function fetchReportPdfBlob(
  caseId: string,
  opts: ReportQueryParams
): Promise<{ blob: Blob; filename: string; reportNumber: string | null }> {
  const res = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/reports/pdf`,
    {
      params: buildReportParams(opts),
      responseType: "blob",
      timeout: 30000,
    }
  );
  const disp = String(res.headers["content-disposition"] ?? "");
  const m = disp.match(/filename="([^"]+)"/i);
  return {
    blob: res.data,
    filename: m?.[1] ?? `kautilya_${opts.reportType}.pdf`,
    reportNumber: (res.headers["x-report-number"] as string | undefined) ?? null,
  };
}

export async function signReportPdf(
  caseId: string,
  body: ReportSignRequest
): Promise<ReportMetadataResponse> {
  const { data } = await apiHttp.post<ReportMetadataResponse>(
    `/cases/${encodeURIComponent(caseId)}/reports/sign`,
    body,
    { timeout: 30000 }
  );
  return data;
}

export async function fetchSignedReportPdfBlob(
  caseId: string,
  reportNumber: string,
  download = true
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/reports/signed/${encodeURIComponent(reportNumber)}`,
    {
      params: { download },
      responseType: "blob",
      timeout: 30000,
    }
  );
  const disp = String(res.headers["content-disposition"] ?? "");
  const m = disp.match(/filename="([^"]+)"/i);
  return {
    blob: res.data,
    filename: m?.[1] ?? `kautilya_${reportNumber}_signed.pdf`,
  };
}

export async function fetchDispatchOutbox(
  caseId: string,
  options?: RequestOptions
): Promise<DispatchOutboxListResponse> {
  const { data } = await apiHttp.get<DispatchOutboxListResponse>(
    `/cases/${encodeURIComponent(caseId)}/dispatch/outbox`,
    signalConfig(options)
  );
  return data;
}

export async function downloadFreezeDispatchEml(
  caseId: string,
  body: {
    bank_name: string;
    recipient_email?: string;
    note?: string;
    actor?: string;
  }
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiHttp.post<Blob>(
    `/cases/${encodeURIComponent(caseId)}/dispatch/eml`,
    body,
    { responseType: "blob", timeout: 30000 }
  );
  const disp = String(res.headers["content-disposition"] ?? "");
  const m = disp.match(/filename="([^"]+)"/i);
  return {
    blob: res.data,
    filename: m?.[1] ?? `kautilya_dispatch_${caseId.slice(0, 8)}.eml`,
  };
}

export async function sendFreezeDispatch(
  caseId: string,
  body: DispatchSendRequest
): Promise<DispatchOutboxRecord> {
  const { data } = await apiHttp.post<DispatchOutboxRecord>(
    `/cases/${encodeURIComponent(caseId)}/dispatch/send`,
    body,
    { timeout: 30000 }
  );
  return data;
}

export async function downloadArchivedDispatchEml(
  caseId: string,
  dispatchId: string
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/dispatch/${encodeURIComponent(dispatchId)}/eml`,
    { responseType: "blob", timeout: 30000 }
  );
  const disp = String(res.headers["content-disposition"] ?? "");
  const m = disp.match(/filename="([^"]+)"/i);
  return {
    blob: res.data,
    filename: m?.[1] ?? `kautilya_${dispatchId}.eml`,
  };
}

export async function getNexusPresets(
  options?: RequestOptions
): Promise<NexusPresetsResponse> {
  const { data } = await apiHttp.get<NexusPresetsResponse>(
    "/nexus/presets",
    signalConfig(options)
  );
  return data;
}

export async function runNexusScan(
  presetIds: string[],
  salt?: string
): Promise<NexusScanResponse> {
  const { data } = await apiHttp.post<NexusScanResponse>(
    "/nexus/scan",
    { preset_ids: presetIds, salt: salt || undefined },
    { timeout: 30000 }
  );
  return data;
}

// ── Maker-Checker Freeze Requests ────────────────────────────────────

export async function listFreezeRequests(
  caseId?: string,
  options?: RequestOptions
): Promise<FreezeRequestListResponse> {
  const config: { params?: { case_id: string }; signal?: AbortSignal } = {};
  if (caseId) config.params = { case_id: caseId };
  if (options?.signal) config.signal = options.signal;
  const { data } = await apiHttp.get<FreezeRequestListResponse>(
    "/freeze-requests",
    Object.keys(config).length > 0 ? config : undefined
  );
  return data;
}

export async function getFreezeRequestDetail(
  requestId: string,
  options?: RequestOptions
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.get<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}`,
    signalConfig(options)
  );
  return data;
}

export async function createFreezeRequestDraft(body: {
  case_id: string;
  account_ids?: string[];
  investigator_note: string;
  checklist: FreezeRequestChecklist;
}): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    "/freeze-requests",
    body
  );
  return data;
}

export async function updateFreezeRequestDraft(
  requestId: string,
  body: {
    account_ids?: string[];
    investigator_note: string;
    checklist: FreezeRequestChecklist;
  }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.put<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}`,
    body
  );
  return data;
}

export async function submitFreezeRequest(
  requestId: string,
  body?: {
    investigator_note?: string;
    checklist?: FreezeRequestChecklist;
  }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/submit`,
    body ?? {}
  );
  return data;
}

export async function startFreezeRequestReview(
  requestId: string
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/start-review`,
    {}
  );
  return data;
}

export async function approveFreezeRequest(
  requestId: string,
  reason: string = "",
  options?: {
    autoDispatch?: boolean;
    dispatchChannel?: string;
    dispatchReference?: string;
  }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/approve`,
    {
      reason,
      auto_dispatch: options?.autoDispatch ?? true,
      dispatch_channel: options?.dispatchChannel ?? "local_outbox",
      dispatch_reference:
        options?.dispatchReference ?? "SUPERVISED-NODAL-OUTBOX",
    },
    { timeout: 60000 }
  );
  return data;
}

export async function resumeFreezeRequestSigning(
  requestId: string,
  reason: string = "",
  options?: {
    autoDispatch?: boolean;
    dispatchChannel?: string;
    dispatchReference?: string;
  }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/resume-signing`,
    {
      reason,
      auto_dispatch: options?.autoDispatch ?? true,
      dispatch_channel: options?.dispatchChannel ?? "local_outbox",
      dispatch_reference:
        options?.dispatchReference ?? "SUPERVISED-NODAL-OUTBOX",
    },
    { timeout: 60000 }
  );
  return data;
}

export async function rejectFreezeRequest(
  requestId: string,
  reason: string
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/reject`,
    { reason }
  );
  return data;
}

export async function returnFreezeRequest(
  requestId: string,
  reason: string
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/return`,
    { reason }
  );
  return data;
}

export async function dispatchFreezeRequest(
  requestId: string,
  body: { channel?: string; reference?: string; reason?: string }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/dispatch`,
    body
  );
  return data;
}

export async function confirmBankHold(
  requestId: string,
  body: {
    reference: string;
    evidence_pdf_base64: string;
    confirmed_on: string;
    amounts: Record<string, number>;
  }
): Promise<FreezeRequestItem> {
  const { data } = await apiHttp.post<FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/confirm-hold`,
    body
  );
  return data;
}

export interface SourceDocument {
  filename: string;
  sha256: string;
  size_bytes: number;
  created_at: string;
}

export async function getSourceDocuments(
  caseId: string
): Promise<SourceDocument[]> {
  const { data } = await apiHttp.get<{ sources: SourceDocument[] }>(
    `/cases/${encodeURIComponent(caseId)}/sources`
  );
  return data.sources;
}

export async function downloadSourceDocument(
  caseId: string,
  filename: string
): Promise<Blob> {
  const { data } = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/sources/${encodeURIComponent(filename)}`,
    { responseType: "blob" }
  );
  return data;
}

export async function downloadFreezeRequestLetterPdf(
  requestId: string,
  reportNumber: string
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiHttp.get<Blob>(
    `/freeze-requests/${encodeURIComponent(requestId)}/letters/${encodeURIComponent(
      reportNumber
    )}/pdf`,
    { responseType: "blob", timeout: 30000 }
  );
  const disp = String(res.headers["content-disposition"] ?? "");
  const m = disp.match(/filename="([^"]+)"/i);
  return {
    blob: res.data,
    filename: m?.[1] ?? `kautilya_${reportNumber}_signed.pdf`,
  };
}

export async function downloadCaseBundle(caseId: string): Promise<Blob> {
  try {
    const response = await apiHttp.post<Blob>(
      `/cases/${encodeURIComponent(caseId)}/reports/bundle`, {},
      { responseType: "blob", timeout: 180000 }
    );
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const raw = await error.response.data.text();
      let detail = "Case bundle export failed. Please retry.";
      try { detail = JSON.parse(raw).detail || detail; } catch { /* Non-JSON server failure */ }
      throw new Error(detail);
    }
    throw error;
  }
}

export async function fetchSupervisorStats(
  options?: RequestOptions
): Promise<SupervisorStatsResponse> {
  const { data } = await apiHttp.get<SupervisorStatsResponse>(
    "/supervisor/stats",
    signalConfig(options)
  );
  return data;
}
