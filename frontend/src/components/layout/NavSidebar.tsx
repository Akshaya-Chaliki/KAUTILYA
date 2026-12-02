import React, { useEffect, useState } from "react";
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
  Globe2,
  MessageSquareCode,
  Network,
  PlayCircle,
  ShieldBan,
  ShieldCheck,
  X,
} from "lucide-react";
import type { ScreenTab } from "../../hooks/useCaseData";

interface NavSidebarProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  counts?: Partial<Record<ScreenTab, number>>;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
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
    items: [{ id: "ingest", label: "Cases & Intake", icon: FolderUp }],
  },
  {
    id: "investigate",
    label: "Investigate",
    items: [
      { id: "alerts", label: "Alert Queue", icon: AlertTriangle },
      { id: "graph", label: "Money-Flow Graph", icon: GitFork },
      { id: "geomap", label: "Geo-Flow Map", icon: Globe2 },
      { id: "nexus", label: "Kautilya Nexus", icon: Network },
      { id: "replay", label: "Fund-Trail Replay", icon: PlayCircle },
      { id: "timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    id: "recover",
    label: "Recover",
    items: [
      { id: "freeze", label: "Freeze & What-If", icon: ShieldBan },
      { id: "refunds", label: "Victim Refunds", icon: Coins },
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
  mobileOpen = false,
  onCloseMobile,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (groupId: string) => {
    setCollapsed((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSelectTab = (tab: ScreenTab) => {
    onTabChange(tab);
    onCloseMobile?.();
  };

  const renderNavContent = () => (
    <nav role="tablist" aria-orientation="vertical" className="space-y-4">
      {NAV_GROUPS.map((group) => {
        const isCollapsed = Boolean(collapsed[group.id]);
        return (
          <div key={group.id} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={!isCollapsed}
              className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.09em] text-[#8A9BB3] hover:text-[#F1F5F9] rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
            >
              <span>{group.label}</span>
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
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
                      onClick={() => handleSelectTab(item.id)}
                      className={`w-full h-10 flex items-center justify-between gap-2 px-3 rounded-xl text-[13.5px] font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                        active
                          ? "k-selected-glass text-[#22D3EE]"
                          : "text-[#B6C4D8] hover:bg-white/[0.06] hover:text-[#F1F5F9] border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? "text-[#22D3EE]" : "text-[#8A9BB3]"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof count === "number" && (active || count > 0) && (
                        <span
                          data-testid={`nav-badge-${item.id}`}
                          className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            active
                              ? "k-chip-accent"
                              : "bg-white/[0.06] text-[#8A9BB3]"
                          }`}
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
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        aria-label="Investigation navigation"
        className="hidden lg:flex w-60 shrink-0 k-glass-1 border-r h-full overflow-y-auto px-3.5 py-5 flex-col gap-4 z-20"
      >
        {renderNavContent()}
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile investigation navigation"
          onClick={onCloseMobile}
          className="lg:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] h-full k-glass-3 k-drawer-enter border-r border-white/[0.12] px-4 py-4 overflow-y-auto flex flex-col gap-4 rounded-none rounded-r-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <span className="text-xs font-bold uppercase tracking-[0.1em] text-[#22D3EE]">
                War Room Navigation
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="p-1.5 rounded-lg bg-white/[0.06] text-[#B6C4D8] hover:text-[#F1F5F9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavContent()}
          </aside>
        </div>
      )}
    </>
  );
};
