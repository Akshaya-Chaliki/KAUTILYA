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
      <div className="min-h-screen bg-[#080C14] text-[#F1F5F9] flex flex-col items-center justify-center gap-3">
        <Logo variant="mark" size="lg" />
        <span className="text-xs font-mono text-[#8A9BB3]">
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

  const showFullKpi =
    caseMeta && (activeTab === "alerts" || activeTab === "freeze");
  const showSlimSummary =
    caseMeta &&
    activeTab !== "alerts" &&
    activeTab !== "freeze" &&
    activeTab !== "evidence";

  return (
    <div className="relative h-screen overflow-hidden bg-[#080C14] text-[#F1F5F9] flex flex-col">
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
        onOpenMobileNav={() => setMobileNavOpen(true)}
        performanceMode={performanceMode}
        onTogglePerformanceMode={togglePerformanceMode}
      />

      <WorkflowStepper activeTab={activeTab} onTabChange={setActiveTab} />

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <NavSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={navCounts}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        {/* Only the main content area scrolls */}
        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-[1440px] mx-auto p-4 sm:p-6 space-y-6">
            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-4 sm:px-5 py-3.5 text-sm text-[#FCA5A5] k-page-enter"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={clearError}
                  className="text-[#FCA5A5] hover:text-[#F1F5F9] p-1 rounded-lg"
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
                ) : activeTab === "nexus" ? (
                  <Suspense fallback={<SkeletonLoader />}>
                    <NexusPanel role={role} actorName={session.operatorName} />
                  </Suspense>
                ) : !caseMeta ? (
                  <div className="space-y-6 k-page-enter">
                    {/* Command Center Landing Card */}
                    <div className="k-card-spotlight space-y-6">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="space-y-3 max-w-2xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full k-chip-accent">
                              <Star className="w-3 h-3" />
                              <span>Forensic Command Center</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full k-chip-success">
                              <Lock className="w-3 h-3" />
                              <span>Air-Gapped · Zero Cloud</span>
                            </span>
                          </div>

                          <h1 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] tracking-tight">
                            Start an Investigation
                          </h1>
                          <p className="text-sm text-[#B6C4D8] leading-relaxed">
                            Open the canonical Operation Golden Hour case, explore{" "}
                            {presets.length || 11} pre-built fraud typologies, or
                            import bank CSVs, pdfplumber PDFs, and complaint
                            narratives with automated data-quality checks.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => void loadDemo("alerts")}
                            className="k-btn-primary h-11 px-5"
                          >
                            <Database className="w-4 h-4" />
                            <span>Open Demo Case</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab("ingest")}
                            className="k-btn-secondary h-11 px-5"
                          >
                            <FolderUp className="w-4 h-4 text-[#22D3EE]" />
                            <span>Open Cases & Import Data</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab("nexus")}
                            className="k-btn-secondary h-11 px-5 border-[#22D3EE]/35"
                          >
                            <Network className="w-4 h-4 text-[#22D3EE]" />
                            <span>Kautilya Nexus</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setGuidedOpen(true)}
                            className="k-btn-ghost h-11 px-4 text-[#B6C4D8]"
                          >
                            <Compass className="w-4 h-4 text-[#22D3EE]" />
                            <span>30s Tour</span>
                          </button>
                        </div>
                      </div>

                      {/* Real Preview Strip of Canonical Case if loaded in presets */}
                      {recommendedPreset && (
                        <div className="k-tile p-4 flex flex-wrap items-center justify-between gap-4 border-[#22D3EE]/25 bg-[#080C14]/70">
                          <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-[#22D3EE]">
                              Recommended Starting Scenario · {recommendedPreset.title}
                            </div>
                            <div className="text-xs text-[#8A9BB3]">
                              {recommendedPreset.description}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                            <div>
                              <span className="text-[#8A9BB3]">Topology: </span>
                              <strong className="font-mono text-[#F1F5F9]">
                                {recommendedPreset.num_accounts} accounts ·{" "}
                                {recommendedPreset.num_transactions} txns
                              </strong>
                            </div>
                            <div>
                              <span className="text-[#8A9BB3]">Traced Remaining: </span>
                              <strong className="font-mono text-[#10B981]">
                                {formatINR(recommendedPreset.recoverable_amount)}
                              </strong>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 4-Phase Investigation Pipeline Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        {
                          icon: FolderUp,
                          tab: "ingest" as ScreenTab,
                          title: "1. Ingest Data",
                          desc: "Upload bank CSVs, pdfplumber PDFs, or pick a fraud typology with pre-flight validation.",
                        },
                        {
                          icon: GitFork,
                          tab: "graph" as ScreenTab,
                          title: "2. Trace Trail",
                          desc: "Follow directional fund flows and SHAP explanations to suspected collector hub.",
                        },
                        {
                          icon: ShieldBan,
                          tab: "freeze" as ScreenTab,
                          title: "3. Golden-Hour Freeze",
                          desc: "Simulate delay leakage and execute supervisor-only freeze approvals.",
                        },
                        {
                          icon: PlayCircle,
                          tab: "evidence" as ScreenTab,
                          title: "4. Seal & Audit",
                          desc: "Verify SHA-256 hash chains, Merkle roots, and court-ready PDF citations.",
                        },
                      ].map((card, idx) => {
                        const Icon = card.icon;
                        return (
                          <button
                            key={card.title}
                            type="button"
                            onClick={() => setActiveTab(card.tab)}
                            style={{ "--k-stagger": idx } as React.CSSProperties}
                            className="k-card-interactive k-stagger-item text-left p-5 space-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                          >
                            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/25 text-[#22D3EE]">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="text-sm font-bold text-[#F1F5F9]">
                              {card.title}
                            </div>
                            <p className="text-xs sm:text-sm text-[#8A9BB3] leading-relaxed">
                              {card.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    {/* Multi-State & Geo Intelligence Spotlight */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => setActiveTab("nexus")}
                        className="k-card-interactive text-left p-5 flex items-start gap-4 border-[#22D3EE]/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                      >
                        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/15 border border-[#22D3EE]/35 text-[#22D3EE] shrink-0">
                          <Network className="w-5 h-5" />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#F1F5F9]">
                              Kautilya Nexus · Multi-State Federation
                            </span>
                            <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full k-chip-accent">
                              Central Head
                            </span>
                          </div>
                          <p className="text-xs text-[#8A9BB3] leading-relaxed">
                            Correlate 2–4 state cyber-cell cases simultaneously via salted
                            SHA-256 phone, VPA, SIM, and device tokens without exposing raw PII.
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void loadDemo("geomap")}
                        className="k-card-interactive text-left p-5 flex items-start gap-4 border-[#10B981]/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                      >
                        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 text-[#6EE7B7] shrink-0">
                          <Globe2 className="w-5 h-5" />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#F1F5F9]">
                              Offline India &amp; Global Geo-Flow Map
                            </span>
                            <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full k-chip-success">
                              100% Offline
                            </span>
                          </div>
                          <p className="text-xs text-[#8A9BB3] leading-relaxed">
                            Trace inter-state money corridors, registered cyber-cell cases,
                            and cross-border off-ramp exits on air-gapped vector maps.
                          </p>
                        </div>
                      </button>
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
              className="pt-4 pb-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A9BB3]"
            >
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0F1624] border border-white/[0.07]">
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

      <ToastViewport />
    </div>
  );
}

export default App;
