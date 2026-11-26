import { useCallback, useEffect, useRef, useState } from "react";
import {
  approveFreeze,
  coverHoldLegalDirection,
  extendCaseHold,
  extractApiError,
  generateSyntheticCase,
  getAccountDetail,
  getAgentsTrace,
  getAlerts,
  getAttribution,
  generateAttributionReport,
  getCryptoWatchlist,
  getEvidenceAudit,
  getFreezeList,
  getGraph,
  getLegalRag,
  getPresetFiles,
  getReplay,
  getWhatIf,
  listPresets,
  loadDemoCase,
  loadPresetCase,
  runCopilotQuery,
  uploadCustomCase,
  verifyAudit,
} from "../api/client";
import type {
  AccountDetailResponse,
  AgentsTraceResponse,
  AlertsResponse,
  AttributionMethod,
  AttributionReportResponse,
  AttributionResponse,
  AuditVerifyResponse,
  CaseLoadResponse,
  CasePresetSummary,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  CustomUploadRequest,
  CustomUploadResponse,
  EvidenceAuditResponse,
  FreezeApprovalResponse,
  FreezeListResponse,
  GenerateCaseRequest,
  GraphResponse,
  LegalRagResponse,
  PresetFilesResponse,
  ReplayResponse,
  Role,
  WhatIfResponse,
} from "../api/types";
import { normalizeWhatIfPoint } from "../components/freeze/WhatIfPanel";
import { normalizeRole } from "../utils/rbac";

export type ScreenTab =
  | "ingest"
  | "alerts"
  | "graph"
  | "replay"
  | "freeze"
  | "refunds"
  | "agents"
  | "evidence"
  | "crypto"
  | "copilot"
  | "legal"
  | "timeline";

export interface UseCaseDataResult {
  role: Role;
  setRole: (role: Role) => void;
  activeTab: ScreenTab;
  setActiveTab: (tab: ScreenTab) => void;
  caseMeta: CaseLoadResponse | null;
  caseTitle: string;
  caseSourceSummary: string;
  caseLoadedAtMs: number | null;
  leakagePerMin: number;
  ingestionReport: CustomUploadResponse | null;
  presets: CasePresetSummary[];
  presetsLoading: boolean;
  refreshPresets: () => Promise<void>;
  fetchPresetFiles: (presetId: string) => Promise<PresetFilesResponse | null>;
  generatedBundle: PresetFilesResponse | null;
  generating: boolean;
  alerts: AlertsResponse | null;
  graph: GraphResponse | null;
  freezeList: FreezeListResponse | null;
  attribution: AttributionResponse | null;
  comparisonAttribution: AttributionResponse | null;
  attributionMethod: AttributionMethod;
  attributionLoading: boolean;
  attributionError: string | null;
  changeAttributionMethod: (method: AttributionMethod) => Promise<void>;
  retryAttribution: () => Promise<void>;
  requestAttributionReport: (
    victimId: string | null,
    actor: string
  ) => Promise<AttributionReportResponse | null>;
  replay: ReplayResponse | null;
  whatIf: WhatIfResponse | null;
  delayHours: number;
  whatIfCurve: WhatIfResponse[];
  updateDelayHours: (hours: number) => Promise<void>;
  auditStatus: AuditVerifyResponse | null;
  agentsTrace: AgentsTraceResponse | null;
  evidenceAudit: EvidenceAuditResponse | null;
  cryptoWatchlist: CryptoWatchlistResponse | null;
  copilotResult: CopilotQueryResponse | null;
  copilotLoading: boolean;
  executeCopilot: (query: string) => Promise<CopilotQueryResponse | null>;
  legalRag: LegalRagResponse | null;
  legalLoading: boolean;
  fetchLegalForAccount: (accountId: string) => Promise<void>;
  searchLegalQuery: (query: string) => Promise<void>;
  selectedAccountId: string | null;
  selectedAccountDetail: AccountDetailResponse | null;
  accountDetailLoading: boolean;
  selectAccount: (accountId: string | null) => Promise<void>;
  loading: boolean;
  approving: boolean;
  error: string | null;
  clearError: () => void;
  lastApproval: FreezeApprovalResponse | null;
  loadDemo: (navigateToTab?: ScreenTab) => Promise<void>;
  loadPreset: (
    presetId: string,
    navigateToTab?: ScreenTab
  ) => Promise<CustomUploadResponse | null>;
  uploadCase: (
    payload: CustomUploadRequest,
    navigateToTab?: ScreenTab
  ) => Promise<CustomUploadResponse | null>;
  generateCase: (
    payload: GenerateCaseRequest
  ) => Promise<PresetFilesResponse | null>;
  resetCase: () => Promise<void>;
  refreshAudit: () => Promise<void>;
  submitFreezeApproval: (
    accountId: string,
    investigator: string
  ) => Promise<FreezeApprovalResponse | null>;
  holdAsOfDate: string;
  updateHoldAsOfDate: (asOf: string) => Promise<void>;
  extendHold: (accountId: string, extensionDays: number, actor: string) => Promise<void>;
  coverHoldLegal: (accountId: string, reference: string, actor: string) => Promise<void>;
}

export function useCaseData(initialRole: Role = "supervisor"): UseCaseDataResult {
  const [role, setRoleState] = useState<Role>(() => normalizeRole(initialRole));
  const [activeTab, setActiveTab] = useState<ScreenTab>("alerts");

  const [caseMeta, setCaseMeta] = useState<CaseLoadResponse | null>(null);
  const [caseTitle, setCaseTitle] = useState<string>("No Case Loaded");
  const [caseSourceSummary, setCaseSourceSummary] = useState<string>("Standby");
  const [caseLoadedAtMs, setCaseLoadedAtMs] = useState<number | null>(null);
  const [ingestionReport, setIngestionReport] =
    useState<CustomUploadResponse | null>(null);

  const [presets, setPresets] = useState<CasePresetSummary[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [generatedBundle, setGeneratedBundle] =
    useState<PresetFilesResponse | null>(null);
  const [generating, setGenerating] = useState(false);

  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [freezeList, setFreezeList] = useState<FreezeListResponse | null>(null);
  const [attribution, setAttribution] = useState<AttributionResponse | null>(null);
  const [comparisonAttribution, setComparisonAttribution] =
    useState<AttributionResponse | null>(null);
  const [attributionMethod, setAttributionMethod] =
    useState<AttributionMethod>("traced");
  const [attributionLoading, setAttributionLoading] = useState(false);
  const [attributionError, setAttributionError] = useState<string | null>(null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIfResponse | null>(null);
  const [whatIfCurve, setWhatIfCurve] = useState<WhatIfResponse[]>([]);
  const [delayHours, setDelayHours] = useState<number>(0);
  const [holdAsOfDate, setHoldAsOfDate] = useState<string>("");
  const [auditStatus, setAuditStatus] = useState<AuditVerifyResponse | null>(null);

  const [agentsTrace, setAgentsTrace] = useState<AgentsTraceResponse | null>(null);
  const [evidenceAudit, setEvidenceAudit] = useState<EvidenceAuditResponse | null>(
    null
  );
  const [cryptoWatchlist, setCryptoWatchlist] =
    useState<CryptoWatchlistResponse | null>(null);
  const [copilotResult, setCopilotResult] =
    useState<CopilotQueryResponse | null>(null);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [legalRag, setLegalRag] = useState<LegalRagResponse | null>(null);
  const [legalLoading, setLegalLoading] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedAccountDetail, setSelectedAccountDetail] =
    useState<AccountDetailResponse | null>(null);
  const [accountDetailLoading, setAccountDetailLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastApproval, setLastApproval] =
    useState<FreezeApprovalResponse | null>(null);

  const lastRoleRef = useRef<Role>(role);

  const setRole = useCallback((nextRole: Role) => {
    setRoleState(normalizeRole(nextRole));
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const refreshAudit = useCallback(async () => {
    try {
      const status = await verifyAudit(role);
      setAuditStatus(status);
    } catch (err) {
      setError(extractApiError(err));
    }
  }, [role]);

  const refreshPresets = useCallback(async () => {
    setPresetsLoading(true);
    try {
      const res = await listPresets(role);
      setPresets(res.presets);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setPresetsLoading(false);
    }
  }, [role]);

  useEffect(() => {
    void refreshAudit();
    void refreshPresets();
  }, [refreshAudit, refreshPresets]);

  const hydrateCase = useCallback(
    async (
      meta: CaseLoadResponse,
      title: string,
      sourceSummary: string,
      targetRole: Role,
      report: CustomUploadResponse | null
    ) => {
      setCaseMeta(meta);
      setCaseTitle(title);
      setCaseSourceSummary(sourceSummary);
      setCaseLoadedAtMs((prev) => prev ?? Date.now());
      setIngestionReport(report);

      const altMethod: AttributionMethod =
        attributionMethod === "traced" ? "loss_pro_rata" : "traced";
      const [
        alertsRes,
        graphRes,
        freezeRes,
        attrRes,
        attrAltRes,
        replayRes,
        whatIfRes,
        w2,
        w4,
        w6,
        w8,
        auditRes,
        agentsRes,
        evidenceRes,
        cryptoRes,
      ] = await Promise.all([
        getAlerts(meta.case_id, targetRole),
        getGraph(meta.case_id, targetRole),
        getFreezeList(meta.case_id, targetRole, holdAsOfDate || undefined),
        getAttribution(meta.case_id, attributionMethod, targetRole),
        getAttribution(meta.case_id, altMethod, targetRole),
        getReplay(meta.case_id, targetRole),
        getWhatIf(meta.case_id, 0, targetRole),
        getWhatIf(meta.case_id, 2, targetRole),
        getWhatIf(meta.case_id, 4, targetRole),
        getWhatIf(meta.case_id, 6, targetRole),
        getWhatIf(meta.case_id, 8, targetRole),
        verifyAudit(targetRole),
        getAgentsTrace(meta.case_id, targetRole),
        getEvidenceAudit(meta.case_id, targetRole),
        getCryptoWatchlist(meta.case_id, targetRole),
      ]);

      const topAlertAccount = alertsRes.alerts[0]?.account_id;
      const legalRes = await getLegalRag(
        meta.case_id,
        targetRole,
        topAlertAccount ? { accountId: topAlertAccount } : undefined
      );

      setAlerts(alertsRes);
      setGraph(graphRes);
      setFreezeList(freezeRes);
      setAttribution(attrRes);
      setComparisonAttribution(attrAltRes);
      setAttributionError(null);
      setReplay(replayRes);
      setWhatIf(whatIfRes);
      setWhatIfCurve([whatIfRes, w2, w4, w6, w8]);
      setDelayHours(0);
      setAuditStatus(auditRes);
      setAgentsTrace(agentsRes);
      setEvidenceAudit(evidenceRes);
      setCryptoWatchlist(cryptoRes);
      setLegalRag(legalRes);
    },
    [attributionMethod]
  );

  // Re-hydrate masked/unmasked API views whenever operator switches role
  useEffect(() => {
    if (lastRoleRef.current === role) return;
    lastRoleRef.current = role;
    if (!caseMeta) return;
    void (async () => {
      try {
        await hydrateCase(
          caseMeta,
          caseTitle,
          caseSourceSummary,
          role,
          ingestionReport
        );
        if (selectedAccountId) {
          const detail = await getAccountDetail(
            caseMeta.case_id,
            selectedAccountId,
            role
          );
          setSelectedAccountDetail(detail);
        }
      } catch (err) {
        setError(extractApiError(err));
      }
    })();
  }, [
    role,
    caseMeta,
    caseTitle,
    caseSourceSummary,
    ingestionReport,
    selectedAccountId,
    hydrateCase,
  ]);

  const resetSelectionState = () => {
    setCaseLoadedAtMs(Date.now());
    setLastApproval(null);
    setSelectedAccountId(null);
    setSelectedAccountDetail(null);
    setCopilotResult(null);
  };

  const loadDemo = useCallback(
    async (navigateToTab?: ScreenTab) => {
      setLoading(true);
      setError(null);
      resetSelectionState();
      try {
        const loaded = await loadDemoCase(role);
        await hydrateCase(
          loaded,
          "Operation Golden Hour (Canonical Demo)",
          "Canonical Sample Ledger",
          role,
          null
        );
        if (navigateToTab) setActiveTab(navigateToTab);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLoading(false);
      }
    },
    [role, hydrateCase]
  );

  const loadPreset = useCallback(
    async (
      presetId: string,
      navigateToTab?: ScreenTab
    ): Promise<CustomUploadResponse | null> => {
      setLoading(true);
      setError(null);
      resetSelectionState();
      try {
        const res = await loadPresetCase(presetId, role);
        await hydrateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
          role,
          res
        );
        if (navigateToTab) setActiveTab(navigateToTab);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [role, hydrateCase]
  );

  const uploadCase = useCallback(
    async (
      payload: CustomUploadRequest,
      navigateToTab?: ScreenTab
    ): Promise<CustomUploadResponse | null> => {
      setLoading(true);
      setError(null);
      resetSelectionState();
      try {
        const res = await uploadCustomCase(payload, role);
        await hydrateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
          role,
          res
        );
        if (navigateToTab) setActiveTab(navigateToTab);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [role, hydrateCase]
  );

  const generateCase = useCallback(
    async (payload: GenerateCaseRequest): Promise<PresetFilesResponse | null> => {
      setGenerating(true);
      setError(null);
      try {
        const bundle = await generateSyntheticCase(payload, role);
        setGeneratedBundle(bundle);
        if (payload.load_immediately && bundle.loaded_case) {
          resetSelectionState();
          await hydrateCase(
            {
              case_id: bundle.loaded_case.case_id,
              num_transactions: bundle.loaded_case.num_transactions,
              num_accounts: bundle.loaded_case.num_accounts,
            },
            bundle.loaded_case.case_name,
            bundle.loaded_case.source_summary,
            role,
            bundle.loaded_case
          );
        }
        return bundle;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setGenerating(false);
      }
    },
    [role, hydrateCase]
  );

  const fetchPresetFiles = useCallback(
    async (presetId: string): Promise<PresetFilesResponse | null> => {
      setError(null);
      try {
        return await getPresetFiles(presetId, role);
      } catch (err) {
        setError(extractApiError(err));
        return null;
      }
    },
    [role]
  );

  const resetCase = useCallback(async () => {
    await loadDemo();
  }, [loadDemo]);

  const selectAccount = useCallback(
    async (accountId: string | null) => {
      if (!accountId || !caseMeta) {
        setSelectedAccountId(null);
        setSelectedAccountDetail(null);
        return;
      }
      setSelectedAccountId(accountId);
      setAccountDetailLoading(true);
      setError(null);
      try {
        const detail = await getAccountDetail(caseMeta.case_id, accountId, role);
        setSelectedAccountDetail(detail);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setAccountDetailLoading(false);
      }
    },
    [caseMeta, role]
  );

  const updateDelayHours = useCallback(
    async (hours: number) => {
      setDelayHours(hours);
      if (!caseMeta) return;
      try {
        const res = await getWhatIf(caseMeta.case_id, hours, role);
        setWhatIf(res);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, role]
  );

  const executeCopilot = useCallback(
    async (query: string): Promise<CopilotQueryResponse | null> => {
      if (!caseMeta) return null;
      setCopilotLoading(true);
      setError(null);
      try {
        const res = await runCopilotQuery(caseMeta.case_id, query, role);
        setCopilotResult(res);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setCopilotLoading(false);
      }
    },
    [caseMeta, role]
  );

  const fetchLegalForAccount = useCallback(
    async (accountId: string) => {
      if (!caseMeta) return;
      setLegalLoading(true);
      setError(null);
      try {
        const res = await getLegalRag(caseMeta.case_id, role, { accountId });
        setLegalRag(res);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLegalLoading(false);
      }
    },
    [caseMeta, role]
  );

  const searchLegalQuery = useCallback(
    async (query: string) => {
      if (!caseMeta) return;
      setLegalLoading(true);
      setError(null);
      try {
        const res = await getLegalRag(caseMeta.case_id, role, { query });
        setLegalRag(res);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLegalLoading(false);
      }
    },
    [caseMeta, role]
  );

  const submitFreezeApproval = useCallback(
    async (
      accountId: string,
      investigator: string
    ): Promise<FreezeApprovalResponse | null> => {
      if (!caseMeta) return null;
      setApproving(true);
      setError(null);
      try {
        const approved = await approveFreeze(
          {
            case_id: caseMeta.case_id,
            account_id: accountId,
            investigator,
          },
          role
        );
        setLastApproval(approved);
        const [updatedFreeze, auditRes, agentsRes, evidenceRes] =
          await Promise.all([
            getFreezeList(caseMeta.case_id, role, holdAsOfDate || undefined),
            verifyAudit(role),
            getAgentsTrace(caseMeta.case_id, role),
            getEvidenceAudit(caseMeta.case_id, role),
          ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
        setAgentsTrace(agentsRes);
        setEvidenceAudit(evidenceRes);
        return approved;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setApproving(false);
      }
    },
    [caseMeta, role, holdAsOfDate]
  );

  const changeAttributionMethod = useCallback(
    async (method: AttributionMethod) => {
      setAttributionMethod(method);
      if (!caseMeta) return;
      setAttributionLoading(true);
      setAttributionError(null);
      const alt: AttributionMethod =
        method === "traced" ? "loss_pro_rata" : "traced";
      try {
        const [activeRes, altRes] = await Promise.all([
          getAttribution(caseMeta.case_id, method, role),
          getAttribution(caseMeta.case_id, alt, role),
        ]);
        setAttribution(activeRes);
        setComparisonAttribution(altRes);
      } catch (err) {
        setAttributionError(extractApiError(err));
      } finally {
        setAttributionLoading(false);
      }
    },
    [caseMeta, role]
  );

  const retryAttribution = useCallback(async () => {
    await changeAttributionMethod(attributionMethod);
  }, [changeAttributionMethod, attributionMethod]);

  const updateHoldAsOfDate = useCallback(
    async (asOf: string) => {
      setHoldAsOfDate(asOf);
      if (!caseMeta) return;
      try {
        const updatedFreeze = await getFreezeList(
          caseMeta.case_id,
          role,
          asOf || undefined
        );
        setFreezeList(updatedFreeze);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, role]
  );

  const extendHold = useCallback(
    async (accountId: string, extensionDays: number, actor: string) => {
      if (!caseMeta) return;
      setError(null);
      try {
        await extendCaseHold(
          caseMeta.case_id,
          accountId,
          extensionDays,
          actor,
          role,
          holdAsOfDate || undefined
        );
        const [updatedFreeze, auditRes, evidenceRes] = await Promise.all([
          getFreezeList(caseMeta.case_id, role, holdAsOfDate || undefined),
          verifyAudit(role),
          getEvidenceAudit(caseMeta.case_id, role),
        ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, role, holdAsOfDate]
  );

  const coverHoldLegal = useCallback(
    async (accountId: string, reference: string, actor: string) => {
      if (!caseMeta) return;
      setError(null);
      try {
        await coverHoldLegalDirection(
          caseMeta.case_id,
          accountId,
          reference,
          actor,
          role,
          holdAsOfDate || undefined
        );
        const [updatedFreeze, auditRes, evidenceRes] = await Promise.all([
          getFreezeList(caseMeta.case_id, role, holdAsOfDate || undefined),
          verifyAudit(role),
          getEvidenceAudit(caseMeta.case_id, role),
        ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, role, holdAsOfDate]
  );

  const requestAttributionReport = useCallback(
    async (
      victimId: string | null,
      actor: string
    ): Promise<AttributionReportResponse | null> => {
      if (!caseMeta) return null;
      try {
        const res = await generateAttributionReport(
          caseMeta.case_id,
          attributionMethod,
          victimId,
          actor,
          role
        );
        const [auditRes, evidenceRes] = await Promise.all([
          verifyAudit(role),
          getEvidenceAudit(caseMeta.case_id, role),
        ]);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      }
    },
    [caseMeta, attributionMethod, role]
  );

  const leakagePerMin = (() => {
    if (!freezeList || whatIfCurve.length === 0) return 0;
    const positivePoints = whatIfCurve.filter((pt) => pt.delay_hours > 0);
    if (positivePoints.length === 0) return 0;
    const horizon = positivePoints[positivePoints.length - 1];
    const normalized = normalizeWhatIfPoint(horizon, freezeList.total_recoverable);
    const totalMinutes = horizon.delay_hours * 60;
    return totalMinutes > 0
      ? Math.round(normalized.leakageLoss / totalMinutes)
      : 0;
  })();

  return {
    role,
    setRole,
    activeTab,
    setActiveTab,
    caseMeta,
    caseTitle,
    caseSourceSummary,
    caseLoadedAtMs,
    leakagePerMin,
    ingestionReport,
    presets,
    presetsLoading,
    refreshPresets,
    fetchPresetFiles,
    generatedBundle,
    generating,
    alerts,
    graph,
    freezeList,
    attribution,
    comparisonAttribution,
    attributionMethod,
    attributionLoading,
    attributionError,
    changeAttributionMethod,
    retryAttribution,
    requestAttributionReport,
    replay,
    whatIf,
    whatIfCurve,
    delayHours,
    updateDelayHours,
    auditStatus,
    agentsTrace,
    evidenceAudit,
    cryptoWatchlist,
    copilotResult,
    copilotLoading,
    executeCopilot,
    legalRag,
    legalLoading,
    fetchLegalForAccount,
    searchLegalQuery,
    selectedAccountId,
    selectedAccountDetail,
    accountDetailLoading,
    selectAccount,
    loading,
    approving,
    error,
    clearError,
    lastApproval,
    loadDemo,
    loadPreset,
    uploadCase,
    generateCase,
    resetCase,
    refreshAudit,
    submitFreezeApproval,
    holdAsOfDate,
    updateHoldAsOfDate,
    extendHold,
    coverHoldLegal,
  };
}
