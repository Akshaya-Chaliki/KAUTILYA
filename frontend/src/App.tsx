import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Database,
  FolderUp,
  GitFork,
  PlayCircle,
  ShieldBan,
  X,
} from "lucide-react";
import { AgentPipelinePanel } from "./components/agents/AgentPipelinePanel";
import { AlertQueue } from "./components/alerts/AlertQueue";
import { LoginPage, type OperatorSession } from "./components/auth/LoginPage";
import { GuidedDemoOverlay } from "./components/common/GuidedDemoOverlay";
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
import { FundTrailReplay } from "./components/replay/FundTrailReplay";
import { NetworkTimelinePanel } from "./components/timeline/NetworkTimelinePanel";
import { useCaseData, type ScreenTab } from "./hooks/useCaseData";

export function App(): React.ReactElement {
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [guidedOpen, setGuidedOpen] = useState(false);

  const {
    role,
    setRole,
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
  } = useCaseData("supervisor");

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
      crypto: cryptoWatchlist?.matched_count,
    }),
    [presets.length, highRiskCount, graph?.nodes.length, freezeList?.freeze_list.length, cryptoWatchlist?.matched_count]
  );

  const handleLogin = (nextSession: OperatorSession) => {
    setSession(nextSession);
    setRole(nextSession.role);
  };

  const handleLogout = () => {
    setSession(null);
    setGuidedOpen(false);
  };

  const handleInspectAccount = (accountId: string) => {
    void selectAccount(accountId);
    setActiveTab("graph");
  };

  if (!session) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const showFullKpi =
    caseMeta && (activeTab === "alerts" || activeTab === "freeze");
  const showSlimSummary =
    caseMeta &&
    activeTab !== "alerts" &&
    activeTab !== "freeze" &&
    activeTab !== "evidence";

  return (
    <div className="h-screen overflow-hidden bg-[#0B0F17] text-[#F1F5F9] flex flex-col">
      <TopHeader
        session={session}
        role={role}
        onRoleChange={setRole}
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
        onOpenGuidedDemo={() => setGuidedOpen(true)}
      />

      <WorkflowStepper activeTab={activeTab} onTabChange={setActiveTab} />

      <div className="flex flex-1 min-h-0 overflow-hidden">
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
                          Load the canonical Operation Golden Hour case, explore{" "}
                          {presets.length || 11} pre-built fraud typologies, or
                          upload bank CSVs, PDFs, and complaint narratives.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void loadDemo("alerts")}
                          className="k-btn-primary px-5"
                        >
                          <Database className="w-4 h-4" />
                          <span>Load Demo Case</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("ingest")}
                          className="k-btn-secondary px-5"
                        >
                          <FolderUp className="w-4 h-4 text-[#22D3EE]" />
                          <span>Open Case Vault & Upload</span>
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
                          desc: "Follow directional fund flows and SHAP explanations to collector Z.",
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
                      <AlertQueue
                        alerts={alerts.alerts}
                        topCollector={graph?.top_collector ?? ""}
                        role={role}
                        selectedAccountId={selectedAccountId}
                        onInspectAccount={handleInspectAccount}
                      />
                    )}

                    {activeTab === "graph" && graph && (
                      <MoneyFlowGraph
                        graph={graph}
                        role={role}
                        selectedAccountId={selectedAccountId}
                        selectedAccountDetail={selectedAccountDetail}
                        accountDetailLoading={accountDetailLoading}
                        onSelectAccount={(id) => void selectAccount(id)}
                      />
                    )}

                    {activeTab === "replay" && replay && (
                      <FundTrailReplay
                        replay={replay}
                        accountTypes={accountTypesMap}
                        role={role}
                      />
                    )}

                    {activeTab === "freeze" && freezeList && (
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
                      />
                    )}

                    {activeTab === "agents" && agentsTrace && (
                      <AgentPipelinePanel
                        agentsTrace={agentsTrace}
                        role={role}
                        onGoToFreezeGate={() => setActiveTab("freeze")}
                      />
                    )}

                    {activeTab === "evidence" && evidenceAudit && (
                      <EvidenceAuditPanel
                        evidence={evidenceAudit}
                        onVerifyChain={refreshAudit}
                      />
                    )}

                    {activeTab === "crypto" && cryptoWatchlist && (
                      <CryptoWatchlistPanel
                        crypto={cryptoWatchlist}
                        role={role}
                      />
                    )}

                    {activeTab === "copilot" && (
                      <CopilotPanel
                        result={copilotResult}
                        loading={copilotLoading}
                        role={role}
                        onRunQuery={executeCopilot}
                        onHighlightInGraph={handleInspectAccount}
                      />
                    )}

                    {activeTab === "legal" && alerts && (
                      <LegalRagPanel
                        legalRag={legalRag}
                        alerts={alerts.alerts}
                        loading={legalLoading}
                        role={role}
                        onFetchForAccount={fetchLegalForAccount}
                        onSearchQuery={searchLegalQuery}
                      />
                    )}

                    {activeTab === "timeline" && replay && (
                      <NetworkTimelinePanel
                        replay={replay}
                        accountTypes={accountTypesMap}
                        role={role}
                      />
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
                Synthetic demo data - no real persons or institutions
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
    </div>
  );
}

export default App;
