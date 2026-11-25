import React, { useMemo } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Database,
  GitFork,
  PlayCircle,
  ShieldBan,
  X,
} from "lucide-react";
import { AlertQueue } from "./components/alerts/AlertQueue";
import { FreezeListPanel } from "./components/freeze/FreezeListPanel";
import { MoneyFlowGraph } from "./components/graph/MoneyFlowGraph";
import { Header } from "./components/layout/Header";
import { Sidebar } from "./components/layout/Sidebar";
import { FundTrailReplay } from "./components/replay/FundTrailReplay";
import { useCaseData } from "./hooks/useCaseData";

export function App(): React.ReactElement {
  const {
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

  const handleInspectFromAlert = (accountId: string) => {
    void selectAccount(accountId);
    setActiveTab("graph");
  };

  return (
    <div className="min-h-screen bg-obsidian-950 text-chrome-100 flex">
      <Sidebar
        role={role}
        onRoleChange={setRole}
        caseMeta={caseMeta}
        auditStatus={auditStatus}
        loading={loading}
        onLoadDemo={() => void loadDemo()}
        onResetCase={() => void resetCase()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          graph={graph}
          freezeList={freezeList}
          highRiskCount={highRiskCount}
          role={role}
        />

        <main className="flex-1 p-6 overflow-y-auto space-y-5">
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
              className="rounded-xl obsidian-glass border border-chrome-600/40 p-12 text-center space-y-3"
            >
              <div className="w-8 h-8 border-2 border-crimson-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-chrome-300">
                Running Kautilya pipeline on demo case...
              </p>
            </div>
          ) : !caseMeta ? (
            <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-10 max-w-4xl mx-auto mt-6 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-6">
                <div className="space-y-3 max-w-xl">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-crimson-500/15 border border-crimson-500/40 text-xs font-semibold text-crimson-300">
                    <span>Follow the money · Explain every step · Human sign-off</span>
                  </div>
                  <h2 className="text-2xl font-extrabold text-chrome-100 tracking-tight">
                    Ready to Trace a Fraud Layering Network
                  </h2>
                  <p className="text-sm text-chrome-400 leading-relaxed">
                    Load the verified demo fraud case from the FastAPI backend to
                    inspect SHAP-explained alerts, explore animated money-flow
                    movement lines, replay transactions chronologically, and test
                    golden-hour freeze interventions.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void loadDemo()}
                  className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-crimson-600 to-crimson-500 hover:from-crimson-500 hover:to-crimson-400 text-white font-bold text-sm px-6 py-3.5 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400 shrink-0"
                >
                  <Database className="w-4 h-4" />
                  <span>Load Demo Case</span>
                </button>
              </div>

              <div className="chrome-divider" />

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                {[
                  {
                    icon: AlertTriangle,
                    step: "Step 01",
                    title: "Alert Queue",
                    desc: "Review risk scores, fired AML rules, and SHAP feature bars.",
                  },
                  {
                    icon: GitFork,
                    step: "Step 02",
                    title: "Money-Flow Graph",
                    desc: "Follow animated transfer paths to collector Z and inspect legal citations.",
                  },
                  {
                    icon: PlayCircle,
                    step: "Step 03",
                    title: "Fund-Trail Replay",
                    desc: "Step through hops in time order with exact rupee balances.",
                  },
                  {
                    icon: ShieldBan,
                    step: "Step 04",
                    title: "Freeze Approval",
                    desc: "Simulate delay loss and record supervisor-signed freeze orders.",
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.step}
                      className="rounded-xl bg-obsidian-950 border border-chrome-600/35 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between text-crimson-400">
                        <Icon className="w-4 h-4" />
                        <span className="font-mono text-[10px] text-chrome-500">
                          {card.step}
                        </span>
                      </div>
                      <div className="font-semibold text-chrome-100">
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
                  onInspectAccount={handleInspectFromAlert}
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
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
