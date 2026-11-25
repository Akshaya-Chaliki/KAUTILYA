import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Cpu,
  Database,
  FolderUp,
  GitFork,
  Lock,
  PlayCircle,
  Scale,
  ShieldBan,
  ShieldCheck,
  X,
} from "lucide-react";
import { AgentPipelinePanel } from "./components/agents/AgentPipelinePanel";
import { AlertQueue } from "./components/alerts/AlertQueue";
import { LoginPage, type OperatorSession } from "./components/auth/LoginPage";
import { CopilotPanel } from "./components/copilot/CopilotPanel";
import { CryptoWatchlistPanel } from "./components/crypto/CryptoWatchlistPanel";
import { EvidenceAuditPanel } from "./components/evidence/EvidenceAuditPanel";
import { FreezeListPanel } from "./components/freeze/FreezeListPanel";
import { MoneyFlowGraph } from "./components/graph/MoneyFlowGraph";
import { IngestionStudio } from "./components/ingestion/IngestionStudio";
import { CommandShell } from "./components/layout/CommandShell";
import { LegalRagPanel } from "./components/legal/LegalRagPanel";
import { FundTrailReplay } from "./components/replay/FundTrailReplay";
import { NetworkTimelinePanel } from "./components/timeline/NetworkTimelinePanel";
import { useCaseData } from "./hooks/useCaseData";

export function App(): React.ReactElement {
  const [session, setSession] = useState<OperatorSession | null>(null);

  const {
    role,
    setRole,
    activeTab,
    setActiveTab,
    caseMeta,
    caseTitle,
    caseSourceSummary,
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

  const handleLogin = (nextSession: OperatorSession) => {
    setSession(nextSession);
    setRole(nextSession.role);
  };

  const handleLogout = () => {
    setSession(null);
  };

  const handleInspectAccount = (accountId: string) => {
    void selectAccount(accountId);
    setActiveTab("graph");
  };

  if (!session) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen hackathon-grid-bg text-chrome-100 flex flex-col">
      <CommandShell
        session={session}
        role={role}
        onRoleChange={setRole}
        onLogout={handleLogout}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        caseMeta={caseMeta}
        caseTitle={caseTitle}
        caseSourceSummary={caseSourceSummary}
        auditStatus={auditStatus}
        graph={graph}
        freezeList={freezeList}
        highRiskCount={highRiskCount}
        loading={loading}
        onLoadDemo={() => void loadDemo("alerts")}
        onResetCase={() => void resetCase()}
        presetsCount={presets.length}
      />

      <main className="flex-1 px-5 py-4 space-y-4 max-w-[1680px] w-full mx-auto">
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg bg-crimson-500/15 border border-crimson-500/50 px-4 py-3 text-sm text-red-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-crimson-400" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={clearError}
              className="text-red-300 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div
            data-testid="loading-state"
            className="rounded-2xl chrome-card border border-chrome-600/40 p-14 text-center space-y-4 max-w-lg mx-auto mt-10"
          >
            <div className="w-10 h-10 border-2 border-crimson-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="text-sm font-semibold text-chrome-100">
              Executing Kautilya Forensic Pipeline
            </div>
            <p className="text-xs text-chrome-400">
              Running conservation checks, SHAP attribution, graph centrality,
              crypto watchlist, Merkle tree, and 7-agent pipeline...
            </p>
          </div>
        ) : activeTab === "ingest" ? (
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
          <div className="rounded-2xl chrome-card border border-chrome-600/45 p-8 sm:p-10 max-w-5xl mx-auto mt-4 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-crimson-500/15 border border-crimson-500/45 text-[11px] font-mono font-semibold text-crimson-300">
                  <span>
                    OPERATOR: {session.operatorName.toUpperCase()} ({role.toUpperCase()})
                  </span>
                </div>
                <h2 className="text-3xl font-black text-white tracking-tight leading-tight">
                  Real-Time Mule Layering Detection & Golden-Hour Recovery
                </h2>
                <p className="text-sm text-chrome-300 leading-relaxed">
                  Launch the canonical Operation Golden Hour case, explore{" "}
                  {presets.length || 11} pre-built fraud typologies, or upload
                  your own banking CSVs, PDF statements, and FIR complaints.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void loadDemo("alerts")}
                  className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-crimson-600 via-crimson-500 to-crimson-400 hover:brightness-110 text-white font-extrabold text-sm px-6 py-4 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
                >
                  <Database className="w-4 h-4" />
                  <span>Load Demo Case</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("ingest")}
                  className="inline-flex items-center gap-2 rounded-xl bg-obsidian-900 hover:bg-obsidian-800 border border-chrome-600/55 hover:border-crimson-500/70 text-chrome-100 font-bold text-sm px-5 py-4 transition-all"
                >
                  <FolderUp className="w-4 h-4 text-crimson-400" />
                  <span>Custom Upload & Test Lab</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                {
                  icon: Cpu,
                  title: "Zero Cloud Dependency",
                  desc: "Air-gapped CPU inference",
                },
                {
                  icon: ShieldCheck,
                  title: "Integer Rupee Math",
                  desc: "Zero floating-point drift",
                },
                {
                  icon: Scale,
                  title: "Explainable XAI",
                  desc: "SHAP + TF-IDF statute RAG",
                },
                {
                  icon: Lock,
                  title: "Human Approval Gate",
                  desc: "SHA-256 + Merkle bundle",
                },
              ].map((pill) => {
                const Icon = pill.icon;
                return (
                  <div
                    key={pill.title}
                    className="rounded-xl bg-obsidian-950/90 border border-chrome-600/35 px-3.5 py-2.5 flex items-start gap-2.5"
                  >
                    <Icon className="w-4 h-4 text-crimson-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-chrome-100">
                        {pill.title}
                      </div>
                      <div className="text-[11px] text-chrome-400">
                        {pill.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="chrome-divider" />

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 text-xs">
              {[
                {
                  icon: AlertTriangle,
                  step: "01",
                  title: "Ingest & Triage",
                  desc: "Upload CSV/PDF/FIR or run synthetic rings; inspect ranked SHAP alerts.",
                },
                {
                  icon: GitFork,
                  step: "02",
                  title: "Money-Flow Graph",
                  desc: "Follow directional fund transfers to the top collector node.",
                },
                {
                  icon: PlayCircle,
                  step: "03",
                  title: "Replay & Agents",
                  desc: "Replay transactions in time order, inspect 7-agent traces & Merkle QR.",
                },
                {
                  icon: ShieldBan,
                  step: "04",
                  title: "Freeze Approval",
                  desc: "Query copilot, simulate delay leakage, and execute supervisor sign-off.",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.step}
                    className="rounded-xl bg-obsidian-950/80 border border-chrome-600/35 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4 text-crimson-400" />
                      <span className="font-mono text-[10px] font-bold text-chrome-400 px-1.5 py-0.5 rounded bg-obsidian-900 border border-chrome-600/35">
                        STEP {card.step}
                      </span>
                    </div>
                    <div className="font-bold text-chrome-100 text-sm">
                      {card.title}
                    </div>
                    <p className="text-chrome-400 leading-relaxed">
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
              <EvidenceAuditPanel evidence={evidenceAudit} />
            )}

            {activeTab === "crypto" && cryptoWatchlist && (
              <CryptoWatchlistPanel crypto={cryptoWatchlist} role={role} />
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
      </main>
    </div>
  );
}

export default App;
