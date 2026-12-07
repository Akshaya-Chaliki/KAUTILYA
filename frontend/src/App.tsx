import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Compass,
  Database,
  FolderUp,
  GitFork,
  Globe2,
  Lock,
  Network,
  PlayCircle,
  ShieldBan,
  Star,
  X,
} from "lucide-react";
import { fetchCurrentSession, logoutSession, setUnauthorizedHandler } from "./api/client";
import { AgentPipelinePanel } from "./components/agents/AgentPipelinePanel";
import { AlertQueue } from "./components/alerts/AlertQueue";
import { HeroPage, shouldSkipHero } from "./components/auth/HeroPage";
import { LoginPage, type OperatorSession } from "./components/auth/LoginPage";
import { CommandPalette } from "./components/common/CommandPalette";
import { GlassBackdrop } from "./components/common/GlassBackdrop";
import { GuidedDemoOverlay } from "./components/common/GuidedDemoOverlay";
import { Logo } from "./components/common/Logo";
import { SkeletonLoader } from "./components/common/SkeletonLoader";
import { ToastViewport } from "./components/common/Toast";
import { CopilotPanel } from "./components/copilot/CopilotPanel";
import { CryptoWatchlistPanel } from "./components/crypto/CryptoWatchlistPanel";
import { EvidenceAuditPanel } from "./components/evidence/EvidenceAuditPanel";
import { FreezeListPanel } from "./components/freeze/FreezeListPanel";
import { IngestionStudio } from "./components/ingestion/IngestionStudio";
import { NavSidebar } from "./components/layout/NavSidebar";
import { TopHeader } from "./components/layout/TopHeader";
import {
  KpiRow,
  SlimSummaryBar,
  WorkflowStepper,
} from "./components/layout/WorkspaceChrome";
import { LegalRagPanel } from "./components/legal/LegalRagPanel";
import { VictimRefundsPanel } from "./components/recovery/VictimRefundsPanel";
import { FundTrailReplay } from "./components/replay/FundTrailReplay";
import { useCaseData, type ScreenTab } from "./hooks/useCaseData";

const GeoFlowMap = lazy(() =>
  import("./components/geomap/GeoFlowMap").then((m) => ({ default: m.GeoFlowMap }))
);
const MoneyFlowGraph = lazy(() =>
  import("./components/graph/MoneyFlowGraph").then((m) => ({
    default: m.MoneyFlowGraph,
  }))
);
const NexusPanel = lazy(() =>
  import("./components/nexus/NexusPanel").then((m) => ({ default: m.NexusPanel }))
);
const NetworkTimelinePanel = lazy(() =>
  import("./components/timeline/NetworkTimelinePanel").then((m) => ({
    default: m.NetworkTimelinePanel,
  }))
);
import { formatINR } from "./utils/format";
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
      setSessionNotice("Your session expired or was revoked. Please sign in again.");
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
      .catch(() => {})
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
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
  } = useCaseData(session?.role ?? "viewer", Boolean(session));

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

  const navCounts: Partial<Record<ScreenTab, number>> = useMemo(
    () => ({
      ingest: presets.length,
      alerts: highRiskCount,
      graph: graph?.nodes.length,
      freeze: freezeList?.freeze_list.length,
      refunds: attribution?.victims.length,
      crypto: cryptoWatchlist?.matched_count,
    }),
    [
      presets.length,
      highRiskCount,
      graph?.nodes.length,
      freezeList?.freeze_list.length,
      attribution?.victims.length,
      cryptoWatchlist?.matched_count,
    ]
  );

  const recommendedPreset = useMemo(
    () => presets.find((p) => p.preset_id === "demo_case") ?? presets[0] ?? null,
    [presets]
  );

  const handleLogin = (nextSession: OperatorSession) => {
    setSessionNotice(null);
    setSession(nextSession);
    setActiveTab("ingest");
  };

  const handleLogout = () => {
    void logoutSession().catch(() => {});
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
      <div className="min-h-screen k-glass-backdrop text-[var(--text)] flex flex-col items-center justify-center gap-3">
        <Logo variant="mark" size="lg" />
        <span className="text-[12px] font-mono text-[var(--text-secondary)]">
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

  const showFullKpi = caseMeta && activeTab === "freeze";
  const showSlimSummary =
    caseMeta &&
    activeTab !== "alerts" &&
    activeTab !== "freeze" &&
    activeTab !== "evidence";

  return (
    <div
      className={`app-shell relative k-glass-backdrop text-[var(--text)] ${
        sidebarCollapsed ? "app-shell-collapsed" : ""
      }`}
    >
      <GlassBackdrop paused={performanceMode} />
      {/* 2px Route-Change Top Progress Bar */}
      <div
        key={`route-bar-${activeTab}`}
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[2px] z-50 bg-[var(--primary)] pointer-events-none k-route-progress"
      />

      <TopHeader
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
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-0 pb-4 space-y-4">
          <WorkflowStepper
            activeTab={activeTab}
            onTabChange={setActiveTab}
            hasCaseLoaded={Boolean(caseMeta)}
          />
            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] bg-[var(--critical-soft)] border border-[var(--critical-border)] px-4 sm:px-5 py-3.5 text-sm text-[var(--critical-text)] k-page-enter"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[var(--critical-text)]" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={clearError}
                  className="text-[var(--critical-text)] hover:text-[var(--text)] p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {loading ? (
              <SkeletonLoader />
            ) : (
              <>
                {showFullKpi && (
                  <KpiRow
                    freezeList={freezeList}
                    graph={graph}
                    highRiskCount={highRiskCount}
                    role={role}
                  />
                )}

                {showSlimSummary && (
                  <SlimSummaryBar
                    freezeList={freezeList}
                    graph={graph}
                    highRiskCount={highRiskCount}
                    role={role}
                  />
                )}

                {activeTab === "nexus" ? (
                  <Suspense fallback={<SkeletonLoader />}>
                    <NexusPanel role={role} actorName={session.operatorName} />
                  </Suspense>
                ) : activeTab === "ingest" || !caseMeta ? (
                  <IngestionStudio
                    role={role}
                    presets={presets}
                    presetsLoading={presetsLoading}
                    loading={loading}
                    generating={generating}
                    ingestionReport={ingestionReport}
                    generatedBundle={generatedBundle}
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
                ) : (
                  <>
                    {activeTab === "alerts" && alerts && (
                      <div key="tab-alerts" className="k-page-enter">
                        <AlertQueue
                          alerts={alerts.alerts}
                          topCollector={graph?.top_collector ?? ""}
                          role={role}
                          selectedAccountId={selectedAccountId}
                          onInspectAccount={handleInspectAccount}
                          freezeList={freezeList}
                          graph={graph}
                          highRiskCount={highRiskCount}
                          onContinueToFreeze={() => setActiveTab("freeze")}
                        />
                      </div>
                    )}

                    {activeTab === "graph" && graph && (
                      <div key="tab-graph" className="k-page-enter">
                        <Suspense fallback={<SkeletonLoader />}>
                          <MoneyFlowGraph
                            graph={graph}
                            role={role}
                            selectedAccountId={selectedAccountId}
                            selectedAccountDetail={selectedAccountDetail}
                            accountDetailLoading={accountDetailLoading}
                            onSelectAccount={(id) => void selectAccount(id)}
                            onOpenGeoMap={() => setActiveTab("geomap")}
                          />
                        </Suspense>
                      </div>
                    )}

                    {activeTab === "geomap" && graph && (
                      <div key="tab-geomap" className="k-page-enter">
                        <Suspense fallback={<SkeletonLoader />}>
                          <GeoFlowMap
                            graph={graph}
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
                        </Suspense>
                      </div>
                    )}

                    {activeTab === "replay" && replay && (
                      <div key="tab-replay" className="k-page-enter">
                        <FundTrailReplay
                          replay={replay}
                          accountTypes={accountTypesMap}
                          role={role}
                        />
                      </div>
                    )}

                    {activeTab === "freeze" && freezeList && (
                      <div key="tab-freeze" className="k-page-enter">
                        <FreezeListPanel
                          freezeList={freezeList}
                          whatIf={whatIf}
                          whatIfCurve={whatIfCurve}
                          delayHours={delayHours}
                          onDelayChange={(h) => void updateDelayHours(h)}
                          role={role}
                          approving={approving}
                          lastApproval={lastApproval}
                          onApproveFreeze={submitFreezeApproval}
                          holdAsOfDate={holdAsOfDate}
                          onHoldAsOfChange={(d) => void updateHoldAsOfDate(d)}
                          onExtendHold={extendHold}
                          onCoverHoldLegal={coverHoldLegal}
                          actorName={session.operatorName}
                          currentUsername={session.username}
                          onAuditUpdated={refreshAudit}
                        />
                      </div>
                    )}

                    {activeTab === "refunds" &&
                      (attribution ||
                        attributionLoading ||
                        attributionError) && (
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
                      )}

                    {activeTab === "agents" && agentsTrace && (
                      <div key="tab-agents" className="k-page-enter">
                        <AgentPipelinePanel
                          agentsTrace={agentsTrace}
                          role={role}
                          onGoToFreezeGate={() => setActiveTab("freeze")}
                        />
                      </div>
                    )}

                    {activeTab === "evidence" && evidenceAudit && (
                      <div key="tab-evidence" className="k-page-enter">
                        <EvidenceAuditPanel
                          evidence={evidenceAudit}
                          role={role}
                          actorName={session.operatorName}
                          onVerifyChain={refreshAudit}
                        />
                      </div>
                    )}

                    {activeTab === "crypto" && cryptoWatchlist && (
                      <div key="tab-crypto" className="k-page-enter">
                        <CryptoWatchlistPanel
                          crypto={cryptoWatchlist}
                          graph={graph}
                          replay={replay}
                          role={role}
                          actorName={session.operatorName}
                          onAuditUpdated={refreshAudit}
                        />
                      </div>
                    )}

                    {activeTab === "copilot" && (
                      <div key="tab-copilot" className="k-page-enter">
                        <CopilotPanel
                          result={copilotResult}
                          loading={copilotLoading}
                          role={role}
                          onRunQuery={executeCopilot}
                          onHighlightInGraph={handleInspectAccount}
                        />
                      </div>
                    )}

                    {activeTab === "legal" && alerts && (
                      <div key="tab-legal" className="k-page-enter">
                        <LegalRagPanel
                          caseId={caseMeta?.case_id}
                          legalRag={legalRag}
                          alerts={alerts.alerts}
                          loading={legalLoading}
                          role={role}
                          onFetchForAccount={fetchLegalForAccount}
                          onSearchQuery={searchLegalQuery}
                          onReviewDossier={() => setActiveTab("evidence")}
                          onAuditUpdated={refreshAudit}
                        />
                      </div>
                    )}

                    {activeTab === "timeline" && replay && (
                      <div key="tab-timeline" className="k-page-enter">
                        <Suspense fallback={<SkeletonLoader />}>
                          <NetworkTimelinePanel
                            replay={replay}
                            accountTypes={accountTypesMap}
                            role={role}
                          />
                        </Suspense>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            <footer
              data-testid="synthetic-disclaimer-footer"
              className="pt-4 pb-2 border-t border-[var(--border)] text-[12px] text-[var(--text-secondary)]"
            >
              Synthetic demo data. No real persons or institutions. Runs fully offline on CPU.
            </footer>
          </div>
        </main>

      <GuidedDemoOverlay
        open={guidedOpen}
        onClose={() => setGuidedOpen(false)}
        onNavigateTab={setActiveTab}
        hasCaseLoaded={Boolean(caseMeta)}
        onLoadDemo={() => loadDemo("graph")}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        role={role}
        presets={presets}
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
