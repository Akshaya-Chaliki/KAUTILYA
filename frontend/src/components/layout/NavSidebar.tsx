import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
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
  type LucideIcon,
} from "lucide-react";
import type { ScreenTab } from "../../hooks/useCaseData";

interface NavSidebarProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  counts?: Partial<Record<ScreenTab, number>>;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  railCollapsed?: boolean;
  onToggleRail?: () => void;
}

const NAV_GROUPS: {
  id: string;
  label: string;
  items: {
    id: ScreenTab;
    label: string;
    icon: LucideIcon;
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
      { id: "refunds", label: "Victim Refunds", icon: Banknote },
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
  railCollapsed: controlledRailCollapsed,
  onToggleRail,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [internalRailCollapsed, setInternalRailCollapsed] = useState(false);
  const railCollapsed = controlledRailCollapsed ?? internalRailCollapsed;
  const handleToggleRail =
    onToggleRail ?? (() => setInternalRailCollapsed((v) => !v));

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

  const renderNavContent = (compact = false) => (
    <nav
      role="tablist"
      aria-orientation="vertical"
      className="flex flex-col space-y-1 w-full min-w-0"
    >
      {NAV_GROUPS.map((group, groupIdx) => {
        const isCollapsed = Boolean(collapsed[group.id]) && !compact;
        return (
          <div key={group.id} className="space-y-0.5">
            {groupIdx > 0 && <div className="glass-group-divider my-1.5" />}
            {!compact && (
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!isCollapsed}
                className="w-full flex items-center justify-between px-2.5 pt-3 pb-1 text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-[6px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <span>{group.label}</span>
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
                )}
              </button>
            )}

            {!isCollapsed && (
              <div className="space-y-0.5">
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
                      title={compact ? item.label : undefined}
                      onClick={() => handleSelectTab(item.id)}
                      className={`${
                        active ? "glass-sidebar-item-active" : "glass-sidebar-item"
                      } ${compact ? "!justify-center !px-0" : "justify-between"}`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--accent)]"
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? "text-current" : "text-[var(--text-secondary)]"
                          }`}
                          strokeWidth={1.5}
                        />
                        {!compact && <span className="whitespace-nowrap">{item.label}</span>}
                      </span>
                      {!compact && typeof count === "number" && (active || count > 0) && (
                        <span
                          data-testid={`nav-badge-${item.id}`}
                          className={`font-mono tabular-nums glass-count-pill shrink-0 ${
                            active ? "glass-count-pill-active" : ""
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
      {/* Desktop Floating Frosted-Glass Sidebar (Grid Area: sidebar) */}
      <aside
        aria-label="Investigation navigation"
        className={`app-sidebar hidden lg:flex glass-sidebar glass-sidebar-scroll py-2.5 flex-col justify-between gap-2 z-20 ${
          railCollapsed ? "px-1.5" : "px-2.5"
        }`}
      >
        {renderNavContent(railCollapsed)}
        <div className="pt-2">
          <div className="glass-group-divider mb-2" />
          <button
            type="button"
            data-testid="sidebar-collapse-btn"
            onClick={handleToggleRail}
            title={railCollapsed ? "Expand navigation rail" : "Collapse navigation rail"}
            aria-label={railCollapsed ? "Expand navigation rail" : "Collapse navigation rail"}
            className="h-9 w-full flex items-center justify-center gap-2 rounded-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {railCollapsed ? (
              <ChevronRight className="w-[18px] h-[18px]" strokeWidth={1.6} />
            ) : (
              <>
                <ChevronDown className="w-[18px] h-[18px] rotate-90" strokeWidth={1.6} />
                <span>Collapse rail</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile investigation navigation"
          onClick={onCloseMobile}
          className="lg:hidden fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex p-3"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] h-full glass-sidebar glass-sidebar-scroll k-drawer-enter rounded-[var(--radius-card)] px-3.5 py-4 overflow-y-auto flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
              <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--link)]">
                Dashboard
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="p-1.5 rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <X className="w-[18px] h-[18px]" strokeWidth={1.6} />
              </button>
            </div>
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
