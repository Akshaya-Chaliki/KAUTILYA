import axios, { AxiosError } from "axios";
import type {
  AccountDetailResponse,
  AgentsTraceResponse,
  AlertsResponse,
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
  LegalRagResponse,
  PresetFilesResponse,
  PresetsListResponse,
  ReplayResponse,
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
  role: Role
): Promise<FreezeListResponse> {
  const { data } = await apiHttp.get<FreezeListResponse>(
    `/cases/${encodeURIComponent(caseId)}/freeze-list`,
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
