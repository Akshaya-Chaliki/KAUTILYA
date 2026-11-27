import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Database,
  FolderUp,
  GitFork,
  PlayCircle,
  ShieldBan,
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
import { CopilotPanel } from "./components/copilot/CopilotPanel";
import { CryptoWatchlistPanel } from "./components/crypto/CryptoWatchlistPanel";
import { EvidenceAuditPanel } from "./components/evidence/EvidenceAuditPanel";
import { FreezeListPanel } from "./components/freeze/FreezeListPanel";
import { MoneyFlowGraph } from "./components/graph/MoneyFlowGraph";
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
import { NetworkTimelinePanel } from "./components/timeline/NetworkTimelinePanel";
import { useCaseData, type ScreenTab } from "./hooks/useCaseData";
import { usePerformanceMode } from "./utils/performanceMode";

export function App(): React.ReactElement {
  const [showHero, setShowHero] = useState<boolean>(() => !shouldSkipHero());
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const { performanceMode, togglePerformanceMode } = usePerformanceMode();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(null);
      setShowHero(false);
      setGuidedOpen(false);
      setCommandOpen(false);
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
    [presets.length, highRiskCount, graph?.nodes.length, freezeList?.freeze_list.length, attribution?.victims.length, cryptoWatchlist?.matched_count]
  );

  const handleLogin = (nextSession: OperatorSession) => {
    setSessionNotice(null);
    setSession(nextSession);
  };

  const handleLogout = () => {
    void logoutSession().catch(() => {});
    setSessionNotice(null);
    setSession(null);
    setGuidedOpen(false);
    setCommandOpen(false);
  };

  const handleInspectAccount = (accountId: string) => {
    void selectAccount(accountId);
    setActiveTab("graph");
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0B0F17] text-[#E8EEF7] flex items-center justify-center">
        <span className="text-xs text-[#94A3B8]">Checking session...</span>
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

  const showFullKpi =
    caseMeta && (activeTab === "alerts" || activeTab === "freeze");
  const showSlimSummary =
    caseMeta &&
    activeTab !== "alerts" &&
    activeTab !== "freeze" &&
    activeTab !== "evidence";

  return (
    <div className="relative h-screen overflow-hidden bg-[#0B0F17] text-[#E8EEF7] flex flex-col">
      <GlassBackdrop paused={performanceMode} />
      {/* 2px Cyan Route-Change Top Progress Bar */}
      <div
        key={`route-bar-${activeTab}`}
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[2px] z-50 bg-[#22D3EE] pointer-events-none k-route-progress"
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
        performanceMode={performanceMode}
        onTogglePerformanceMode={togglePerformanceMode}
      />

      <WorkflowStepper activeTab={activeTab} onTabChange={setActiveTab} />

      <div className="relative z-10 flex flex-1 min-h-0 overflow-hidden">
        <NavSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={navCounts}
        />

        {/* Only the main content area scrolls */}
        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-[1440px] mx-auto p-6 space-y-6">
            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-5 py-3.5 text-sm text-[#FCA5A5]"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={clearError}
                  className="text-[#FCA5A5] hover:text-[#F1F5F9] p-1"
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

                {activeTab === "ingest" ? (
                  <IngestionStudio
                    role={role}
                    presets={presets}
                    presetsLoading={presetsLoading}
                    loading={loading}
                    generating={generating}
                    ingestionReport={ingestionReport}
                    generatedBundle={generatedBundle}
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
                ) : !caseMeta ? (
                  <div className="k-card space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-6">
                      <div className="space-y-2 max-w-2xl">
                        <h1 className="text-2xl font-bold text-[#F1F5F9]">
                          Start an Investigation
                        </h1>
                        <p className="text-sm text-[#94A3B8] leading-relaxed">
                          Open the canonical Operation Golden Hour case, explore{" "}
                          {presets.length || 11} pre-built fraud typologies, or
                          import bank CSVs, PDFs, and complaint narratives.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void loadDemo("alerts")}
                          className="k-btn-primary px-5"
                        >
                          <Database className="w-4 h-4" />
                          <span>Open Demo Case</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("ingest")}
                          className="k-btn-secondary px-5"
                        >
                          <FolderUp className="w-4 h-4 text-[#22D3EE]" />
                          <span>Open Cases & Import Data</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      {[
                        {
                          icon: FolderUp,
                          title: "1. Ingest Data",
                          desc: "Upload bank CSVs, pdfplumber PDFs, or pick a fraud typology.",
                        },
                        {
                          icon: GitFork,
                          title: "2. Trace Trail",
                          desc: "Follow directional fund flows and SHAP explanations to suspected collector Z.",
                        },
                        {
                          icon: ShieldBan,
                          title: "3. Golden-Hour Freeze",
                          desc: "Simulate delay leakage and execute supervisor-only freezes.",
                        },
                        {
                          icon: PlayCircle,
                          title: "4. Seal & Audit",
                          desc: "Verify SHA-256 hash chains, Merkle roots, and court citations.",
                        },
                      ].map((card) => {
                        const Icon = card.icon;
                        return (
                          <div
                            key={card.title}
                            className="rounded-2xl bg-[#1A2233] p-5 space-y-2"
                          >
                            <Icon className="w-5 h-5 text-[#22D3EE]" />
                            <div className="text-sm font-bold text-[#F1F5F9]">
                              {card.title}
                            </div>
                            <p className="text-sm text-[#94A3B8]">
                              {card.desc}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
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
                        />
                      </div>
                    )}

                    {activeTab === "graph" && graph && (
                      <div key="tab-graph" className="k-page-enter">
                        <MoneyFlowGraph
                          graph={graph}
                          role={role}
                          selectedAccountId={selectedAccountId}
                          selectedAccountDetail={selectedAccountDetail}
                          accountDetailLoading={accountDetailLoading}
                          onSelectAccount={(id) => void selectAccount(id)}
                        />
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
                          onAuditUpdated={refreshAudit}
                        />
                      </div>
                    )}

                    {activeTab === "refunds" && (attribution || attributionLoading || attributionError) && (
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
                          onMethodChange={(m) => void changeAttributionMethod(m)}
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
                          legalRag={legalRag}
                          alerts={alerts.alerts}
                          loading={legalLoading}
                          role={role}
                          onFetchForAccount={fetchLegalForAccount}
                          onSearchQuery={searchLegalQuery}
                        />
                      </div>
                    )}

                    {activeTab === "timeline" && replay && (
                      <div key="tab-timeline" className="k-page-enter">
                        <NetworkTimelinePanel
                          replay={replay}
                          accountTypes={accountTypesMap}
                          role={role}
                        />
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            <footer
              data-testid="synthetic-disclaimer-footer"
              className="pt-4 pb-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]"
            >
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#121826] border border-white/[0.06]">
                <Logo variant="mark" size="xs" />
                <span>Synthetic demo data - no real persons or institutions</span>
              </span>
              <span>Air-gapped CPU inference · Integer INR ledger</span>
            </footer>
          </div>
        </main>
      </div>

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
    </div>
  );
}

export default App;
