import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Clock,
  Coins,
  GitFork,
  MessageSquareCode,
  PlayCircle,
  Radio,
  ShieldBan,
  ShieldCheck,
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
    subtitle: "XAI risk triage",
    icon: AlertTriangle,
  },
  {
    id: "graph",
    step: "02",
    label: "Money-Flow Graph",
    subtitle: "Animated trail map",
    icon: GitFork,
  },
  {
    id: "replay",
    step: "03",
    label: "Fund-Trail Replay",
    subtitle: "Time progression",
    icon: PlayCircle,
  },
  {
    id: "freeze",
    step: "04",
    label: "Freeze & What-If",
    subtitle: "Golden-hour gate",
    icon: ShieldBan,
  },
  {
    id: "agents",
    step: "05",
    label: "Agent Trace",
    subtitle: "7-agent pipeline",
    icon: Bot,
  },
  {
    id: "evidence",
    step: "06",
    label: "Evidence & Audit",
    subtitle: "Hash chain + QR",
    icon: ShieldCheck,
  },
  {
    id: "crypto",
    step: "07",
    label: "Crypto Watchlist",
    subtitle: "VASP off-ramps",
    icon: Coins,
  },
  {
    id: "copilot",
    step: "08",
    label: "Copilot",
    subtitle: "Allow-list query",
    icon: MessageSquareCode,
  },
  {
    id: "legal",
    step: "09",
    label: "Legal RAG",
    subtitle: "Statute citations",
    icon: BookOpen,
  },
  {
    id: "timeline",
    step: "10",
    label: "Timeline",
    subtitle: "Network growth",
    icon: Clock,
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

  const activeMeta = TABS.find((t) => t.id === activeTab);

  return (
    <header className="bg-obsidian-950/95 border-b border-chrome-600/35 px-6 pt-3 pb-4 space-y-3.5">
      {/* Slim Command Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-chrome-400">
        <div className="flex items-center gap-2">
          <Radio className="w-3.5 h-3.5 text-crimson-500 animate-pulse" />
          <span className="text-chrome-200 font-semibold tracking-wide">
            FORENSIC COMMAND CENTER
          </span>
          <span className="text-chrome-600">/</span>
          <span className="text-crimson-300">
            {activeMeta ? `${activeMeta.step} · ${activeMeta.label}` : "Ready"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>MODEL: GLASS-BOX LOGISTIC + XGB SHAP</span>
          <span className="text-chrome-600">•</span>
          <span>LEDGER: INTEGER INR</span>
        </div>
      </div>

      {/* Executive KPI Ticker */}
      <div className="grid grid-cols-4 gap-3.5 tabular-nums">
        <div className="rounded-xl chrome-card border border-chrome-600/45 border-l-4 border-l-crimson-500 px-4 py-2.5">
          <div className="text-[10px] text-chrome-400 uppercase tracking-wider font-bold">
            Recoverable Held (M)
          </div>
          <div
            data-testid="kpi-recoverable"
            className="text-2xl font-black text-white mt-0.5 font-mono tracking-tight"
          >
            {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
          </div>
          <div className="text-[10px] text-chrome-400 mt-0.5">
            Frozen if actioned now
          </div>
        </div>

        <div className="rounded-xl chrome-card border border-chrome-600/45 px-4 py-2.5">
          <div className="text-[10px] text-chrome-400 uppercase tracking-wider font-bold">
            Recovery Share
          </div>
          <div
            data-testid="kpi-share"
            className="text-2xl font-black text-crimson-400 mt-0.5 font-mono tracking-tight"
          >
            {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
          </div>
          <div className="text-[10px] text-chrome-400 mt-0.5">
            Of total victim outflow
          </div>
        </div>

        <div className="rounded-xl chrome-card border border-chrome-600/45 px-4 py-2.5">
          <div className="text-[10px] text-chrome-400 uppercase tracking-wider font-bold">
            Top Collector Node
          </div>
          <div
            data-testid="kpi-top-collector"
            className="text-2xl font-black text-chrome-100 mt-0.5 font-mono tracking-tight"
          >
            {topCollector}
          </div>
          <div className="text-[10px] text-chrome-400 mt-0.5">
            Primary fund aggregator
          </div>
        </div>

        <div className="rounded-xl chrome-card border border-chrome-600/45 px-4 py-2.5">
          <div className="text-[10px] text-chrome-400 uppercase tracking-wider font-bold">
            Network Footprint
          </div>
          <div
            data-testid="kpi-topology"
            className="text-sm font-bold text-chrome-100 mt-1.5"
          >
            {graph ? (
              <span>
                {graph.nodes.length} nodes · {graph.edges.length} edges ·{" "}
                <span className="text-crimson-400">
                  {highRiskCount} high risk
                </span>
              </span>
            ) : (
              "—"
            )}
          </div>
          <div className="text-[10px] text-chrome-400 mt-1">
            Conserved transaction graph
          </div>
        </div>
      </div>

      {/* 10-Screen Segmented Workflow Bar (5x2 responsive grid) */}
      <nav
        aria-label="Primary investigation views"
        className="grid grid-cols-2 sm:grid-cols-5 gap-2"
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
              className={`group flex items-center gap-2.5 px-3 py-2 rounded-xl text-left border transition-all focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                isActive
                  ? "bg-gradient-to-r from-crimson-500/20 via-obsidian-850 to-obsidian-900 text-white border-crimson-500 shadow-laser"
                  : "bg-obsidian-900/90 text-chrome-300 hover:bg-obsidian-850 hover:text-white border-chrome-600/35"
              }`}
            >
              <div
                className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                  isActive
                    ? "bg-crimson-500 text-white border-crimson-400"
                    : "bg-obsidian-950 text-chrome-300 border-chrome-600/40 group-hover:border-chrome-400/50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span
                    className={`text-[9px] font-mono font-bold ${
                      isActive ? "text-crimson-300" : "text-chrome-500"
                    }`}
                  >
                    {tab.step}
                  </span>
                  <span className="text-xs font-bold truncate">
                    {tab.label}
                  </span>
                </div>
                <div className="text-[10px] text-chrome-400 truncate">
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
