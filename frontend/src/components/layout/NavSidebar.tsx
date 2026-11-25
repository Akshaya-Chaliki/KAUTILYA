import React, { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  FolderUp,
  GitFork,
  MessageSquareCode,
  PlayCircle,
  ShieldBan,
  ShieldCheck,
} from "lucide-react";
import type { ScreenTab } from "../../hooks/useCaseData";

interface NavSidebarProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  counts?: Partial<Record<ScreenTab, number>>;
}

const NAV_GROUPS: {
  id: string;
  label: string;
  items: {
    id: ScreenTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[];
}[] = [
  {
    id: "intake",
    label: "Intake",
    items: [{ id: "ingest", label: "Ingestion", icon: FolderUp }],
  },
  {
    id: "investigate",
    label: "Investigate",
    items: [
      { id: "alerts", label: "Alert Queue", icon: AlertTriangle },
      { id: "graph", label: "Money-Flow Graph", icon: GitFork },
      { id: "replay", label: "Fund-Trail Replay", icon: PlayCircle },
      { id: "timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    id: "recover",
    label: "Recover",
    items: [
      { id: "freeze", label: "Freeze & What-If", icon: ShieldBan },
      { id: "crypto", label: "Crypto Watchlist", icon: Coins },
      { id: "copilot", label: "Copilot", icon: MessageSquareCode },
    ],
  },
  {
    id: "governance",
    label: "Governance",
    items: [
      { id: "agents", label: "Agent Trace", icon: Bot },
      { id: "legal", label: "Legal RAG", icon: BookOpen },
      { id: "evidence", label: "Evidence & Audit", icon: ShieldCheck },
    ],
  },
];

export const NavSidebar: React.FC<NavSidebarProps> = ({
  activeTab,
  onTabChange,
  counts = {},
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleGroup = (groupId: string) => {
    setCollapsed((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  return (
    <aside
      aria-label="Investigation navigation"
      className="w-60 shrink-0 bg-[#121826] border-r border-white/[0.06] sticky top-[112px] h-[calc(100vh-112px)] overflow-y-auto px-4 py-5 flex flex-col gap-4"
    >
      <nav role="tablist" aria-orientation="vertical" className="space-y-4">
        {NAV_GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsed[group.id]);
          return (
            <div key={group.id} className="space-y-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!isCollapsed}
                className="w-full flex items-center justify-between px-2.5 py-1 text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9] rounded-lg transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
              >
                <span>{group.label}</span>
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {!isCollapsed && (
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const count = counts[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onTabChange(item.id)}
                        className={`w-full h-10 flex items-center justify-between gap-2 px-3 rounded-xl text-sm font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE] ${
                          active
                            ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/45"
                            : "text-[#CBD5E1] hover:bg-[#1A2233] hover:text-[#F1F5F9] border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? "text-[#22D3EE]" : "text-[#94A3B8]"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {active && typeof count === "number" && (
                          <span
                            data-testid={`nav-badge-${item.id}`}
                            className="font-mono text-xs font-semibold px-2 py-0.5 rounded-full bg-[#22D3EE]/20 text-[#22D3EE] shrink-0"
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
};
