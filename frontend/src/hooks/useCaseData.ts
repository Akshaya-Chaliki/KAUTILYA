import { useCallback, useEffect, useRef, useState } from "react";
import {
  approveFreeze,
  coverHoldLegalDirection,
  extendCaseHold,
  extractApiError,
  generateAttributionReport,
  generateSyntheticCase,
  getAccountDetail,
  getAgentsTrace,
  getAlerts,
  getAttribution,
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
  | "geomap"
  | "nexus"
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

export function useCaseData(
  serverRole: Role = "viewer",
  authenticated = false
): UseCaseDataResult {
  const role = normalizeRole(serverRole);
  const [activeTab, setActiveTab] = useState<ScreenTab>("ingest");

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

  const clearError = useCallback(() => setError(null), []);
  const caseMetaRef = useRef<CaseLoadResponse | null>(null);
  const holdAsOfRef = useRef<string>("");
  caseMetaRef.current = caseMeta;
  holdAsOfRef.current = holdAsOfDate;

  const refreshAudit = useCallback(async () => {
    if (!authenticated) return;
    try {
      const status = await verifyAudit();
      setAuditStatus(status);
      const activeCase = caseMetaRef.current;
      if (activeCase) {
        const [updatedFreeze, agentsRes, evidenceRes] = await Promise.all([
          getFreezeList(activeCase.case_id, holdAsOfRef.current || undefined),
          getAgentsTrace(activeCase.case_id),
          getEvidenceAudit(activeCase.case_id),
        ]);
        setFreezeList(updatedFreeze);
        setAgentsTrace(agentsRes);
        setEvidenceAudit(evidenceRes);
      }
    } catch (err) {
      setError(extractApiError(err));
    }
  }, [authenticated]);

  const refreshPresets = useCallback(async () => {
    if (!authenticated) return;
    setPresetsLoading(true);
    try {
      const res = await listPresets();
      setPresets(res.presets);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setPresetsLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) {
      setCaseMeta(null);
      setCaseTitle("No Case Loaded");
      setCaseSourceSummary("Standby");
      setCaseLoadedAtMs(null);
      setIngestionReport(null);
      setPresets([]);
      setGeneratedBundle(null);
      setAlerts(null);
      setGraph(null);
      setFreezeList(null);
      setAttribution(null);
      setComparisonAttribution(null);
      setReplay(null);
      setWhatIf(null);
      setWhatIfCurve([]);
      setAuditStatus(null);
      setAgentsTrace(null);
      setEvidenceAudit(null);
      setCryptoWatchlist(null);
      setCopilotResult(null);
      setLegalRag(null);
      setSelectedAccountId(null);
      setSelectedAccountDetail(null);
      setLastApproval(null);
      setError(null);
      return;
    }
    void refreshAudit();
    void refreshPresets();
  }, [authenticated, refreshAudit, refreshPresets]);

  const hydrateCase = useCallback(
    async (
      meta: CaseLoadResponse,
      title: string,
      sourceSummary: string,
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
        getAlerts(meta.case_id),
        getGraph(meta.case_id),
        getFreezeList(meta.case_id, holdAsOfDate || undefined),
        getAttribution(meta.case_id, attributionMethod),
        getAttribution(meta.case_id, altMethod),
        getReplay(meta.case_id),
        getWhatIf(meta.case_id, 0),
        getWhatIf(meta.case_id, 2),
        getWhatIf(meta.case_id, 4),
        getWhatIf(meta.case_id, 6),
        getWhatIf(meta.case_id, 8),
        verifyAudit(),
        getAgentsTrace(meta.case_id),
        getEvidenceAudit(meta.case_id),
        getCryptoWatchlist(meta.case_id),
      ]);

      const topAlertAccount = alertsRes.alerts[0]?.account_id;
      const legalRes = await getLegalRag(
        meta.case_id,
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
    [attributionMethod, holdAsOfDate]
  );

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
        const loaded = await loadDemoCase();
        await hydrateCase(
          loaded,
          "Operation Golden Hour (Canonical Demo)",
          "Canonical Sample Ledger",
          null
        );
        if (navigateToTab) setActiveTab(navigateToTab);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLoading(false);
      }
    },
    [hydrateCase]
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
        const res = await loadPresetCase(presetId);
        await hydrateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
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
    [hydrateCase]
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
        const res = await uploadCustomCase(payload);
        await hydrateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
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
    [hydrateCase]
  );

  const generateCase = useCallback(
    async (payload: GenerateCaseRequest): Promise<PresetFilesResponse | null> => {
      setGenerating(true);
      setError(null);
      try {
        const bundle = await generateSyntheticCase(payload);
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
    [hydrateCase]
  );

  const fetchPresetFiles = useCallback(
    async (presetId: string): Promise<PresetFilesResponse | null> => {
      setError(null);
      try {
        return await getPresetFiles(presetId);
      } catch (err) {
        setError(extractApiError(err));
        return null;
      }
    },
    []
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
        const detail = await getAccountDetail(caseMeta.case_id, accountId);
        setSelectedAccountDetail(detail);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setAccountDetailLoading(false);
      }
    },
    [caseMeta]
  );

  const updateDelayHours = useCallback(
    async (hours: number) => {
      setDelayHours(hours);
      if (!caseMeta) return;
      try {
        const res = await getWhatIf(caseMeta.case_id, hours);
        setWhatIf(res);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta]
  );

  const executeCopilot = useCallback(
    async (query: string): Promise<CopilotQueryResponse | null> => {
      if (!caseMeta) return null;
      setCopilotLoading(true);
      setError(null);
      try {
        const res = await runCopilotQuery(caseMeta.case_id, query);
        setCopilotResult(res);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      } finally {
        setCopilotLoading(false);
      }
    },
    [caseMeta]
  );

  const fetchLegalForAccount = useCallback(
    async (accountId: string) => {
      if (!caseMeta) return;
      setLegalLoading(true);
      setError(null);
      try {
        const res = await getLegalRag(caseMeta.case_id, { accountId });
        setLegalRag(res);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLegalLoading(false);
      }
    },
    [caseMeta]
  );

  const searchLegalQuery = useCallback(
    async (query: string) => {
      if (!caseMeta) return;
      setLegalLoading(true);
      setError(null);
      try {
        const res = await getLegalRag(caseMeta.case_id, { query });
        setLegalRag(res);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setLegalLoading(false);
      }
    },
    [caseMeta]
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
        const approved = await approveFreeze({
          case_id: caseMeta.case_id,
          account_id: accountId,
          investigator,
        });
        setLastApproval(approved);
        const [updatedFreeze, auditRes, agentsRes, evidenceRes] =
          await Promise.all([
            getFreezeList(caseMeta.case_id, holdAsOfDate || undefined),
            verifyAudit(),
            getAgentsTrace(caseMeta.case_id),
            getEvidenceAudit(caseMeta.case_id),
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
    [caseMeta, holdAsOfDate]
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
          getAttribution(caseMeta.case_id, method),
          getAttribution(caseMeta.case_id, alt),
        ]);
        setAttribution(activeRes);
        setComparisonAttribution(altRes);
      } catch (err) {
        setAttributionError(extractApiError(err));
      } finally {
        setAttributionLoading(false);
      }
    },
    [caseMeta]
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
          asOf || undefined
        );
        setFreezeList(updatedFreeze);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta]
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
          holdAsOfDate || undefined
        );
        const [updatedFreeze, auditRes, evidenceRes] = await Promise.all([
          getFreezeList(caseMeta.case_id, holdAsOfDate || undefined),
          verifyAudit(),
          getEvidenceAudit(caseMeta.case_id),
        ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, holdAsOfDate]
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
          holdAsOfDate || undefined
        );
        const [updatedFreeze, auditRes, evidenceRes] = await Promise.all([
          getFreezeList(caseMeta.case_id, holdAsOfDate || undefined),
          verifyAudit(),
          getEvidenceAudit(caseMeta.case_id),
        ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, holdAsOfDate]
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
          actor
        );
        const [auditRes, evidenceRes] = await Promise.all([
          verifyAudit(),
          getEvidenceAudit(caseMeta.case_id),
        ]);
        setAuditStatus(auditRes);
        setEvidenceAudit(evidenceRes);
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      }
    },
    [caseMeta, attributionMethod]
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
