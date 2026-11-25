import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Check,
  Clock,
  Coins,
  Database,
  FolderUp,
  GitFork,
  LogOut,
  MessageSquareCode,
  PlayCircle,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  AuditVerifyResponse,
  CaseLoadResponse,
  FreezeListResponse,
  GraphResponse,
  Role,
} from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import type { OperatorSession } from "../auth/LoginPage";

interface CommandShellProps {
  session: OperatorSession;
  role: Role;
  onRoleChange: (role: Role) => void;
  onLogout: () => void;
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  caseMeta: CaseLoadResponse | null;
  caseTitle: string;
  caseSourceSummary: string;
  auditStatus: AuditVerifyResponse | null;
  graph: GraphResponse | null;
  freezeList: FreezeListResponse | null;
  highRiskCount: number;
  loading: boolean;
  onLoadDemo: () => void;
  onResetCase: () => void;
  presetsCount: number;
}

const PHASE_GROUPS: {
  group: string;
  items: {
    id: ScreenTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[];
}[] = [
  {
    group: "INTAKE & LAB",
    items: [{ id: "ingest", label: "Ingestion & Cases", icon: FolderUp }],
  },
  {
    group: "TRIAGE & GRAPH",
    items: [
      { id: "alerts", label: "Alert Queue", icon: AlertTriangle },
      { id: "graph", label: "Money-Flow Graph", icon: GitFork },
      { id: "replay", label: "Fund-Trail Replay", icon: PlayCircle },
      { id: "timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    group: "RECOVERY & AI",
    items: [
      { id: "freeze", label: "Freeze & What-If", icon: ShieldBan },
      { id: "crypto", label: "Crypto Watchlist", icon: Coins },
      { id: "copilot", label: "Copilot", icon: MessageSquareCode },
    ],
  },
  {
    group: "GOVERNANCE",
    items: [
      { id: "agents", label: "Agent Trace", icon: Bot },
      { id: "legal", label: "Legal RAG", icon: BookOpen },
      { id: "evidence", label: "Evidence & Audit", icon: ShieldCheck },
    ],
  },
];

export const CommandShell: React.FC<CommandShellProps> = ({
  session,
  role,
  onRoleChange,
  onLogout,
  activeTab,
  onTabChange,
  caseMeta,
  caseTitle,
  caseSourceSummary,
  auditStatus,
  graph,
  freezeList,
  highRiskCount,
  loading,
  onLoadDemo,
  onResetCase,
  presetsCount,
}) => {
  const topCollector = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  return (
    <header className="bg-obsidian-950/95 border-b border-chrome-600/35 sticky top-0 z-30 backdrop-blur-md">
      {/* Row 1: Unified Tactical Top Command Dock */}
      <div className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-chrome-600/25">
        {/* Left: Emblem + Active Case Pill */}
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative h-8 w-8 rounded-lg bg-gradient-to-br from-crimson-500/45 via-obsidian-850 to-obsidian-950 border border-crimson-500/80 flex items-center justify-center text-white font-black text-base shadow-laser">
              K
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-crimson-500" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black tracking-[0.18em] text-white">
                  KAUTILYA
                </span>
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-crimson-500/20 text-crimson-300 border border-crimson-500/45">
                  WAR ROOM
                </span>
              </div>
              <div className="text-[10px] font-mono text-chrome-400">
                AIR-GAPPED • INTEGER INR
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-chrome-600/40 hidden sm:block" />

          <div className="hidden md:flex items-center gap-2 rounded-lg bg-obsidian-900 border border-chrome-600/40 px-3 py-1.5 text-xs min-w-0">
            <Radio className="w-3.5 h-3.5 text-crimson-500 shrink-0" />
            <span className="font-bold text-white truncate max-w-[220px]">
              {caseMeta ? caseTitle : "Standby — Select or Upload Case"}
            </span>
            {caseMeta && (
              <span className="text-[10px] font-mono text-chrome-400 truncate max-w-[160px]">
                • {caseSourceSummary}
              </span>
            )}
          </div>
        </div>

        {/* Right: Quick Case Controls, Hash-Chain Badge, Operator Clearance & Sign Out */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => onTabChange("ingest")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian-900 hover:bg-obsidian-800 border border-chrome-600/50 hover:border-crimson-500/70 px-3 py-1.5 text-xs font-semibold text-chrome-100"
          >
            <FolderUp className="w-3.5 h-3.5 text-crimson-400" />
            <span>Upload / Cases ({presetsCount})</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-crimson-600 to-crimson-500 hover:brightness-110 disabled:opacity-50 px-3 py-1.5 text-xs font-extrabold text-white shadow-laser"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{loading ? "Loading..." : "Load Demo Case"}</span>
          </button>

          {caseMeta && (
            <button
              type="button"
              disabled={loading}
              onClick={onResetCase}
              title="Reset Case"
              className="inline-flex items-center gap-1 rounded-lg bg-obsidian-900 hover:bg-obsidian-800 border border-chrome-600/45 px-2.5 py-1.5 text-xs text-chrome-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Case</span>
            </button>
          )}

          {/* Hash-Chain Custody Badge */}
          <div
            data-testid="hash-chain-badge"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              auditStatus?.valid
                ? "bg-emerald-500/10 border-emerald-500/45 text-emerald-300"
                : "bg-crimson-500/15 border-crimson-500/55 text-crimson-200"
            }`}
          >
            {auditStatus?.valid ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-crimson-400 shrink-0" />
            )}
            <span>
              {auditStatus?.valid ? "Hash Chain Verified" : "Chain Check Pending"}
            </span>
            {auditStatus && (
              <span className="font-mono text-[10px] opacity-80 flex items-center gap-0.5">
                {auditStatus.valid ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <X className="w-3 h-3" />
                )}
                {auditStatus.total_records}
              </span>
            )}
          </div>

          {/* Operator Session & Live RBAC Switch */}
          <div className="flex items-center gap-1.5 rounded-lg bg-obsidian-900 border border-chrome-600/45 pl-2.5 pr-1 py-1">
            <span className="text-[11px] font-semibold text-white hidden xl:inline">
              {session.operatorName}
            </span>
            <select
              id="role-selector"
              aria-label="Active Role"
              value={role}
              onChange={(e) => onRoleChange(e.target.value as Role)}
              className="rounded bg-obsidian-950 border border-chrome-600/50 px-2 py-0.5 text-[11px] font-mono text-crimson-300 focus:outline-none focus:ring-1 focus:ring-crimson-500"
            >
              <option value="supervisor">supervisor</option>
              <option value="investigator">investigator</option>
              <option value="viewer">viewer (masked)</option>
            </select>
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1 text-chrome-400 hover:text-white rounded hover:bg-obsidian-800"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Compact Executive Telemetry Ribbon */}
      <div className="px-5 py-2 bg-obsidian-900/70 border-b border-chrome-600/25 flex flex-wrap items-center justify-between gap-4 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-chrome-400">
              Recoverable Held (M):
            </span>
            <span
              data-testid="kpi-recoverable"
              className="text-base font-black font-mono text-white"
            >
              {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
            </span>
          </div>

          <div className="h-4 w-px bg-chrome-600/35" />

          <div className="flex items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-chrome-400">
              Golden-Hour Share:
            </span>
            <span
              data-testid="kpi-share"
              className="text-base font-black font-mono text-chrome-100"
            >
              {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
            </span>
          </div>

          <div className="h-4 w-px bg-chrome-600/35" />

          <div className="flex items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-chrome-400">
              Top Collector:
            </span>
            <span
              data-testid="kpi-top-collector"
              className="text-base font-black font-mono text-crimson-400"
            >
              {topCollector}
            </span>
          </div>

          <div className="h-4 w-px bg-chrome-600/35" />

          <div className="flex items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-chrome-400">
              Topology:
            </span>
            <span
              data-testid="kpi-topology"
              className="text-xs font-mono font-bold text-chrome-200"
            >
              {graph
                ? `${graph.nodes.length} nodes · ${graph.edges.length} edges`
                : "0 nodes · 0 edges"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="text-crimson-300 font-semibold">
            {highRiskCount} HIGH RISK
          </span>
          <span className="text-chrome-600">|</span>
          <span className="text-chrome-400">
            BADGE {session.badgeId}
          </span>
        </div>
      </div>

      {/* Row 3: 4-Stage Grouped Navigation Ribbon */}
      <nav
        aria-label="Investigation phases"
        role="tablist"
        className="px-5 py-2 flex flex-wrap items-center gap-3 overflow-x-auto"
      >
        {PHASE_GROUPS.map((group, gIdx) => (
          <React.Fragment key={group.group}>
            {gIdx > 0 && <div className="h-5 w-px bg-chrome-600/30 shrink-0" />}
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-chrome-500 mr-1 hidden xl:inline">
                {group.group}
              </span>
              {group.items.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onTabChange(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all border ${
                      active
                        ? "bg-crimson-500/20 border-crimson-500/75 text-white shadow-laser"
                        : "bg-obsidian-900/60 border-chrome-600/30 text-chrome-300 hover:text-white hover:border-chrome-500/60"
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        active ? "text-crimson-400" : "text-chrome-400"
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </React.Fragment>
        ))}
      </nav>
    </header>
  );
};
