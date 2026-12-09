import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Info,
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
import { GoldenHourBar } from "./components/layout/GoldenHourBar";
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
  const [isMainScrolled, setIsMainScrolled] = useState(false);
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
      .catch(() => { })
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

  const pendingFreezeCount = useMemo(() => {
    if (!freezeList) return 0;
    const approvedSet = new Set(freezeList.approved_accounts ?? []);
    return freezeList.freeze_list.filter((f) => !approvedSet.has(f.account_id))
      .length;
  }, [freezeList]);

  const navCounts: Partial<Record<ScreenTab, number>> = useMemo(
    () => ({
      alerts: highRiskCount,
      freeze: pendingFreezeCount,
    }),
    [highRiskCount, pendingFreezeCount]
  );

  const nextAction: { label: string; target: ScreenTab; loadDemoIfEmpty?: boolean } | null = useMemo(() => {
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
    const map: Partial<Record<ScreenTab, { label: string; target: ScreenTab }>> = {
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

  const handleLogin = (nextSession: OperatorSession) => {
    setSessionNotice(null);
    setSession(nextSession);
    setActiveTab("ingest");
  };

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

  return (
    <div
      className={`app-shell relative k-glass-backdrop text-[var(--ink)] ${sidebarCollapsed ? "app-shell-collapsed" : ""
        }`}
    >
      <GlassBackdrop paused={performanceMode} />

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
      <main
        className="app-main relative z-10 bg-transparent"
        onScroll={(e) => {
          const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
          // Hysteresis: collapsing the bar shortens the page, so collapse only
          // when there is enough scroll room left, and expand only near the top.
          setIsMainScrolled((prev) =>
            prev
              ? scrollTop > 8
              : scrollTop > 64 && scrollHeight - clientHeight > 160
          );
        }}
      >
        {caseMeta && (
          <GoldenHourBar
            caseMeta={caseMeta}
            caseTitle={caseTitle}
            activeTab={activeTab}
            freezeList={freezeList}
            graph={graph}
            replay={replay}
            highRiskCount={highRiskCount}
            pendingApprovalsCount={pendingFreezeCount}
            role={role}
            isScrolled={isMainScrolled}
            onOpenFreeze={() => setActiveTab("freeze")}
          />
        )}

        <div className="w-full p-6 space-y-4">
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
            <>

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
            className="pt-3 pb-1 border-t border-[var(--hairline)] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ink-muted)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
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