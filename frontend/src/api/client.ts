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
  FreezeApprovalRequest,
  FreezeApprovalResponse,
  FreezeListResponse,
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
  WhatIfResponse,
} from "./types";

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

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await apiHttp.get<HealthResponse>("/health");
  return data;
}

export async function loadDemoCase(): Promise<CaseLoadResponse> {
  const { data } = await apiHttp.post<CaseLoadResponse>("/cases/demo/load", {});
  return data;
}

export async function getAlerts(caseId: string): Promise<AlertsResponse> {
  const { data } = await apiHttp.get<AlertsResponse>(
    `/cases/${encodeURIComponent(caseId)}/alerts`
  );
  return data;
}

export async function getGraph(caseId: string): Promise<GraphResponse> {
  const { data } = await apiHttp.get<GraphResponse>(
    `/cases/${encodeURIComponent(caseId)}/graph`
  );
  return data;
}

export async function getAccountDetail(
  caseId: string,
  accountId: string
): Promise<AccountDetailResponse> {
  const { data } = await apiHttp.get<AccountDetailResponse>(
    `/cases/${encodeURIComponent(caseId)}/accounts/${encodeURIComponent(accountId)}`
  );
  return data;
}

export async function getReplay(caseId: string): Promise<ReplayResponse> {
  const { data } = await apiHttp.get<ReplayResponse>(
    `/cases/${encodeURIComponent(caseId)}/replay`
  );
  return data;
}

export async function getFreezeList(
  caseId: string,
  asOf?: string
): Promise<FreezeListResponse> {
  const params = asOf ? { as_of: asOf } : undefined;
  const { data } = await apiHttp.get<FreezeListResponse>(
    `/cases/${encodeURIComponent(caseId)}/freeze-list`,
    { params }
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
  method: AttributionMethod
): Promise<AttributionResponse> {
  const { data } = await apiHttp.get<AttributionResponse>(
    `/cases/${encodeURIComponent(caseId)}/attribution`,
    { params: { method } }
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

export async function getWhatIf(
  caseId: string,
  delayHours: number,
  accounts?: string[]
): Promise<WhatIfResponse> {
  const params: Record<string, string | number> = { delay_hours: delayHours };
  if (accounts && accounts.length > 0) {
    params.accounts = accounts.join(",");
  }
  const { data } = await apiHttp.get<WhatIfResponse>(
    `/cases/${encodeURIComponent(caseId)}/what-if`,
    { params }
  );
  return data;
}

export async function approveFreeze(
  req: FreezeApprovalRequest
): Promise<FreezeApprovalResponse> {
  const { data } = await apiHttp.post<FreezeApprovalResponse>(
    "/freeze/approve",
    req
  );
  return data;
}

export async function verifyAudit(): Promise<AuditVerifyResponse> {
  const { data } = await apiHttp.get<AuditVerifyResponse>("/audit/verify");
  return data;
}

export async function getAgentsTrace(
  caseId: string
): Promise<AgentsTraceResponse> {
  const { data } = await apiHttp.get<AgentsTraceResponse>(
    `/cases/${encodeURIComponent(caseId)}/agents`
  );
  return data;
}

export async function getEvidenceAudit(
  caseId: string
): Promise<EvidenceAuditResponse> {
  const { data } = await apiHttp.get<EvidenceAuditResponse>(
    `/cases/${encodeURIComponent(caseId)}/evidence`
  );
  return data;
}

export async function getCryptoWatchlist(
  caseId: string
): Promise<CryptoWatchlistResponse> {
  const { data } = await apiHttp.get<CryptoWatchlistResponse>(
    `/cases/${encodeURIComponent(caseId)}/crypto`
  );
  return data;
}

export async function runCopilotQuery(
  caseId: string,
  query: string
): Promise<CopilotQueryResponse> {
  const { data } = await apiHttp.post<CopilotQueryResponse>(
    `/cases/${encodeURIComponent(caseId)}/copilot`,
    { query }
  );
  return data;
}

export async function getLegalRag(
  caseId: string,
  options?: { accountId?: string; query?: string; topK?: number }
): Promise<LegalRagResponse> {
  const params: Record<string, string | number> = {};
  if (options?.accountId) params.account_id = options.accountId;
  if (options?.query) params.query = options.query;
  if (options?.topK) params.top_k = options.topK;
  const { data } = await apiHttp.get<LegalRagResponse>(
    `/cases/${encodeURIComponent(caseId)}/legal`,
    { params }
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

export async function listPresets(): Promise<PresetsListResponse> {
  const { data } = await apiHttp.get<PresetsListResponse>("/cases/presets");
  return data;
}

export async function getPresetFiles(
  presetId: string
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.get<PresetFilesResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/files`
  );
  return data;
}

export async function loadPresetCase(
  presetId: string
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/load`,
    {}
  );
  return data;
}

export async function uploadCustomCase(
  payload: CustomUploadRequest
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    "/cases/upload",
    payload,
    { timeout: 30000 }
  );
  return data;
}

export async function generateSyntheticCase(
  payload: GenerateCaseRequest
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.post<PresetFilesResponse>(
    "/cases/generate",
    payload,
    { timeout: 30000 }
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

function buildReportParams(opts: ReportQueryParams): Record<string, string | boolean> {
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
  caseId: string
): Promise<DispatchOutboxListResponse> {
  const { data } = await apiHttp.get<DispatchOutboxListResponse>(
    `/cases/${encodeURIComponent(caseId)}/dispatch/outbox`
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

export async function getNexusPresets(): Promise<NexusPresetsResponse> {
  const { data } = await apiHttp.get<NexusPresetsResponse>("/nexus/presets");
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
  caseId?: string
): Promise<import("./types").FreezeRequestListResponse> {
  const { data } = await apiHttp.get<import("./types").FreezeRequestListResponse>(
    "/freeze-requests",
    { params: caseId ? { case_id: caseId } : undefined }
  );
  return data;
}

export async function getFreezeRequestDetail(
  requestId: string
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.get<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}`
  );
  return data;
}

export async function createFreezeRequestDraft(body: {
  case_id: string;
  account_ids?: string[];
  investigator_note: string;
  checklist: import("./types").FreezeRequestChecklist;
}): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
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
    checklist: import("./types").FreezeRequestChecklist;
  }
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.put<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}`,
    body
  );
  return data;
}

export async function submitFreezeRequest(
  requestId: string,
  body?: {
    investigator_note?: string;
    checklist?: import("./types").FreezeRequestChecklist;
  }
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/submit`,
    body ?? {}
  );
  return data;
}

export async function startFreezeRequestReview(
  requestId: string
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/start-review`,
    {}
  );
  return data;
}

export async function approveFreezeRequest(
  requestId: string,
  reason: string
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/approve`,
    { reason },
    { timeout: 60000 }
  );
  return data;
}

export async function rejectFreezeRequest(
  requestId: string,
  reason: string
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/reject`,
    { reason }
  );
  return data;
}

export async function returnFreezeRequest(
  requestId: string,
  reason: string
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/return`,
    { reason }
  );
  return data;
}

export async function dispatchFreezeRequest(
  requestId: string,
  body: { channel?: string; reference?: string; reason?: string }
): Promise<import("./types").FreezeRequestItem> {
  const { data } = await apiHttp.post<import("./types").FreezeRequestItem>(
    `/freeze-requests/${encodeURIComponent(requestId)}/dispatch`,
    body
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

