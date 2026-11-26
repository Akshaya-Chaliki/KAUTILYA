import axios, { AxiosError } from "axios";
import type {
  AccountDetailResponse,
  AgentsTraceResponse,
  AlertsResponse,
  AttributionMethod,
  AttributionReportResponse,
  AttributionResponse,
  AuditVerifyResponse,
  CaseLoadResponse,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  CustomUploadRequest,
  CustomUploadResponse,
  EvidenceAuditResponse,
  FreezeApprovalRequest,
  FreezeApprovalResponse,
  FreezeListResponse,
  GenerateCaseRequest,
  GraphResponse,
  HealthResponse,
  HoldDeadlineItem,
  LegalRagResponse,
  PresetFilesResponse,
  PresetsListResponse,
  ReplayResponse,
  ReportMetadataResponse,
  ReportSignRequest,
  ReportType,
  Role,
  WhatIfResponse,
} from "./types";
import { normalizeRole } from "../utils/rbac";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_BASE || "/api";

export const apiHttp = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

export function extractApiError(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = (err.response?.data as { detail?: string } | undefined)
      ?.detail;
    if (detail) {
      return `${err.response?.status ?? "Error"}: ${detail}`;
    }
    return err.message || "Network request failed";
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Unknown API error";
}

function roleHeaders(role: Role): Record<string, string> {
  return {
    "X-Kautilya-Role": normalizeRole(role),
  };
}

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await apiHttp.get<HealthResponse>("/health");
  return data;
}

export async function loadDemoCase(role: Role): Promise<CaseLoadResponse> {
  const { data } = await apiHttp.post<CaseLoadResponse>(
    "/cases/demo/load",
    {},
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getAlerts(
  caseId: string,
  role: Role
): Promise<AlertsResponse> {
  const { data } = await apiHttp.get<AlertsResponse>(
    `/cases/${encodeURIComponent(caseId)}/alerts`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getGraph(
  caseId: string,
  role: Role
): Promise<GraphResponse> {
  const { data } = await apiHttp.get<GraphResponse>(
    `/cases/${encodeURIComponent(caseId)}/graph`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getAccountDetail(
  caseId: string,
  accountId: string,
  role: Role
): Promise<AccountDetailResponse> {
  const { data } = await apiHttp.get<AccountDetailResponse>(
    `/cases/${encodeURIComponent(caseId)}/accounts/${encodeURIComponent(accountId)}`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getReplay(
  caseId: string,
  role: Role
): Promise<ReplayResponse> {
  const { data } = await apiHttp.get<ReplayResponse>(
    `/cases/${encodeURIComponent(caseId)}/replay`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getFreezeList(
  caseId: string,
  role: Role,
  asOf?: string
): Promise<FreezeListResponse> {
  const params = asOf ? { as_of: asOf } : undefined;
  const { data } = await apiHttp.get<FreezeListResponse>(
    `/cases/${encodeURIComponent(caseId)}/freeze-list`,
    { params, headers: roleHeaders(role) }
  );
  return data;
}

export async function extendCaseHold(
  caseId: string,
  accountId: string,
  extensionDays: number,
  actor: string,
  role: Role,
  asOf?: string
): Promise<HoldDeadlineItem> {
  const { data } = await apiHttp.post<HoldDeadlineItem>(
    `/cases/${encodeURIComponent(caseId)}/holds/${encodeURIComponent(accountId)}/extend`,
    { extension_days: extensionDays, actor, as_of: asOf || undefined },
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function coverHoldLegalDirection(
  caseId: string,
  accountId: string,
  reference: string,
  actor: string,
  role: Role,
  asOf?: string
): Promise<HoldDeadlineItem> {
  const { data } = await apiHttp.post<HoldDeadlineItem>(
    `/cases/${encodeURIComponent(caseId)}/holds/${encodeURIComponent(accountId)}/legal-direction`,
    { reference, actor, as_of: asOf || undefined },
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getAttribution(
  caseId: string,
  method: AttributionMethod,
  role: Role
): Promise<AttributionResponse> {
  const { data } = await apiHttp.get<AttributionResponse>(
    `/cases/${encodeURIComponent(caseId)}/attribution`,
    { params: { method }, headers: roleHeaders(role) }
  );
  return data;
}

export async function generateAttributionReport(
  caseId: string,
  method: AttributionMethod,
  victimId: string | null,
  actor: string,
  role: Role
): Promise<AttributionReportResponse> {
  const { data } = await apiHttp.post<AttributionReportResponse>(
    `/cases/${encodeURIComponent(caseId)}/attribution/report`,
    { method, victim_id: victimId, actor },
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getWhatIf(
  caseId: string,
  delayHours: number,
  role: Role,
  accounts?: string[]
): Promise<WhatIfResponse> {
  const params: Record<string, string | number> = { delay_hours: delayHours };
  if (accounts && accounts.length > 0) {
    params.accounts = accounts.join(",");
  }
  const { data } = await apiHttp.get<WhatIfResponse>(
    `/cases/${encodeURIComponent(caseId)}/what-if`,
    { params, headers: roleHeaders(role) }
  );
  return data;
}

export async function approveFreeze(
  req: FreezeApprovalRequest,
  role: Role
): Promise<FreezeApprovalResponse> {
  const { data } = await apiHttp.post<FreezeApprovalResponse>(
    "/freeze/approve",
    req,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function verifyAudit(role: Role): Promise<AuditVerifyResponse> {
  const { data } = await apiHttp.get<AuditVerifyResponse>("/audit/verify", {
    headers: roleHeaders(role),
  });
  return data;
}

export async function getAgentsTrace(
  caseId: string,
  role: Role
): Promise<AgentsTraceResponse> {
  const { data } = await apiHttp.get<AgentsTraceResponse>(
    `/cases/${encodeURIComponent(caseId)}/agents`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getEvidenceAudit(
  caseId: string,
  role: Role
): Promise<EvidenceAuditResponse> {
  const { data } = await apiHttp.get<EvidenceAuditResponse>(
    `/cases/${encodeURIComponent(caseId)}/evidence`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getCryptoWatchlist(
  caseId: string,
  role: Role
): Promise<CryptoWatchlistResponse> {
  const { data } = await apiHttp.get<CryptoWatchlistResponse>(
    `/cases/${encodeURIComponent(caseId)}/crypto`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function runCopilotQuery(
  caseId: string,
  query: string,
  role: Role
): Promise<CopilotQueryResponse> {
  const { data } = await apiHttp.post<CopilotQueryResponse>(
    `/cases/${encodeURIComponent(caseId)}/copilot`,
    { query },
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function getLegalRag(
  caseId: string,
  role: Role,
  options?: { accountId?: string; query?: string; topK?: number }
): Promise<LegalRagResponse> {
  const params: Record<string, string | number> = {};
  if (options?.accountId) params.account_id = options.accountId;
  if (options?.query) params.query = options.query;
  if (options?.topK) params.top_k = options.topK;
  const { data } = await apiHttp.get<LegalRagResponse>(
    `/cases/${encodeURIComponent(caseId)}/legal`,
    { params, headers: roleHeaders(role) }
  );
  return data;
}

export async function listPresets(role: Role): Promise<PresetsListResponse> {
  const { data } = await apiHttp.get<PresetsListResponse>("/cases/presets", {
    headers: roleHeaders(role),
  });
  return data;
}

export async function getPresetFiles(
  presetId: string,
  role: Role
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.get<PresetFilesResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/files`,
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function loadPresetCase(
  presetId: string,
  role: Role
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    `/cases/presets/${encodeURIComponent(presetId)}/load`,
    {},
    { headers: roleHeaders(role) }
  );
  return data;
}

export async function uploadCustomCase(
  payload: CustomUploadRequest,
  role: Role
): Promise<CustomUploadResponse> {
  const { data } = await apiHttp.post<CustomUploadResponse>(
    "/cases/upload",
    payload,
    { headers: roleHeaders(role), timeout: 30000 }
  );
  return data;
}

export async function generateSyntheticCase(
  payload: GenerateCaseRequest,
  role: Role
): Promise<PresetFilesResponse> {
  const { data } = await apiHttp.post<PresetFilesResponse>(
    "/cases/generate",
    payload,
    { headers: roleHeaders(role), timeout: 30000 }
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
  role: Role,
  opts: ReportQueryParams
): Promise<ReportMetadataResponse> {
  const { data } = await apiHttp.get<ReportMetadataResponse>(
    `/cases/${encodeURIComponent(caseId)}/reports/qr`,
    { params: buildReportParams(opts), headers: roleHeaders(role) }
  );
  return data;
}

export async function fetchReportPdfBlob(
  caseId: string,
  role: Role,
  opts: ReportQueryParams
): Promise<{ blob: Blob; filename: string; reportNumber: string | null }> {
  const res = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/reports/pdf`,
    {
      params: buildReportParams(opts),
      headers: roleHeaders(role),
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
  role: Role,
  body: ReportSignRequest
): Promise<ReportMetadataResponse> {
  const { data } = await apiHttp.post<ReportMetadataResponse>(
    `/cases/${encodeURIComponent(caseId)}/reports/sign`,
    body,
    { headers: roleHeaders(role), timeout: 30000 }
  );
  return data;
}

export async function fetchSignedReportPdfBlob(
  caseId: string,
  reportNumber: string,
  role: Role,
  download = true
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiHttp.get<Blob>(
    `/cases/${encodeURIComponent(caseId)}/reports/signed/${encodeURIComponent(reportNumber)}`,
    {
      params: { download },
      headers: roleHeaders(role),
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
