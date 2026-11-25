import React from "react";
import {
  AlertTriangle,
  GitFork,
  PlayCircle,
  ShieldBan,
} from "lucide-react";
import type { FreezeListResponse, GraphResponse, Role } from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

interface HeaderProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  graph: GraphResponse | null;
  freezeList: FreezeListResponse | null;
  highRiskCount: number;
  role: Role;
}

const TABS: {
  id: ScreenTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: "alerts", label: "Alert Queue", icon: AlertTriangle },
  { id: "graph", label: "Money-Flow Graph", icon: GitFork },
  { id: "replay", label: "Fund-Trail Replay", icon: PlayCircle },
  { id: "freeze", label: "Freeze List & What-If", icon: ShieldBan },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  graph,
  freezeList,
  highRiskCount,
  role,
}) => {
  const topCollector = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  return (
    <header className="bg-navy-900/90 border-b border-navy-700/80 px-6 py-4 space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-4 gap-4">
        <div className="rounded-xl bg-navy-950/90 border border-navy-700/80 px-4 py-3">
          <div className="text-xs text-slate-400 uppercase tracking-wide">
            Recoverable Held Amount (M)
          </div>
          <div
            data-testid="kpi-recoverable"
            className="text-xl font-bold text-gold-400 mt-1 font-mono"
          >
            {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
          </div>
        </div>

        <div className="rounded-xl bg-navy-950/90 border border-navy-700/80 px-4 py-3">
          <div className="text-xs text-slate-400 uppercase tracking-wide">
            Recovery Share
          </div>
          <div
            data-testid="kpi-share"
            className="text-xl font-bold text-teal-400 mt-1 font-mono"
          >
            {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
          </div>
        </div>

        <div className="rounded-xl bg-navy-950/90 border border-navy-700/80 px-4 py-3">
          <div className="text-xs text-slate-400 uppercase tracking-wide">
            Top Collector Node
          </div>
          <div
            data-testid="kpi-top-collector"
            className="text-xl font-bold text-white mt-1 font-mono"
          >
            {topCollector}
          </div>
        </div>

        <div className="rounded-xl bg-navy-950/90 border border-navy-700/80 px-4 py-3">
          <div className="text-xs text-slate-400 uppercase tracking-wide">
            Topology & Alerts
          </div>
          <div
            data-testid="kpi-topology"
            className="text-sm font-semibold text-slate-200 mt-1.5"
          >
            {graph ? (
              <span>
                {graph.nodes.length} nodes · {graph.edges.length} edges ·{" "}
                <span className="text-risk-high">{highRiskCount} high risk</span>
              </span>
            ) : (
              "—"
            )}
          </div>
        </div>
      </div>

      {/* Screen Navigation */}
      <nav aria-label="Primary investigation views" className="flex gap-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                isActive
                  ? "bg-teal-500/20 text-teal-400 border border-teal-500/50"
                  : "bg-navy-950/60 text-slate-300 hover:bg-navy-800 border border-navy-700/70"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
};
