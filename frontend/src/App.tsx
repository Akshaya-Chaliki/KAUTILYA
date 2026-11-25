import React, { useMemo } from "react";
import { AlertCircle, Database, X } from "lucide-react";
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
              className="rounded-xl bg-obsidian-900 border border-chrome-600/40 p-12 text-center space-y-3"
            >
              <div className="w-8 h-8 border-2 border-crimson-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-chrome-300">
                Running Kautilya pipeline on demo case...
              </p>
            </div>
          ) : !caseMeta ? (
            <div className="rounded-xl bg-obsidian-900 border border-chrome-600/45 p-12 text-center max-w-xl mx-auto mt-10 space-y-4 shadow-chrome">
              <div className="w-12 h-12 rounded-xl bg-crimson-500/15 border border-crimson-500/45 flex items-center justify-center mx-auto text-crimson-400 shadow-laser">
                <Database className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-chrome-100">
                No Investigation Case Loaded
              </h2>
              <p className="text-sm text-chrome-400">
                Load the synthetic 13-account, 14-transaction layering demo case
                from the backend API to inspect risk alerts, trace money flows,
                replay transactions, and review golden-hour freeze orders.
              </p>
              <button
                type="button"
                onClick={() => void loadDemo()}
                className="inline-flex items-center gap-2 rounded-lg bg-crimson-500 hover:bg-crimson-400 text-white font-semibold text-sm px-5 py-2.5 shadow-laser transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-400"
              >
                <Database className="w-4 h-4" />
                <span>Load Demo Case</span>
              </button>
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
