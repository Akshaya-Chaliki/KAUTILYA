import { useCallback, useEffect, useState } from "react";
import {
  extractApiError,
  getAccountDetail,
  getAgentsTrace,
  getAlerts,
  getCryptoWatchlist,
  getEvidenceAudit,
  getFreezeList,
  getGraph,
  getLegalRag,
  getReplay,
  getWhatIf,
  loadDemoCase,
  runCopilotQuery,
  verifyAudit,
  approveFreeze,
} from "../api/client";
import type {
  AccountDetailResponse,
  AgentsTraceResponse,
  AlertsResponse,
  AuditVerifyResponse,
  CaseLoadResponse,
  CopilotQueryResponse,
  CryptoWatchlistResponse,
  EvidenceAuditResponse,
  FreezeApprovalResponse,
  FreezeListResponse,
  GraphResponse,
  LegalRagResponse,
  ReplayResponse,
  Role,
  WhatIfResponse,
} from "../api/types";
import { normalizeRole } from "../utils/rbac";

export type ScreenTab =
  | "alerts"
  | "graph"
  | "replay"
  | "freeze"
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
  alerts: AlertsResponse | null;
  graph: GraphResponse | null;
  freezeList: FreezeListResponse | null;
  replay: ReplayResponse | null;
  whatIf: WhatIfResponse | null;
  delayHours: number;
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
  loadDemo: () => Promise<void>;
  resetCase: () => Promise<void>;
  refreshAudit: () => Promise<void>;
  submitFreezeApproval: (
    accountId: string,
    investigator: string
  ) => Promise<FreezeApprovalResponse | null>;
}

export function useCaseData(initialRole: Role = "supervisor"): UseCaseDataResult {
  const [role, setRoleState] = useState<Role>(() => normalizeRole(initialRole));
  const [activeTab, setActiveTab] = useState<ScreenTab>("alerts");

  const [caseMeta, setCaseMeta] = useState<CaseLoadResponse | null>(null);
  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [freezeList, setFreezeList] = useState<FreezeListResponse | null>(null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIfResponse | null>(null);
  const [delayHours, setDelayHours] = useState<number>(0);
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

  useEffect(() => {
    void refreshAudit();
  }, [refreshAudit]);

  const loadDemo = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLastApproval(null);
    setSelectedAccountId(null);
    setSelectedAccountDetail(null);
    setCopilotResult(null);
    try {
      const loaded = await loadDemoCase(role);
      setCaseMeta(loaded);

      const [
        alertsRes,
        graphRes,
        freezeRes,
        replayRes,
        whatIfRes,
        auditRes,
        agentsRes,
        evidenceRes,
        cryptoRes,
        legalRes,
      ] = await Promise.all([
        getAlerts(loaded.case_id, role),
        getGraph(loaded.case_id, role),
        getFreezeList(loaded.case_id, role),
        getReplay(loaded.case_id, role),
        getWhatIf(loaded.case_id, 0, role),
        verifyAudit(role),
        getAgentsTrace(loaded.case_id, role),
        getEvidenceAudit(loaded.case_id, role),
        getCryptoWatchlist(loaded.case_id, role),
        getLegalRag(loaded.case_id, role, { accountId: "A1" }),
      ]);

      setAlerts(alertsRes);
      setGraph(graphRes);
      setFreezeList(freezeRes);
      setReplay(replayRes);
      setWhatIf(whatIfRes);
      setDelayHours(0);
      setAuditStatus(auditRes);
      setAgentsTrace(agentsRes);
      setEvidenceAudit(evidenceRes);
      setCryptoWatchlist(cryptoRes);
      setLegalRag(legalRes);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [role]);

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
            getFreezeList(caseMeta.case_id, role),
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
    [caseMeta, role]
  );

  return {
    role,
    setRole,
    activeTab,
    setActiveTab,
    caseMeta,
    alerts,
    graph,
    freezeList,
    replay,
    whatIf,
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
    resetCase,
    refreshAudit,
    submitFreezeApproval,
  };
}
