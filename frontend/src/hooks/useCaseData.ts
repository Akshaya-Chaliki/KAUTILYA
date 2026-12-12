import axios from "axios";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  coverHoldLegalDirection,
  extendCaseHold,
  extractApiError,
  fetchSupervisorStats,
  generateAttributionReport,
  generateSyntheticCase,
  getAccountDetail,
  getAgentsTrace,
  getAlerts,
  getAttribution,
  getCaseSummary,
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
  FreezeListResponse,
  GenerateCaseRequest,
  GraphResponse,
  LegalRagResponse,
  PresetFilesResponse,
  ReplayResponse,
  RiskPolicyResponse,
  Role,
  SupervisorStatsResponse,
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

export type PanelKey =
  | "alerts"
  | "graph"
  | "freeze"
  | "whatIf"
  | "refunds"
  | "replay"
  | "agents"
  | "evidence"
  | "crypto"
  | "legal"
  | "accountDetail";

export type ResourceStatus = "idle" | "loading" | "success" | "empty" | "error";

export interface PanelRequestState {
  status: ResourceStatus;
  error: string | null;
  cacheKey: string | null;
  updatedAtMs: number | null;
}

type RequestSlot =
  | PanelKey
  | "audit"
  | "whatIfDelay"
  | "copilot"
  | "presets"
  | "stats"
  | "caseLoad";

interface LegalFilter {
  accountId?: string;
  query?: string;
}

interface AttributionCacheEntry {
  active: AttributionResponse;
  comparison: AttributionResponse | null;
}

interface WhatIfCacheEntry {
  current: WhatIfResponse | null;
  curve: WhatIfResponse[];
}

interface EnsurePanelOptions {
  force?: boolean;
  caseId?: string;
  revision?: number;
  role?: Role;
  attributionMethodOverride?: AttributionMethod;
  holdAsOfOverride?: string;
  legalFilterOverride?: LegalFilter;
}

const WHAT_IF_DELAY_POINTS = [0, 2, 4, 6, 8] as const;
const MAX_CACHE_ENTRIES = 80;

const TAB_RESOURCES: Record<ScreenTab, readonly PanelKey[]> = {
  ingest: [],
  alerts: ["alerts", "graph", "freeze"],
  graph: ["graph"],
  geomap: ["graph", "alerts", "freeze", "replay", "crypto"],
  nexus: [],
  replay: ["replay", "graph"],
  freeze: ["freeze", "whatIf"],
  refunds: ["refunds", "replay"],
  agents: ["agents"],
  evidence: ["evidence"],
  crypto: ["crypto", "graph", "replay"],
  copilot: [],
  legal: ["legal", "alerts"],
  timeline: ["replay", "graph"],
};

const PRIMARY_PANEL_BY_TAB: Partial<Record<ScreenTab, PanelKey>> = {
  alerts: "alerts",
  graph: "graph",
  geomap: "graph",
  replay: "replay",
  freeze: "freeze",
  refunds: "refunds",
  agents: "agents",
  evidence: "evidence",
  crypto: "crypto",
  legal: "legal",
  timeline: "replay",
};

const AUDIT_DEPENDENT_PANELS: readonly PanelKey[] = [
  "agents",
  "evidence",
  "legal",
];

function idlePanel(): PanelRequestState {
  return { status: "idle", error: null, cacheKey: null, updatedAtMs: null };
}

function createInitialPanelStates(): Record<PanelKey, PanelRequestState> {
  return {
    alerts: idlePanel(),
    graph: idlePanel(),
    freeze: idlePanel(),
    whatIf: idlePanel(),
    refunds: idlePanel(),
    replay: idlePanel(),
    agents: idlePanel(),
    evidence: idlePanel(),
    crypto: idlePanel(),
    legal: idlePanel(),
    accountDetail: idlePanel(),
  };
}

function buildCacheKey(
  panel: PanelKey,
  caseId: string,
  revision: number,
  role: Role,
  filter = ""
): string {
  return `${panel}|${caseId}|r${revision}|${role}|${filter}`;
}

function isCanceledError(err: unknown): boolean {
  if (typeof axios.isCancel === "function" && axios.isCancel(err)) return true;
  if (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: unknown }).code === "ERR_CANCELED"
  ) {
    return true;
  }
  if (
    err instanceof Error &&
    (err.name === "AbortError" || err.name === "CanceledError")
  ) {
    return true;
  }
  return false;
}

export interface UseCaseDataResult {
  role: Role;
  activeTab: ScreenTab;
  setActiveTab: (tab: ScreenTab) => void;
  caseMeta: CaseLoadResponse | null;
  caseRevision: number;
  caseTitle: string;
  caseSourceSummary: string;
  caseLoadedAtMs: number | null;
  leakagePerMin: number;
  riskPolicy: RiskPolicyResponse | null;
  panelStates: Record<PanelKey, PanelRequestState>;
  retryPanel: (panel: PanelKey) => Promise<void>;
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
  accountDetailError: string | null;
  selectAccount: (accountId: string | null) => Promise<void>;
  retryAccountDetail: () => Promise<void>;
  loading: boolean;
  error: string | null;
  clearError: () => void;
  loadDemo: (navigateToTab?: ScreenTab) => Promise<void>;
  openCaseById: (caseId: string, navigateToTab?: ScreenTab) => Promise<void>;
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
  supervisorStats: SupervisorStatsResponse | null;
  refreshSupervisorStats: () => Promise<void>;
  holdAsOfDate: string;
  updateHoldAsOfDate: (asOf: string) => Promise<void>;
  extendHold: (
    accountId: string,
    extensionDays: number,
    actor: string
  ) => Promise<void>;
  coverHoldLegal: (
    accountId: string,
    reference: string,
    actor: string
  ) => Promise<void>;
}

export function useCaseData(
  serverRole: Role = "viewer",
  authenticated = false
): UseCaseDataResult {
  const role = normalizeRole(serverRole);
  const [activeTab, setActiveTabState] = useState<ScreenTab>("ingest");

  const [caseMeta, setCaseMeta] = useState<CaseLoadResponse | null>(null);
  const [caseRevision, setCaseRevision] = useState<number>(0);
  const [caseTitle, setCaseTitle] = useState<string>("No Case Loaded");
  const [caseSourceSummary, setCaseSourceSummary] = useState<string>("Standby");
  const [caseLoadedAtMs, setCaseLoadedAtMs] = useState<number | null>(null);
  const [ingestionReport, setIngestionReport] =
    useState<CustomUploadResponse | null>(null);

  const [panelStates, setPanelStates] = useState<
    Record<PanelKey, PanelRequestState>
  >(() => createInitialPanelStates());

  const [presets, setPresets] = useState<CasePresetSummary[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [generatedBundle, setGeneratedBundle] =
    useState<PresetFilesResponse | null>(null);
  const [generating, setGenerating] = useState(false);

  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [freezeList, setFreezeList] = useState<FreezeListResponse | null>(null);
  const [attribution, setAttribution] = useState<AttributionResponse | null>(
    null
  );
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
  const [auditStatus, setAuditStatus] = useState<AuditVerifyResponse | null>(
    null
  );
  const [supervisorStats, setSupervisorStats] =
    useState<SupervisorStatsResponse | null>(null);

  const [agentsTrace, setAgentsTrace] = useState<AgentsTraceResponse | null>(
    null
  );
  const [evidenceAudit, setEvidenceAudit] =
    useState<EvidenceAuditResponse | null>(null);
  const [cryptoWatchlist, setCryptoWatchlist] =
    useState<CryptoWatchlistResponse | null>(null);
  const [copilotResult, setCopilotResult] =
    useState<CopilotQueryResponse | null>(null);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [legalRag, setLegalRag] = useState<LegalRagResponse | null>(null);
  const [legalLoading, setLegalLoading] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null
  );
  const [selectedAccountDetail, setSelectedAccountDetail] =
    useState<AccountDetailResponse | null>(null);
  const [accountDetailLoading, setAccountDetailLoading] = useState(false);
  const [accountDetailError, setAccountDetailError] = useState<string | null>(
    null
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const authenticatedRef = useRef<boolean>(authenticated);
  const activeTabRef = useRef<ScreenTab>(activeTab);
  const caseMetaRef = useRef<CaseLoadResponse | null>(caseMeta);
  const caseRevisionRef = useRef<number>(caseRevision);
  const alertsRef = useRef<AlertsResponse | null>(alerts);
  const attributionMethodRef = useRef<AttributionMethod>(attributionMethod);
  const holdAsOfRef = useRef<string>(holdAsOfDate);
  const delayHoursRef = useRef<number>(delayHours);
  const legalFilterRef = useRef<LegalFilter>({});
  const selectedAccountIdRef = useRef<string | null>(selectedAccountId);
  const panelStatesRef = useRef<Record<PanelKey, PanelRequestState>>(panelStates);

  const hydrationGeneration = useRef<number>(0);
  const seqRef = useRef<Partial<Record<RequestSlot, number>>>({});
  const controllersRef = useRef<
    Partial<Record<RequestSlot, AbortController>>
  >({});
  const cacheRef = useRef<Map<string, unknown>>(new Map());

  authenticatedRef.current = authenticated;
  alertsRef.current = alerts;
  selectedAccountIdRef.current = selectedAccountId;

  const setActiveTab = useCallback((tab: ScreenTab) => {
    activeTabRef.current = tab;
    setActiveTabState(tab);
  }, []);

  const setPanelState = useCallback(
    (panel: PanelKey, next: PanelRequestState) => {
      panelStatesRef.current = { ...panelStatesRef.current, [panel]: next };
      setPanelStates(panelStatesRef.current);
    },
    []
  );

  const cacheSet = useCallback((key: string, value: unknown) => {
    const store = cacheRef.current;
    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= MAX_CACHE_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
    store.set(key, value);
  }, []);

  const abortSlot = useCallback((slot: RequestSlot) => {
    controllersRef.current[slot]?.abort();
    delete controllersRef.current[slot];
    seqRef.current[slot] = (seqRef.current[slot] ?? 0) + 1;
  }, []);

  const abortAllRequests = useCallback(() => {
    (Object.keys(controllersRef.current) as RequestSlot[]).forEach((slot) => {
      controllersRef.current[slot]?.abort();
    });
    controllersRef.current = {};
  }, []);

  const startTrackedRequest = useCallback((slot: RequestSlot) => {
    controllersRef.current[slot]?.abort();
    const controller = new AbortController();
    controllersRef.current[slot] = controller;
    const seq = (seqRef.current[slot] ?? 0) + 1;
    seqRef.current[slot] = seq;
    const generation = hydrationGeneration.current;
    const isLatestSeq = () =>
      hydrationGeneration.current === generation &&
      seqRef.current[slot] === seq;
    const isCurrent = () => !controller.signal.aborted && isLatestSeq();
    const release = () => {
      if (controllersRef.current[slot] === controller) {
        delete controllersRef.current[slot];
      }
    };
    return { controller, signal: controller.signal, isCurrent, isLatestSeq, release, generation };
  }, []);

  useEffect(() => {
    return () => {
      hydrationGeneration.current += 1;
      abortAllRequests();
    };
  }, [abortAllRequests]);

  const resetCasePanels = useCallback(() => {
    const initial = createInitialPanelStates();
    panelStatesRef.current = initial;
    setPanelStates(initial);
    cacheRef.current.clear();
    legalFilterRef.current = {};
    delayHoursRef.current = 0;
    selectedAccountIdRef.current = null;
    alertsRef.current = null;
    setAlerts(null);
    setGraph(null);
    setFreezeList(null);
    setAttribution(null);
    setComparisonAttribution(null);
    setAttributionLoading(false);
    setAttributionError(null);
    setReplay(null);
    setWhatIf(null);
    setWhatIfCurve([]);
    setDelayHours(0);
    setAgentsTrace(null);
    setEvidenceAudit(null);
    setCryptoWatchlist(null);
    setCopilotResult(null);
    setCopilotLoading(false);
    setLegalRag(null);
    setLegalLoading(false);
    setSelectedAccountId(null);
    setSelectedAccountDetail(null);
    setAccountDetailLoading(false);
    setAccountDetailError(null);
  }, []);

  const bumpCaseRevision = useCallback((): number => {
    const next = caseRevisionRef.current + 1;
    caseRevisionRef.current = next;
    setCaseRevision(next);
    return next;
  }, []);

  const applyCachedPanel = useCallback(
    (panel: PanelKey, key: string, cached: unknown) => {
      const now = Date.now();
      let status: ResourceStatus = "success";

      switch (panel) {
        case "alerts": {
          const val = cached as AlertsResponse;
          alertsRef.current = val;
          setAlerts(val);
          status = val.alerts.length === 0 ? "empty" : "success";
          break;
        }
        case "graph": {
          const val = cached as GraphResponse;
          setGraph(val);
          status = val.nodes.length === 0 ? "empty" : "success";
          break;
        }
        case "freeze": {
          const val = cached as FreezeListResponse;
          setFreezeList(val);
          status = val.freeze_list.length === 0 ? "empty" : "success";
          break;
        }
        case "whatIf": {
          const val = cached as WhatIfCacheEntry;
          setWhatIf(val.current);
          setWhatIfCurve(val.curve);
          status = !val.current && val.curve.length === 0 ? "empty" : "success";
          break;
        }
        case "refunds": {
          const val = cached as AttributionCacheEntry;
          setAttribution(val.active);
          setComparisonAttribution(val.comparison);
          setAttributionError(null);
          status = val.active.victims.length === 0 ? "empty" : "success";
          break;
        }
        case "replay": {
          const val = cached as ReplayResponse;
          setReplay(val);
          status = val.steps.length === 0 ? "empty" : "success";
          break;
        }
        case "agents": {
          const val = cached as AgentsTraceResponse;
          setAgentsTrace(val);
          status = val.agents.length === 0 ? "empty" : "success";
          break;
        }
        case "evidence": {
          const val = cached as EvidenceAuditResponse;
          setEvidenceAudit(val);
          status =
            val.blocks.length === 0 && val.merkle_leaf_count === 0
              ? "empty"
              : "success";
          break;
        }
        case "crypto": {
          const val = cached as CryptoWatchlistResponse;
          setCryptoWatchlist(val);
          status = val.matches.length === 0 ? "empty" : "success";
          break;
        }
        case "legal": {
          const val = cached as LegalRagResponse;
          setLegalRag(val);
          status = val.citations.length === 0 ? "empty" : "success";
          break;
        }
        case "accountDetail": {
          const val = cached as AccountDetailResponse;
          setSelectedAccountDetail(val);
          setAccountDetailError(null);
          status = "success";
          break;
        }
      }

      setPanelState(panel, {
        status,
        error: null,
        cacheKey: key,
        updatedAtMs: now,
      });
    },
    [setPanelState]
  );

  const ensurePanel = useCallback(
    async (panel: PanelKey, opts?: EnsurePanelOptions) => {
      if (!authenticatedRef.current) return;
      const targetCaseId = opts?.caseId ?? caseMetaRef.current?.case_id;
      if (!targetCaseId) return;

      const rev = opts?.revision ?? caseRevisionRef.current;
      const activeRole = opts?.role ?? role;
      const activeMethod =
        opts?.attributionMethodOverride ?? attributionMethodRef.current;
      const activeAsOf = opts?.holdAsOfOverride ?? holdAsOfRef.current;
      const explicitLegal = opts?.legalFilterOverride ?? legalFilterRef.current;
      const resolvedLegal: LegalFilter =
        explicitLegal.query || explicitLegal.accountId
          ? explicitLegal
          : alertsRef.current?.alerts[0]?.account_id
            ? { accountId: alertsRef.current.alerts[0].account_id }
            : {};

      let filter = "";
      if (panel === "freeze") {
        filter = `asOf=${activeAsOf}`;
      } else if (panel === "refunds") {
        filter = `method=${activeMethod}`;
      } else if (panel === "legal") {
        filter = resolvedLegal.query
          ? `q=${resolvedLegal.query}`
          : resolvedLegal.accountId
            ? `a=${resolvedLegal.accountId}`
            : "default";
      } else if (panel === "accountDetail") {
        const acct = selectedAccountIdRef.current;
        if (!acct) return;
        filter = `account=${acct}`;
      }

      const key = buildCacheKey(panel, targetCaseId, rev, activeRole, filter);
      const current = panelStatesRef.current[panel];

      if (
        !opts?.force &&
        current.cacheKey === key &&
        (current.status === "loading" ||
          current.status === "success" ||
          current.status === "empty" ||
          current.status === "error")
      ) {
        return;
      }

      if (!opts?.force && cacheRef.current.has(key)) {
        abortSlot(panel);
        if (panel === "refunds") setAttributionLoading(false);
        if (panel === "legal") setLegalLoading(false);
        if (panel === "accountDetail") setAccountDetailLoading(false);
        applyCachedPanel(panel, key, cacheRef.current.get(key));
        return;
      }

      const { signal, isCurrent, isLatestSeq, release } =
        startTrackedRequest(panel);
      setPanelState(panel, {
        status: "loading",
        error: null,
        cacheKey: key,
        updatedAtMs: current.cacheKey === key ? current.updatedAtMs : null,
      });
      if (panel === "refunds") {
        setAttributionLoading(true);
        setAttributionError(null);
      } else if (panel === "legal") {
        setLegalLoading(true);
      } else if (panel === "accountDetail") {
        setAccountDetailLoading(true);
        setAccountDetailError(null);
      }

      try {
        switch (panel) {
          case "alerts": {
            const data = await getAlerts(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("alerts", key, data);
            break;
          }
          case "graph": {
            const data = await getGraph(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("graph", key, data);
            break;
          }
          case "freeze": {
            const data = await getFreezeList(
              targetCaseId,
              activeAsOf || undefined,
              { signal }
            );
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("freeze", key, data);
            break;
          }
          case "whatIf": {
            const settled = await Promise.allSettled(
              WHAT_IF_DELAY_POINTS.map((h) =>
                getWhatIf(targetCaseId, h, undefined, { signal })
              )
            );
            if (!isCurrent()) return;
            const curve = settled
              .filter(
                (r): r is PromiseFulfilledResult<WhatIfResponse> =>
                  r.status === "fulfilled"
              )
              .map((r) => r.value);
            if (curve.length === 0) {
              const firstReject = settled.find(
                (r): r is PromiseRejectedResult => r.status === "rejected"
              );
              throw firstReject?.reason ?? new Error("Failed to load delay simulation");
            }
            const activePt =
              curve.find((pt) => pt.delay_hours === delayHoursRef.current) ??
              curve[0] ??
              null;
            const entry: WhatIfCacheEntry = { current: activePt, curve };
            cacheSet(key, entry);
            applyCachedPanel("whatIf", key, entry);
            break;
          }
          case "refunds": {
            const altMethod: AttributionMethod =
              activeMethod === "traced" ? "loss_pro_rata" : "traced";
            const [primaryRes, altRes] = await Promise.allSettled([
              getAttribution(targetCaseId, activeMethod, { signal }),
              getAttribution(targetCaseId, altMethod, { signal }),
            ]);
            if (!isCurrent()) return;
            if (primaryRes.status === "rejected") {
              throw primaryRes.reason;
            }
            const entry: AttributionCacheEntry = {
              active: primaryRes.value,
              comparison: altRes.status === "fulfilled" ? altRes.value : null,
            };
            cacheSet(key, entry);
            applyCachedPanel("refunds", key, entry);
            break;
          }
          case "replay": {
            const data = await getReplay(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("replay", key, data);
            break;
          }
          case "agents": {
            const data = await getAgentsTrace(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("agents", key, data);
            break;
          }
          case "evidence": {
            const data = await getEvidenceAudit(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("evidence", key, data);
            break;
          }
          case "crypto": {
            const data = await getCryptoWatchlist(targetCaseId, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("crypto", key, data);
            break;
          }
          case "legal": {
            const data = await getLegalRag(targetCaseId, {
              ...resolvedLegal,
              signal,
            });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("legal", key, data);
            break;
          }
          case "accountDetail": {
            const acct = selectedAccountIdRef.current;
            if (!acct) return;
            const data = await getAccountDetail(targetCaseId, acct, { signal });
            if (!isCurrent()) return;
            cacheSet(key, data);
            applyCachedPanel("accountDetail", key, data);
            break;
          }
        }
      } catch (err) {
        if (!isCurrent() || isCanceledError(err)) return;
        const message = extractApiError(err);
        setPanelState(panel, {
          status: "error",
          error: message,
          cacheKey: key,
          updatedAtMs: Date.now(),
        });
        if (panel === "refunds") {
          setAttributionError(message);
        } else if (panel === "accountDetail") {
          setAccountDetailError(message);
        }
      } finally {
        release();
        if (isLatestSeq()) {
          if (panel === "refunds") setAttributionLoading(false);
          if (panel === "legal") setLegalLoading(false);
          if (panel === "accountDetail") setAccountDetailLoading(false);
        }
      }
    },
    [abortSlot, applyCachedPanel, cacheSet, role, setPanelState, startTrackedRequest]
  );

  const ensureTabPanels = useCallback(
    async (tab: ScreenTab, opts?: EnsurePanelOptions) => {
      const resources = TAB_RESOURCES[tab];
      if (resources.length === 0) return;
      const primary = PRIMARY_PANEL_BY_TAB[tab];
      let primaryPromise: Promise<void> | null = null;
      for (const panel of resources) {
        const p = ensurePanel(panel, opts);
        if (panel === primary) {
          primaryPromise = p;
        }
      }
      if (primaryPromise) {
        await primaryPromise;
      }
    },
    [ensurePanel]
  );

  const retryPanel = useCallback(
    async (panel: PanelKey) => {
      await ensurePanel(panel, { force: true });
    },
    [ensurePanel]
  );

  const refreshSupervisorStats = useCallback(async () => {
    if (!authenticatedRef.current) return;
    const { signal, isCurrent, release } = startTrackedRequest("stats");
    try {
      const stats = await fetchSupervisorStats({ signal });
      if (isCurrent()) {
        setSupervisorStats(stats);
      }
    } catch {
      /* Ignore transient telemetry failures or isolated unit-test environments */
    } finally {
      release();
    }
  }, [startTrackedRequest]);

  const runRefreshAudit = useCallback(
    async (includeStats: boolean) => {
      if (!authenticatedRef.current) return;
      const activeCase = caseMetaRef.current;
      const { signal, isCurrent, release } = startTrackedRequest("audit");

      const auditPromise = verifyAudit({ signal });
      let panelRefreshPromise: Promise<unknown> | null = null;

      if (activeCase) {
        const nextRev = bumpCaseRevision();
        const toRefresh = new Set<PanelKey>(["freeze"]);
        for (const p of TAB_RESOURCES[activeTabRef.current]) {
          toRefresh.add(p);
        }
        for (const p of AUDIT_DEPENDENT_PANELS) {
          const st = panelStatesRef.current[p].status;
          if (st === "success" || st === "empty") {
            toRefresh.add(p);
          }
        }
        panelRefreshPromise = Promise.allSettled(
          Array.from(toRefresh).map((panel) =>
            ensurePanel(panel, {
              force: true,
              caseId: activeCase.case_id,
              revision: nextRev,
            })
          )
        );
      }

      try {
        const status = await auditPromise;
        if (isCurrent()) {
          setAuditStatus(status);
        }
      } catch (err) {
        if (isCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
      } finally {
        release();
      }

      if (panelRefreshPromise) {
        await panelRefreshPromise;
      }
      if (includeStats && authenticatedRef.current) {
        await refreshSupervisorStats();
      }
    },
    [bumpCaseRevision, ensurePanel, refreshSupervisorStats, startTrackedRequest]
  );

  const refreshAudit = useCallback(async () => {
    await runRefreshAudit(true);
  }, [runRefreshAudit]);

  const refreshPresets = useCallback(async () => {
    if (!authenticatedRef.current) return;
    const { signal, isCurrent, isLatestSeq, release } =
      startTrackedRequest("presets");
    setPresetsLoading(true);
    try {
      const res = await listPresets({ signal });
      if (isCurrent()) {
        setPresets(res.presets);
      }
    } catch (err) {
      if (isCurrent() && !isCanceledError(err)) {
        setError(extractApiError(err));
      }
    } finally {
      release();
      if (isLatestSeq()) {
        setPresetsLoading(false);
      }
    }
  }, [startTrackedRequest]);

  useEffect(() => {
    if (!authenticated) {
      hydrationGeneration.current += 1;
      abortAllRequests();
      caseMetaRef.current = null;
      caseRevisionRef.current = 0;
      setCaseMeta(null);
      setCaseRevision(0);
      setCaseTitle("No Case Loaded");
      setCaseSourceSummary("Standby");
      setCaseLoadedAtMs(null);
      setIngestionReport(null);
      setPresets([]);
      setPresetsLoading(false);
      setGeneratedBundle(null);
      setGenerating(false);
      setAuditStatus(null);
      setSupervisorStats(null);
      setLoading(false);
      setError(null);
      resetCasePanels();
      return;
    }
    void runRefreshAudit(false);
    void refreshPresets();
    void refreshSupervisorStats();
  }, [
    authenticated,
    abortAllRequests,
    refreshPresets,
    refreshSupervisorStats,
    resetCasePanels,
    runRefreshAudit,
  ]);

  useEffect(() => {
    if (!authenticated || !caseMeta) return;
    void ensureTabPanels(activeTab, {
      caseId: caseMeta.case_id,
      revision: caseRevision,
      role,
    });
  }, [authenticated, caseMeta, caseRevision, activeTab, role, ensureTabPanels]);

  const beginCaseLoad = useCallback(() => {
    hydrationGeneration.current += 1;
    abortAllRequests();
    const controller = new AbortController();
    controllersRef.current.caseLoad = controller;
    const loadGen = hydrationGeneration.current;
    const isLoadCurrent = () =>
      !controller.signal.aborted && hydrationGeneration.current === loadGen;
    const releaseLoad = () => {
      if (controllersRef.current.caseLoad === controller) {
        delete controllersRef.current.caseLoad;
      }
    };
    return { signal: controller.signal, loadGen, isLoadCurrent, releaseLoad };
  }, [abortAllRequests]);

  const activateCase = useCallback(
    async (
      meta: CaseLoadResponse,
      title: string,
      sourceSummary: string,
      report: CustomUploadResponse | null,
      navigateToTab?: ScreenTab,
      preloadedGraph?: GraphResponse
    ) => {
      const targetTab = navigateToTab ?? activeTabRef.current;
      resetCasePanels();
      caseRevisionRef.current = 0;
      setCaseRevision(0);
      caseMetaRef.current = meta;
      setCaseMeta(meta);
      setCaseTitle(title);
      setCaseSourceSummary(sourceSummary);
      setCaseLoadedAtMs(Date.now());
      setIngestionReport(report);

      if (preloadedGraph) {
        const graphKey = buildCacheKey("graph", meta.case_id, 0, role, "");
        cacheSet(graphKey, preloadedGraph);
        applyCachedPanel("graph", graphKey, preloadedGraph);
      }

      if (navigateToTab) {
        activeTabRef.current = navigateToTab;
        setActiveTabState(navigateToTab);
      }

      await ensureTabPanels(targetTab, {
        caseId: meta.case_id,
        revision: 0,
        role,
      });
    },
    [applyCachedPanel, cacheSet, ensureTabPanels, resetCasePanels, role]
  );

  const loadDemo = useCallback(
    async (navigateToTab?: ScreenTab) => {
      const { signal, loadGen, isLoadCurrent, releaseLoad } = beginCaseLoad();
      setLoading(true);
      setError(null);
      try {
        const loaded = await loadDemoCase({ signal });
        if (!isLoadCurrent()) return;
        await activateCase(
          loaded,
          "Operation Golden Hour (Canonical Demo)",
          "Canonical Sample Ledger",
          null,
          navigateToTab
        );
        if (isLoadCurrent()) {
          void refreshSupervisorStats();
        }
      } catch (err) {
        if (isLoadCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
      } finally {
        releaseLoad();
        if (hydrationGeneration.current === loadGen) {
          setLoading(false);
        }
      }
    },
    [activateCase, beginCaseLoad, refreshSupervisorStats]
  );

  const openCaseById = useCallback(
    async (targetCaseId: string, navigateToTab?: ScreenTab) => {
      const { signal, loadGen, isLoadCurrent, releaseLoad } = beginCaseLoad();
      setLoading(true);
      setError(null);
      try {
        let meta: CaseLoadResponse;
        let preloadedGraph: GraphResponse | undefined;
        try {
          meta = await getCaseSummary(targetCaseId, { signal });
        } catch (summaryErr) {
          if (isCanceledError(summaryErr) || !isLoadCurrent()) return;
          const graphRes = await getGraph(targetCaseId, { signal });
          if (!isLoadCurrent()) return;
          preloadedGraph = graphRes;
          meta = {
            case_id: targetCaseId,
            num_transactions: graphRes.edges.length,
            num_accounts: graphRes.nodes.length,
          };
        }
        if (!isLoadCurrent()) return;
        const isCanonicalShape =
          meta.num_accounts === 13 && meta.num_transactions === 14;
        await activateCase(
          meta,
          isCanonicalShape
            ? "Operation Golden Hour (Canonical Demo)"
            : `Case ${targetCaseId.slice(0, 8)}`,
          "Synchronized Case Ledger",
          null,
          navigateToTab,
          preloadedGraph
        );
        if (isLoadCurrent()) {
          void refreshSupervisorStats();
        }
      } catch (err) {
        if (isLoadCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
      } finally {
        releaseLoad();
        if (hydrationGeneration.current === loadGen) {
          setLoading(false);
        }
      }
    },
    [activateCase, beginCaseLoad, refreshSupervisorStats]
  );

  const loadPreset = useCallback(
    async (
      presetId: string,
      navigateToTab?: ScreenTab
    ): Promise<CustomUploadResponse | null> => {
      const { signal, loadGen, isLoadCurrent, releaseLoad } = beginCaseLoad();
      setLoading(true);
      setError(null);
      try {
        const res = await loadPresetCase(presetId, { signal });
        if (!isLoadCurrent()) return null;
        await activateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
          res,
          navigateToTab
        );
        if (isLoadCurrent()) {
          void refreshSupervisorStats();
        }
        return res;
      } catch (err) {
        if (isLoadCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
        return null;
      } finally {
        releaseLoad();
        if (hydrationGeneration.current === loadGen) {
          setLoading(false);
        }
      }
    },
    [activateCase, beginCaseLoad, refreshSupervisorStats]
  );

  const uploadCase = useCallback(
    async (
      payload: CustomUploadRequest,
      navigateToTab?: ScreenTab
    ): Promise<CustomUploadResponse | null> => {
      const { signal, loadGen, isLoadCurrent, releaseLoad } = beginCaseLoad();
      setLoading(true);
      setError(null);
      try {
        const res = await uploadCustomCase(payload, { signal });
        if (!isLoadCurrent()) return null;
        await activateCase(
          {
            case_id: res.case_id,
            num_transactions: res.num_transactions,
            num_accounts: res.num_accounts,
          },
          res.case_name,
          res.source_summary,
          res,
          navigateToTab
        );
        if (isLoadCurrent()) {
          void refreshSupervisorStats();
        }
        return res;
      } catch (err) {
        if (isLoadCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
        return null;
      } finally {
        releaseLoad();
        if (hydrationGeneration.current === loadGen) {
          setLoading(false);
        }
      }
    },
    [activateCase, beginCaseLoad, refreshSupervisorStats]
  );

  const generateCase = useCallback(
    async (
      payload: GenerateCaseRequest
    ): Promise<PresetFilesResponse | null> => {
      setGenerating(true);
      setError(null);
      const genAtStart = hydrationGeneration.current;
      try {
        const bundle = await generateSyntheticCase(payload);
        if (!authenticatedRef.current) return null;
        setGeneratedBundle(bundle);
        if (
          payload.load_immediately &&
          bundle.loaded_case &&
          hydrationGeneration.current === genAtStart
        ) {
          hydrationGeneration.current += 1;
          abortAllRequests();
          await activateCase(
            {
              case_id: bundle.loaded_case.case_id,
              num_transactions: bundle.loaded_case.num_transactions,
              num_accounts: bundle.loaded_case.num_accounts,
            },
            bundle.loaded_case.case_name,
            bundle.loaded_case.source_summary,
            bundle.loaded_case
          );
          void refreshSupervisorStats();
        }
        return bundle;
      } catch (err) {
        if (!isCanceledError(err)) {
          setError(extractApiError(err));
        }
        return null;
      } finally {
        setGenerating(false);
      }
    },
    [abortAllRequests, activateCase, refreshSupervisorStats]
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
      if (!accountId || !caseMetaRef.current) {
        abortSlot("accountDetail");
        selectedAccountIdRef.current = null;
        setSelectedAccountId(null);
        setSelectedAccountDetail(null);
        setAccountDetailError(null);
        setAccountDetailLoading(false);
        setPanelState("accountDetail", idlePanel());
        return;
      }
      selectedAccountIdRef.current = accountId;
      setSelectedAccountId(accountId);
      await ensurePanel("accountDetail");
    },
    [abortSlot, ensurePanel, setPanelState]
  );

  const retryAccountDetail = useCallback(async () => {
    if (!selectedAccountIdRef.current) return;
    await ensurePanel("accountDetail", { force: true });
  }, [ensurePanel]);

  const updateDelayHours = useCallback(
    async (hours: number) => {
      delayHoursRef.current = hours;
      setDelayHours(hours);
      const activeCase = caseMetaRef.current;
      if (!activeCase) return;
      const { signal, isCurrent, release } =
        startTrackedRequest("whatIfDelay");
      try {
        const res = await getWhatIf(activeCase.case_id, hours, undefined, {
          signal,
        });
        if (isCurrent()) {
          setWhatIf(res);
        }
      } catch (err) {
        if (isCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
      } finally {
        release();
      }
    },
    [startTrackedRequest]
  );

  const executeCopilot = useCallback(
    async (query: string): Promise<CopilotQueryResponse | null> => {
      const activeCase = caseMetaRef.current;
      if (!activeCase) return null;
      const { signal, isCurrent, isLatestSeq, release } =
        startTrackedRequest("copilot");
      setCopilotLoading(true);
      setError(null);
      try {
        const res = await runCopilotQuery(activeCase.case_id, query, {
          signal,
        });
        if (!isCurrent()) return null;
        setCopilotResult(res);
        return res;
      } catch (err) {
        if (isCurrent() && !isCanceledError(err)) {
          setError(extractApiError(err));
        }
        return null;
      } finally {
        release();
        if (isLatestSeq()) {
          setCopilotLoading(false);
        }
      }
    },
    [startTrackedRequest]
  );

  const fetchLegalForAccount = useCallback(
    async (accountId: string) => {
      const nextFilter: LegalFilter = { accountId };
      legalFilterRef.current = nextFilter;
      if (!caseMetaRef.current) return;
      await ensurePanel("legal", { legalFilterOverride: nextFilter });
    },
    [ensurePanel]
  );

  const searchLegalQuery = useCallback(
    async (query: string) => {
      const nextFilter: LegalFilter = { query };
      legalFilterRef.current = nextFilter;
      if (!caseMetaRef.current) return;
      await ensurePanel("legal", { legalFilterOverride: nextFilter });
    },
    [ensurePanel]
  );

  const changeAttributionMethod = useCallback(
    async (method: AttributionMethod) => {
      attributionMethodRef.current = method;
      setAttributionMethod(method);
      if (!caseMetaRef.current) return;
      await ensurePanel("refunds", { attributionMethodOverride: method });
    },
    [ensurePanel]
  );

  const retryAttribution = useCallback(async () => {
    await ensurePanel("refunds", {
      force: true,
      attributionMethodOverride: attributionMethodRef.current,
    });
  }, [ensurePanel]);

  const updateHoldAsOfDate = useCallback(
    async (asOf: string) => {
      holdAsOfRef.current = asOf;
      setHoldAsOfDate(asOf);
      if (!caseMetaRef.current) return;
      await ensurePanel("freeze", { holdAsOfOverride: asOf });
    },
    [ensurePanel]
  );

  const extendHold = useCallback(
    async (accountId: string, extensionDays: number, actor: string) => {
      const activeCase = caseMetaRef.current;
      if (!activeCase) return;
      setError(null);
      try {
        await extendCaseHold(
          activeCase.case_id,
          accountId,
          extensionDays,
          actor,
          holdAsOfRef.current || undefined
        );
        if (caseMetaRef.current?.case_id !== activeCase.case_id) return;
        const nextRev = bumpCaseRevision();
        const tasks: Promise<unknown>[] = [
          verifyAudit()
            .then((st) => {
              if (caseMetaRef.current?.case_id === activeCase.case_id) {
                setAuditStatus(st);
              }
            })
            .catch(() => { }),
          ensurePanel("freeze", {
            force: true,
            caseId: activeCase.case_id,
            revision: nextRev,
          }),
        ];
        if (
          activeTabRef.current === "evidence" ||
          panelStatesRef.current.evidence.status === "success"
        ) {
          tasks.push(
            ensurePanel("evidence", {
              force: true,
              caseId: activeCase.case_id,
              revision: nextRev,
            })
          );
        }
        await Promise.allSettled(tasks);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [bumpCaseRevision, ensurePanel]
  );

  const coverHoldLegal = useCallback(
    async (accountId: string, reference: string, actor: string) => {
      const activeCase = caseMetaRef.current;
      if (!activeCase) return;
      setError(null);
      try {
        await coverHoldLegalDirection(
          activeCase.case_id,
          accountId,
          reference,
          actor,
          holdAsOfRef.current || undefined
        );
        if (caseMetaRef.current?.case_id !== activeCase.case_id) return;
        const nextRev = bumpCaseRevision();
        const tasks: Promise<unknown>[] = [
          verifyAudit()
            .then((st) => {
              if (caseMetaRef.current?.case_id === activeCase.case_id) {
                setAuditStatus(st);
              }
            })
            .catch(() => { }),
          ensurePanel("freeze", {
            force: true,
            caseId: activeCase.case_id,
            revision: nextRev,
          }),
        ];
        if (
          activeTabRef.current === "evidence" ||
          panelStatesRef.current.evidence.status === "success"
        ) {
          tasks.push(
            ensurePanel("evidence", {
              force: true,
              caseId: activeCase.case_id,
              revision: nextRev,
            })
          );
        }
        await Promise.allSettled(tasks);
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [bumpCaseRevision, ensurePanel]
  );

  const requestAttributionReport = useCallback(
    async (
      victimId: string | null,
      actor: string
    ): Promise<AttributionReportResponse | null> => {
      const activeCase = caseMetaRef.current;
      if (!activeCase) return null;
      try {
        const res = await generateAttributionReport(
          activeCase.case_id,
          attributionMethodRef.current,
          victimId,
          actor
        );
        if (caseMetaRef.current?.case_id === activeCase.case_id) {
          const nextRev = bumpCaseRevision();
          const tasks: Promise<unknown>[] = [
            verifyAudit()
              .then((st) => {
                if (caseMetaRef.current?.case_id === activeCase.case_id) {
                  setAuditStatus(st);
                }
              })
              .catch(() => { }),
          ];
          if (
            activeTabRef.current === "evidence" ||
            panelStatesRef.current.evidence.status === "success"
          ) {
            tasks.push(
              ensurePanel("evidence", {
                force: true,
                caseId: activeCase.case_id,
                revision: nextRev,
              })
            );
          }
          await Promise.allSettled(tasks);
        }
        return res;
      } catch (err) {
        setError(extractApiError(err));
        return null;
      }
    },
    [bumpCaseRevision, ensurePanel]
  );

  const riskPolicy = useMemo<RiskPolicyResponse | null>(
    () =>
      alerts?.risk_policy ??
      graph?.risk_policy ??
      freezeList?.risk_policy ??
      null,
    [alerts, graph, freezeList]
  );

  const leakagePerMin = (() => {
    if (!freezeList || whatIfCurve.length === 0) return 0;
    const positivePoints = whatIfCurve.filter((pt) => pt.delay_hours > 0);
    if (positivePoints.length === 0) return 0;
    const horizon = positivePoints[positivePoints.length - 1];
    const normalized = normalizeWhatIfPoint(
      horizon,
      freezeList.total_recoverable
    );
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
    caseRevision,
    caseTitle,
    caseSourceSummary,
    caseLoadedAtMs,
    leakagePerMin,
    riskPolicy,
    panelStates,
    retryPanel,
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
    accountDetailError,
    selectAccount,
    retryAccountDetail,
    loading,
    error,
    clearError,
    loadDemo,
    openCaseById,
    loadPreset,
    uploadCase,
    generateCase,
    resetCase,
    refreshAudit,
    supervisorStats,
    refreshSupervisorStats,
    holdAsOfDate,
    updateHoldAsOfDate,
    extendHold,
    coverHoldLegal,
  };
}
