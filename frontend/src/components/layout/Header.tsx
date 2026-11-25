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
  step: string;
  label: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: "alerts",
    step: "01",
    label: "Alert Queue",
    subtitle: "SHAP-ranked risk list",
    icon: AlertTriangle,
  },
  {
    id: "graph",
    step: "02",
    label: "Money-Flow Graph",
    subtitle: "Interactive trail & inspector",
    icon: GitFork,
  },
  {
    id: "replay",
    step: "03",
    label: "Fund-Trail Replay",
    subtitle: "Chronological step trace",
    icon: PlayCircle,
  },
  {
    id: "freeze",
    step: "04",
    label: "Freeze List & What-If",
    subtitle: "Golden-hour approval gate",
    icon: ShieldBan,
  },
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
    <header className="bg-obsidian-900/95 border-b border-chrome-600/40 px-6 py-4 space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-xl obsidian-glass border border-chrome-600/45 border-t-2 border-t-crimson-500/80 px-4 py-3">
          <div className="text-[11px] text-chrome-400 uppercase tracking-wider font-semibold">
            Recoverable Held Amount (M)
          </div>
          <div
            data-testid="kpi-recoverable"
            className="text-2xl font-extrabold text-chrome-100 mt-1 font-mono tracking-tight"
          >
            {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
          </div>
          <div className="text-[11px] text-chrome-500 mt-0.5">
            Held across intermediary accounts
          </div>
        </div>

        <div className="rounded-xl obsidian-glass border border-chrome-600/45 border-t-2 border-t-chrome-300/60 px-4 py-3">
          <div className="text-[11px] text-chrome-400 uppercase tracking-wider font-semibold">
            Recovery Share
          </div>
          <div
            data-testid="kpi-share"
            className="text-2xl font-extrabold text-crimson-400 mt-1 font-mono tracking-tight"
          >
            {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
          </div>
          <div className="text-[11px] text-chrome-500 mt-0.5">
            Proportion of total victim outflow
          </div>
        </div>

        <div className="rounded-xl obsidian-glass border border-chrome-600/45 border-t-2 border-t-chrome-300/60 px-4 py-3">
          <div className="text-[11px] text-chrome-400 uppercase tracking-wider font-semibold">
            Top Collector Node
          </div>
          <div
            data-testid="kpi-top-collector"
            className="text-2xl font-extrabold text-chrome-100 mt-1 font-mono tracking-tight"
          >
            {topCollector}
          </div>
          <div className="text-[11px] text-chrome-500 mt-0.5">
            Highest weighted inflow aggregator
          </div>
        </div>

        <div className="rounded-xl obsidian-glass border border-chrome-600/45 border-t-2 border-t-chrome-300/60 px-4 py-3">
          <div className="text-[11px] text-chrome-400 uppercase tracking-wider font-semibold">
            Topology & Alerts
          </div>
          <div
            data-testid="kpi-topology"
            className="text-sm font-semibold text-chrome-100 mt-1.5"
          >
            {graph ? (
              <span>
                {graph.nodes.length} nodes · {graph.edges.length} edges ·{" "}
                <span className="text-crimson-400 font-bold">
                  {highRiskCount} high risk
                </span>
              </span>
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] text-chrome-500 mt-1.5">
            Verified directed money-flow graph
          </div>
        </div>
      </div>

      {/* Numbered Forensic Workflow Navigation */}
      <nav
        aria-label="Primary investigation views"
        className="grid grid-cols-4 gap-3"
      >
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
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left border transition-all focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                isActive
                  ? "bg-gradient-to-r from-crimson-500/20 to-obsidian-850 text-white border-crimson-500 shadow-laser"
                  : "bg-obsidian-950/90 text-chrome-300 hover:bg-obsidian-800 hover:text-chrome-100 border-chrome-600/40"
              }`}
            >
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  isActive
                    ? "bg-crimson-500 text-white border-crimson-400"
                    : "bg-obsidian-900 text-chrome-300 border-chrome-600/45"
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      isActive ? "text-crimson-300" : "text-chrome-500"
                    }`}
                  >
                    {tab.step}
                  </span>
                  <span className="text-sm font-semibold truncate">
                    {tab.label}
                  </span>
                </div>
                <div className="text-[11px] text-chrome-400 truncate">
                  {tab.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </nav>
    </header>
  );
};
