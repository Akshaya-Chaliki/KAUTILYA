import { useCallback, useEffect, useState } from "react";
import {
  approveFreeze,
  extractApiError,
  getAccountDetail,
  getAlerts,
  getFreezeList,
  getGraph,
  getReplay,
  getWhatIf,
  loadDemoCase,
  verifyAudit,
} from "../api/client";
import type {
  AccountDetailResponse,
  AlertsResponse,
  AuditVerifyResponse,
  CaseLoadResponse,
  FreezeApprovalResponse,
  FreezeListResponse,
  GraphResponse,
  ReplayResponse,
  Role,
  WhatIfResponse,
} from "../api/types";
import { normalizeRole } from "../utils/rbac";

export type ScreenTab = "alerts" | "graph" | "replay" | "freeze";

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
    try {
      const loaded = await loadDemoCase(role);
      setCaseMeta(loaded);

      const [alertsRes, graphRes, freezeRes, replayRes, whatIfRes, auditRes] =
        await Promise.all([
          getAlerts(loaded.case_id, role),
          getGraph(loaded.case_id, role),
          getFreezeList(loaded.case_id, role),
          getReplay(loaded.case_id, role),
          getWhatIf(loaded.case_id, 0, role),
          verifyAudit(role),
        ]);

      setAlerts(alertsRes);
      setGraph(graphRes);
      setFreezeList(freezeRes);
      setReplay(replayRes);
      setWhatIf(whatIfRes);
      setDelayHours(0);
      setAuditStatus(auditRes);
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
      if (!caseMeta) {
        return;
      }
      try {
        const res = await getWhatIf(caseMeta.case_id, hours, role);
        setWhatIf(res);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [caseMeta, role]
  );

  const submitFreezeApproval = useCallback(
    async (
      accountId: string,
      investigator: string
    ): Promise<FreezeApprovalResponse | null> => {
      if (!caseMeta) {
        return null;
      }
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
        const [updatedFreeze, auditRes] = await Promise.all([
          getFreezeList(caseMeta.case_id, role),
          verifyAudit(role),
        ]);
        setFreezeList(updatedFreeze);
        setAuditStatus(auditRes);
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
