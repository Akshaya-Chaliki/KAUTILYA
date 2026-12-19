import React, { Component, Suspense, lazy, useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowRight, Info, RefreshCw, X } from "lucide-react";
import { InvestigationGuide } from "./components/layout/InvestigationGuide";

class TabErrorBoundary extends Component<
  { tabKey: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { tabKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Failed to render view.",
    };
  }
  componentDidUpdate(prevProps: { tabKey: string }) {
    if (prevProps.tabKey !== this.props.tabKey && this.state.hasError) {
      this.setState({ hasError: false, message: "" });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] p-4 text-[13px] text-[var(--critical-text)] space-y-2"
        >
          <div className="font-semibold">Unable to display this view</div>
          <p className="text-[12px] text-[var(--ink-muted)]">{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

const PanelErrorCard: React.FC<{
  panel: PanelKey;
  title: string;
  message: string;
  compact?: boolean;
  onRetry: () => void;
}> = ({ panel, title, message, compact = false, onRetry }) => (
  <div
    data-testid={`panel-error-${panel}`}
    role="alert"
    className={`rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] flex flex-wrap items-center justify-between gap-3 ${compact ? "px-3.5 py-2.5 text-[12px]" : "p-5 text-[13px]"
      }`}
  >
    <div className="flex items-start gap-2.5 min-w-0 text-[var(--critical-text)]">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-0.5 min-w-0">
        <div className="font-semibold">Unable to load {title}</div>
        <p className="text-[12px] text-[var(--ink-muted)] break-words">
          {message}
        </p>
      </div>
    </div>
    <button
      type="button"
      data-testid={`panel-retry-${panel}`}
      onClick={onRetry}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] transition-colors"
    >
      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
      <span>Retry</span>
    </button>
  </div>
);

import { AdminAudit } from "./components/auth/AdminAudit";
import { apiHttp, getHealth, fetchCurrentSession, logoutSession, setUnauthorizedHandler } from "./api/client";
const AgentPipelinePanel = lazy(() =>
  import("./components/agents/AgentPipelinePanel").then((m) => ({
    default: m.AgentPipelinePanel,
  }))
);
import { AlertQueue } from "./components/alerts/AlertQueue";
import { HeroPage, shouldSkipHero } from "./components/auth/HeroPage";
import { LoginPage, type OperatorSession } from "./components/auth/LoginPage";
import { CommandPalette } from "./components/common/CommandPalette";
import { GlassBackdrop } from "./components/common/GlassBackdrop";
import { GuidedDemoOverlay } from "./components/common/GuidedDemoOverlay";
import { Logo } from "./components/common/Logo";
import { SkeletonLoader } from "./components/common/SkeletonLoader";
import { ToastViewport } from "./components/common/Toast";
const CopilotPanel = lazy(() =>
  import("./components/copilot/CopilotPanel").then((m) => ({
    default: m.CopilotPanel,
  }))
);
const CryptoWatchlistPanel = lazy(() =>
  import("./components/crypto/CryptoWatchlistPanel").then((m) => ({
    default: m.CryptoWatchlistPanel,
  }))
);
const EvidenceAuditPanel = lazy(() =>
  import("./components/evidence/EvidenceAuditPanel").then((m) => ({
    default: m.EvidenceAuditPanel,
  }))
);
const FreezeListPanel = lazy(() =>
  import("./components/freeze/FreezeListPanel").then((m) => ({
    default: m.FreezeListPanel,
  }))
);
import { IngestionStudio } from "./components/ingestion/IngestionStudio";
import { NavSidebar } from "./components/layout/NavSidebar";
import { TopHeader } from "./components/layout/TopHeader";
const LegalRagPanel = lazy(() =>
  import("./components/legal/LegalRagPanel").then((m) => ({
    default: m.LegalRagPanel,
  }))
);
const VictimRefundsPanel = lazy(() =>
  import("./components/recovery/VictimRefundsPanel").then((m) => ({
    default: m.VictimRefundsPanel,
  }))
);
import { FundTrailReplay } from "./components/replay/FundTrailReplay";
import { useCaseData, type PanelKey, type ScreenTab } from "./hooks/useCaseData";

const GeoFlowMap = lazy(() =>
  import("./components/geomap/GeoFlowMap").then((m) => ({
    default: m.GeoFlowMap,
  }))
);
const MoneyFlowGraph = lazy(() =>
  import("./components/graph/MoneyFlowGraph").then((m) => ({
    default: m.MoneyFlowGraph,
  }))
);
const NexusPanel = lazy(() =>
  import("./components/nexus/NexusPanel").then((m) => ({
    default: m.NexusPanel,
  }))
);
const NetworkTimelinePanel = lazy(() =>
  import("./components/timeline/NetworkTimelinePanel").then((m) => ({
    default: m.NetworkTimelinePanel,
  }))
);
import { usePerformanceMode } from "./utils/performanceMode";

export function App(): React.ReactElement {
  const [showHero, setShowHero] = useState<boolean>(() => !shouldSkipHero());
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 1100 : false
  );
  const { performanceMode, togglePerformanceMode } = usePerformanceMode();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(null);
      setShowHero(false);
      setGuidedOpen(false);
      setCommandOpen(false);
      setMobileNavOpen(false);
      setSessionNotice(
        "Your session expired or was revoked. Please sign in again."
      );
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchCurrentSession()
      .then((res) => {
        if (!active) return;
        setSession({
          username: res.username,
          operatorName: res.display_name || res.username,
          badgeId: res.badge_id,
          role: res.role,
          loggedInAt: new Date().toISOString(),
          expiresAt: res.expires_at,
        });
        setShowHero(false);
      })
      .catch(() => { })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session || session.role === "admin") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [session]);

  const {
    role,
    activeTab,
    setActiveTab,
    caseMeta,
    caseTitle,
    caseLoadedAtMs,
    leakagePerMin,
    riskPolicy,
    panelStates,
    retryPanel,
    ingestionReport,
    presets,
    presetsLoading,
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
  } = useCaseData(session?.role ?? "viewer", Boolean(session && session.role !== "admin"));

  const highRiskCount = useMemo(
    () => alerts?.alerts.filter((a) => a.risk_level === "HIGH").length ?? 0,
    [alerts]
  );

  const accountTypesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const n of graph?.nodes ?? []) {
      map[n.data.id] = n.data.type;
    }
    return map;
  }, [graph]);

  const pendingFreezeCount = useMemo(() => {
    if (!freezeList) return 0;
    const confirmedSet = new Set(
      (freezeList.holds ?? []).map((h) => h.account_id)
    );
    return freezeList.freeze_list.filter((f) => !confirmedSet.has(f.account_id))
      .length;
  }, [freezeList]);

  const navCounts: Partial<Record<ScreenTab, number>> = useMemo(
    () => ({
      alerts: highRiskCount,
      freeze: pendingFreezeCount,
    }),
    [highRiskCount, pendingFreezeCount]
  );

  const nextAction: {
    label: string;
    target: ScreenTab;
    loadDemoIfEmpty?: boolean;
  } | null = useMemo(() => {
    if (!caseMeta) {
      if (activeTab === "ingest") {
        return {
          label: "Review flagged accounts",
          target: "alerts",
          loadDemoIfEmpty: true,
        };
      }
      return null;
    }
    const map: Partial<Record<ScreenTab, { label: string; target: ScreenTab }>> =
    {
      ingest: { label: "Review flagged accounts", target: "alerts" },
      alerts: { label: "Inspect money-flow graph", target: "graph" },
      graph: { label: "Request account freezes", target: "freeze" },
      geomap: { label: "Request account freezes", target: "freeze" },
      nexus: { label: "Inspect money-flow graph", target: "graph" },
      replay: { label: "Request account freezes", target: "freeze" },
      timeline: { label: "Request account freezes", target: "freeze" },
      freeze: { label: "Review victim refund shares", target: "refunds" },
      refunds: { label: "Verify evidence & audit chain", target: "evidence" },
      crypto: { label: "Request account freezes", target: "freeze" },
      copilot: { label: "Inspect money-flow graph", target: "graph" },
      agents: { label: "Verify evidence & audit chain", target: "evidence" },
      legal: { label: "Verify evidence & audit chain", target: "evidence" },
    };
    return map[activeTab] ?? null;
  }, [caseMeta, activeTab]);

  const renderPanel = (
    panel: PanelKey,
    title: string,
    hasData: boolean,
    renderContent: () => React.ReactNode
  ) => {
    const state = panelStates[panel];
    if (hasData) {
      return (
        <div className="space-y-3">
          {state.status === "error" && state.error && (
            <PanelErrorCard
              panel={panel}
              title={title}
              message={state.error}
              compact
              onRetry={() => void retryPanel(panel)}
            />
          )}
          {renderContent()}
        </div>
      );
    }
    if (state.status === "error") {
      return (
        <PanelErrorCard
          panel={panel}
          title={title}
          message={state.error ?? "Request failed. Please retry."}
          onRetry={() => void retryPanel(panel)}
        />
      );
    }
    return <SkeletonLoader />;
  };

  const handleLogin = (nextSession: OperatorSession) => {
    setSessionNotice(null);
    setSession(nextSession);
    setActiveTab("ingest");
  };

  const [offline, setOffline] = useState<boolean>();
  const [viewWarning, setViewWarning] = useState("");
  const [viewAttempt, setViewAttempt] = useState(0);
  useEffect(() => {
    if (!session) return;
    let current = true;
    getHealth().then(h => { if (current) setOffline(h.offline); })
      .catch(() => { if (current) setOffline(undefined); });
    return () => { current = false; };
  }, [session]);

  useEffect(() => {
    let current = true;
    setViewWarning("");
    if (session && session.role !== "admin" && caseMeta?.case_id) {
      apiHttp.post(`/cases/${encodeURIComponent(caseMeta.case_id)}/views/${activeTab}`, {})
        .then(response => {
          if (current && response.data?.recorded !== true) setViewWarning("Server did not confirm the audit entry.");
        })
        .catch(error => {
          if (!current) return;
          const status = error?.response?.status;
          setViewWarning(status === 404 ? "Case or audit endpoint unavailable. Check the case and API version."
            : status === 403 ? "Check your session and case access."
            : status === 429 ? "Request limit reached. Wait a minute before retrying."
            : "Check the API connection and audit storage.");
        });
    }
    return () => { current = false; };
  }, [caseMeta?.case_id, activeTab, session, viewAttempt]);

  const handleLogout = () => {
    void logoutSession().catch(() => { });
    setSessionNotice(null);
    setSession(null);
    setGuidedOpen(false);
    setCommandOpen(false);
    setMobileNavOpen(false);
  };

  const handleInspectAccount = (accountId: string) => {
    void selectAccount(accountId);
    setActiveTab("graph");
  };

  if (authChecking) {
    return (
      <div className="min-h-screen k-glass-backdrop text-[var(--ink)] flex flex-col items-center justify-center gap-3">
        <Logo variant="mark" size="lg" />
        <span className="text-[12px] text-[var(--ink-muted)]">
          Checking operator session...
        </span>
      </div>
    );
  }

  if (showHero && !session) {
    return <HeroPage onEnterLogin={() => setShowHero(false)} />;
  }

  if (!session) {
    return (
      <LoginPage
        onLogin={handleLogin}
        onBackToHero={() => setShowHero(true)}
        notice={sessionNotice}
      />
    );
  }

  if (session.role === "admin") {
    return <AdminAudit name={session.operatorName} onLogout={handleLogout} />;
  }

  return (
    <div
      className={`app-shell relative k-glass-backdrop text-[var(--ink)] ${sidebarCollapsed ? "app-shell-collapsed" : ""
        }`}
    >
      <GlassBackdrop paused={performanceMode} />

      <TopHeader
        highRiskCount={highRiskCount}
        onOpenAssignedCase={id => void openCaseById(id, "copilot")}
        offline={offline}
        session={session}
        role={role}
        onLogout={handleLogout}
        onTabChange={setActiveTab}
        caseMeta={caseMeta}
        caseTitle={caseTitle}
        caseLoadedAtMs={caseLoadedAtMs}
        leakagePerMin={leakagePerMin}
        auditStatus={auditStatus}
        loading={loading}
        onLoadDemo={() => void loadDemo("alerts")}
        onResetCase={() => void resetCase()}
        presetsCount={presets.length}
        presets={presets}
        onLoadPreset={(pid) => void loadPreset(pid, "alerts")}
        onOpenGuidedDemo={() => setGuidedOpen(true)}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        performanceMode={performanceMode}
        onTogglePerformanceMode={togglePerformanceMode}
      />

      <NavSidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        counts={navCounts}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        railCollapsed={sidebarCollapsed}
        onToggleRail={() => setSidebarCollapsed((v) => !v)}
      />

      {/* Only the main content area scrolls */}
      <main className="app-main relative z-10 bg-transparent">
        <div className="w-full p-5 sm:p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-[var(--r-panel)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2.5 text-[13px] text-[var(--critical-text)]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[var(--critical-text)]" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={clearError}
                className="text-[var(--critical-text)] hover:text-[var(--ink)] p-1 rounded-[var(--r-input)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <SkeletonLoader />
          ) : (
            <TabErrorBoundary
              tabKey={`${activeTab}:${caseMeta?.case_id ?? "none"}`}
            >
              <Suspense fallback={<SkeletonLoader />}>
                {viewWarning && (
                  <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--critical-text)]">
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>View audit unconfirmed. {viewWarning}</span>
                    <button className="font-semibold underline" onClick={() => setViewAttempt(n => n + 1)}>Retry audit</button>
                  </div>
                )}
                {caseMeta && activeTab !== "ingest" && <InvestigationGuide activeTab={activeTab} onNavigate={setActiveTab} />}
                {activeTab === "nexus" ? (
                  <NexusPanel role={role} actorName={session.operatorName} />
                ) : activeTab === "ingest" || !caseMeta ? (
                  <>
                  <IngestionStudio
                    role={role}
                    presets={presets}
                    presetsLoading={presetsLoading}
                    loading={loading}
                    generating={generating}
                    ingestionReport={ingestionReport}
                    generatedBundle={generatedBundle}
                    supervisorStats={supervisorStats}
                    onRefreshSupervisorStats={() =>
                      void refreshSupervisorStats()
                    }
                    onOpenFreezeQueue={(cid) => {
                      if (cid && cid !== caseMeta?.case_id) {
                        void openCaseById(cid, "freeze");
                      } else if (caseMeta) {
                        setActiveTab("freeze");
                      } else {
                        void loadDemo("freeze");
                      }
                    }}
                    hasCaseLoaded={Boolean(caseMeta)}
                    onContinueCase={() => setActiveTab("alerts")}
                    onLoadPreset={async (pid) => {
                      await loadPreset(pid, "alerts");
                    }}
                    onUploadCustom={async (payload) => {
                      await uploadCase(payload, "ingest");
                    }}
                    onGenerateSynthetic={async (payload) => {
                      await generateCase(payload);
                    }}
                    onFetchPresetFiles={fetchPresetFiles}
                    onGoToGraph={() => setActiveTab("graph")}
                  />
                  </>
                ) : (
                  <>
                    {activeTab === "alerts" &&
                      renderPanel(
                        "alerts",
                        "flagged accounts",
                        Boolean(alerts),
                        () => (
                          <div key="tab-alerts" className="k-page-enter">
                            <AlertQueue
                              alerts={alerts!.alerts}
                              topCollector={graph?.top_collector ?? ""}
                              role={role}
                              selectedAccountId={selectedAccountId}
                              onInspectAccount={handleInspectAccount}
                              freezeList={freezeList}
                              graph={graph}
                              highRiskCount={highRiskCount}
                              riskPolicy={riskPolicy}
                              onContinueToFreeze={() => setActiveTab("freeze")}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "graph" &&
                      renderPanel(
                        "graph",
                        "money-flow graph",
                        Boolean(graph),
                        () => (
                          <div key="tab-graph" className="k-page-enter space-y-3">
                            {selectedAccountId &&
                              accountDetailError &&
                              !accountDetailLoading && (
                                <PanelErrorCard
                                  panel="accountDetail"
                                  title={`account details for ${selectedAccountId}`}
                                  message={accountDetailError}
                                  compact
                                  onRetry={() => void retryAccountDetail()}
                                />
                              )}
                            <MoneyFlowGraph key={graph!.case_id}
                              graph={graph!}
                              role={role}
                              selectedAccountId={selectedAccountId}
                              selectedAccountDetail={selectedAccountDetail}
                              accountDetailLoading={accountDetailLoading}
                              onSelectAccount={(id) => void selectAccount(id)}
                              onOpenGeoMap={() => setActiveTab("geomap")}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "geomap" &&
                      renderPanel(
                        "graph",
                        "geographic flow map",
                        Boolean(graph),
                        () => (
                          <div key="tab-geomap" className="k-page-enter">
                            <GeoFlowMap
                              graph={graph!}
                              role={role}
                              alerts={alerts?.alerts ?? []}
                              freezeList={freezeList}
                              replay={replay}
                              cryptoWatchlist={cryptoWatchlist}
                              presets={presets}
                              onInspectAccount={handleInspectAccount}
                              onGoToFreeze={() => setActiveTab("freeze")}
                              onLoadPreset={async (pid) => {
                                await loadPreset(pid, "geomap");
                              }}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "replay" &&
                      renderPanel(
                        "replay",
                        "fund-trail replay",
                        Boolean(replay),
                        () => (
                          <div key="tab-replay" className="k-page-enter">
                            <FundTrailReplay
                              replay={replay!}
                              accountTypes={accountTypesMap}
                              role={role}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "freeze" &&
                      renderPanel(
                        "freeze",
                        "freeze requests",
                        Boolean(freezeList),
                        () => (
                          <div key="tab-freeze" className="k-page-enter">
                            <FreezeListPanel
                              freezeList={freezeList!}
                              whatIf={whatIf}
                              whatIfCurve={whatIfCurve}
                              delayHours={delayHours}
                              onDelayChange={(h) => void updateDelayHours(h)}
                              role={role}
                              holdAsOfDate={holdAsOfDate}
                              onHoldAsOfChange={(d) => void updateHoldAsOfDate(d)}
                              onExtendHold={extendHold}
                              onCoverHoldLegal={coverHoldLegal}
                              actorName={session.operatorName}
                              currentUsername={session.username}
                              onAuditUpdated={refreshAudit}
                              onSwitchToCase={(cid) => void openCaseById(cid)}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "refunds" &&
                      (attribution || attributionLoading || attributionError ? (
                        <div key="tab-refunds" className="k-page-enter">
                          <VictimRefundsPanel
                            attribution={attribution}
                            comparisonAttribution={comparisonAttribution}
                            replay={replay}
                            method={attributionMethod}
                            role={role}
                            loading={attributionLoading}
                            error={attributionError}
                            onRetry={() => void retryAttribution()}
                            onMethodChange={(m) =>
                              void changeAttributionMethod(m)
                            }
                            onGenerateReport={requestAttributionReport}
                            actorName={session.operatorName}
                            onAuditUpdated={refreshAudit}
                          />
                        </div>
                      ) : (
                        <SkeletonLoader />
                      ))}

                    {activeTab === "agents" &&
                      renderPanel(
                        "agents",
                        "checks and approvals",
                        Boolean(agentsTrace),
                        () => (
                          <div key="tab-agents" className="k-page-enter">
                            <AgentPipelinePanel
                              agentsTrace={agentsTrace!}
                              role={role}
                              onGoToFreezeGate={() => setActiveTab("freeze")}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "evidence" &&
                      renderPanel(
                        "evidence",
                        "evidence and audit chain",
                        Boolean(evidenceAudit),
                        () => (
                          <div key="tab-evidence" className="k-page-enter">
                            <EvidenceAuditPanel
                              evidence={evidenceAudit!}
                              role={role}
                              actorName={session.operatorName}
                              onVerifyChain={refreshAudit}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "crypto" &&
                      renderPanel(
                        "crypto",
                        "crypto watchlist",
                        Boolean(cryptoWatchlist),
                        () => (
                          <div key="tab-crypto" className="k-page-enter">
                            <CryptoWatchlistPanel
                              crypto={cryptoWatchlist!}
                              graph={graph}
                              replay={replay}
                              role={role}
                              actorName={session.operatorName}
                              onAuditUpdated={refreshAudit}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "copilot" && (
                      <div key="tab-copilot" className="k-page-enter">
                        <CopilotPanel
                          offline={offline !== false}
                          key={caseMeta?.case_id}
                          caseId={caseMeta?.case_id}
                          accounts={Object.keys(accountTypesMap)}
                          targets={freezeList?.freeze_list.map(item => item.account_id) ?? []}
                          result={copilotResult}
                          loading={copilotLoading}
                          role={role}
                          onRunQuery={executeCopilot}
                          onHighlightInGraph={handleInspectAccount}
                        />
                      </div>
                    )}

                    {activeTab === "legal" &&
                      renderPanel(
                        "legal",
                        "legal references",
                        Boolean(legalRag),
                        () => (
                          <div key="tab-legal" className="k-page-enter">
                            <LegalRagPanel
                              caseId={caseMeta?.case_id}
                              legalRag={legalRag}
                              alerts={alerts?.alerts ?? []}
                              loading={legalLoading}
                              role={role}
                              onFetchForAccount={fetchLegalForAccount}
                              onSearchQuery={searchLegalQuery}
                              onReviewDossier={() => setActiveTab("evidence")}
                              onAuditUpdated={refreshAudit}
                            />
                          </div>
                        )
                      )}

                    {activeTab === "timeline" &&
                      renderPanel(
                        "replay",
                        "network timeline",
                        Boolean(replay),
                        () => (
                          <div key="tab-timeline" className="k-page-enter">
                            <NetworkTimelinePanel
                              replay={replay!}
                              accountTypes={accountTypesMap}
                              role={role}
                            />
                          </div>
                        )
                      )}
                  </>
                )}
              </Suspense>
            </TabErrorBoundary>
          )}

          <footer
            data-testid="synthetic-disclaimer-footer"
            className="pt-3 pb-1 border-t border-[var(--hairline)] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ink-muted)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Info
                className="w-3.5 h-3.5 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <span>
                Synthetic demo data — no real persons or institutions. Runs offline on CPU. Verify statutory citations with a legal source.
              </span>
            </span>

            {nextAction && (
              <button
                type="button"
                data-testid="contextual-next-action"
                onClick={() => {
                  if (nextAction.loadDemoIfEmpty && !caseMeta) {
                    void loadDemo(nextAction.target);
                  } else {
                    setActiveTab(nextAction.target);
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-2 text-[12px] font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--violet)]"
              >
                <span>Next: {nextAction.label}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </footer>
        </div>
      </main>

      <GuidedDemoOverlay
        open={guidedOpen}
        onClose={() => setGuidedOpen(false)}
        onNavigateTab={setActiveTab}
        hasCaseLoaded={Boolean(caseMeta)}
        totalRecoverable={freezeList?.total_recoverable ?? null}
        recoveryShare={freezeList?.recovery_share ?? null}
        topCollector={graph?.top_collector ?? null}
        onLoadDemo={() => loadDemo("graph")}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        role={role}
        presets={presets}
        activeTotalRecoverable={freezeList?.total_recoverable ?? null}
        onNavigateTab={setActiveTab}
        onInspectAccount={handleInspectAccount}
        onLoadDemo={() => void loadDemo("alerts")}
        onLoadPreset={(pid) => void loadPreset(pid, "alerts")}
        onOpenGuidedDemo={() => setGuidedOpen(true)}
        performanceMode={performanceMode}
        onTogglePerformanceMode={togglePerformanceMode}
      />

      <ToastViewport />
    </div>
  );
}

export default App;
