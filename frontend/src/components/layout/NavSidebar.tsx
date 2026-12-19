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

/** Badges appear ONLY when officer action is required (alerts to review, approvals pending). */
const ACTION_BADGE_TABS: ReadonlySet<ScreenTab> = new Set<ScreenTab>([
  "alerts",
  "freeze",
]);

interface NavItemConfig {
  id: ScreenTab;
  label: string;
  ariaLabel?: string;
  icon: LucideIcon;
}

interface NavGroupConfig {
  id: string;
  step?: string;
  label: string;
  isAdvanced?: boolean;
  items: NavItemConfig[];
}

const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: "intake",
    step: "01",
    label: "Intake",
    items: [{ id: "ingest", label: "Cases & intake", icon: FolderUp }],
  },
  {
    id: "trace",
    step: "02",
    label: "Trace",
    items: [
      { id: "alerts", label: "Alert queue", icon: AlertTriangle },
      { id: "graph", label: "Money-flow graph", icon: GitFork },
      { id: "replay", label: "Fund-trail replay", icon: PlayCircle },
      { id: "timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    id: "review-freeze",
    step: "03",
    label: "Review & freeze",
    items: [
      {
        id: "freeze",
        label: "Freeze accounts",
        ariaLabel: "Freeze accounts (Freeze & What-If)",
        icon: ShieldBan,
      },
      {
        id: "refunds",
        label: "Refund shares",
        ariaLabel: "Refund shares (Victim Refunds)",
        icon: Banknote,
      },
      {
        id: "agents",
        label: "Checks & approvals",
        ariaLabel: "Checks & approvals (Agent Trace)",
        icon: Bot,
      },
    ],
  },
  {
    id: "evidence",
    step: "04",
    label: "Evidence",
    items: [
      {
        id: "evidence",
        label: "Evidence & audit",
        ariaLabel: "Evidence & audit (Evidence & Audit)",
        icon: ShieldCheck,
      },
      { id: "legal", label: "Legal RAG", icon: BookOpen },
    ],
  },
  {
    id: "intelligence",
    label: "Intelligence",
    isAdvanced: true,
    items: [
      { id: "copilot", label: "Copilot", icon: MessageSquareCode },
      { id: "geomap", label: "Geo-flow map", icon: Globe2 },
      { id: "nexus", label: "Kautilya Nexus", icon: Network },
      { id: "crypto", label: "Crypto watchlist", icon: Coins },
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
      className="flex w-full min-w-0 flex-col space-y-1"
    >
      {NAV_GROUPS.map((group, groupIdx) => {
        const isCollapsed = Boolean(collapsed[group.id]) && !compact;
        const groupHasActive = group.items.some((item) => item.id === activeTab);

        return (
          <div key={group.id} className="space-y-0.5">
            {groupIdx > 0 && (
              <div
                className={`border-t border-[var(--hairline)] ${group.isAdvanced ? "my-2.5" : "my-1.5"
                  }`}
              />
            )}

            {!compact && (
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between rounded-[var(--r-input)] px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] transition-colors duration-140 hover:text-[var(--ink)]"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {group.step && (
                    <span
                      className={`inline-flex h-4 min-w-[18px] items-center justify-center rounded px-1 font-mono text-[10px] font-semibold tabular-nums transition-colors ${groupHasActive
                        ? "bg-[var(--violet-tint)] text-[var(--violet)] border border-[var(--violet-border-30)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                        }`}
                    >
                      {group.step}
                    </span>
                  )}
                  <span
                    className={
                      groupHasActive ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"
                    }
                  >
                    {group.label}
                  </span>
                </span>
                {isCollapsed ? (
                  <ChevronRight
                    className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                    strokeWidth={1.6}
                  />
                ) : (
                  <ChevronDown
                    className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                    strokeWidth={1.6}
                  />
                )}
              </button>
            )}

            {!isCollapsed && (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const count = counts[item.id];
                  const needsAction =
                    ACTION_BADGE_TABS.has(item.id) &&
                    typeof count === "number" &&
                    count > 0;
                  const showActionBadge = needsAction && !compact;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      data-testid={`screen-${item.id}`}
                      aria-selected={active}
                      aria-label={item.ariaLabel ?? item.label}
                      title={
                        compact
                          ? needsAction
                            ? `${item.label}: ${count} need action`
                            : item.label
                          : undefined
                      }
                      onClick={() => handleSelectTab(item.id)}
                      className={`relative ${active
                        ? "glass-sidebar-item-active"
                        : "glass-sidebar-item"
                        } ${compact ? "!justify-center !px-0" : "justify-between"}`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-full bg-[var(--violet)]"
                        />
                      )}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${active
                            ? "text-[var(--violet)]"
                            : "text-[var(--ink-muted)]"
                            }`}
                          strokeWidth={active ? 1.8 : 1.5}
                        />
                        {!compact && (
                          <span className="truncate whitespace-nowrap">
                            {item.label}
                          </span>
                        )}
                      </span>
                      {showActionBadge && (
                        <span
                          data-testid={`nav-badge-${item.id}`}
                          className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full border border-[var(--gate-rule)] bg-[var(--gate-tint)] px-1.5 text-[11px] font-semibold tabular-nums text-[var(--gate-text)]"
                        >
                          {count}
                        </span>
                      )}
                      {needsAction && compact && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-[var(--gate-text)] ring-2 ring-[var(--sidebar)]"
                        />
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
      <aside
        aria-label="Investigation navigation"
        className={`app-sidebar glass-sidebar hidden flex-col justify-between gap-2 py-2.5 lg:flex z-20 ${railCollapsed ? "px-1.5" : "px-2.5"
          }`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto glass-sidebar-scroll pr-0.5">
          {renderNavContent(railCollapsed)}
        </div>

        <div className="pt-2 space-y-2">
          <div className="border-t border-[var(--hairline)]" />

          {!railCollapsed && (
            <div className="flex items-center justify-between rounded-[var(--r-input)] bg-[var(--surface-subtle)] border border-[var(--hairline)] px-2.5 py-1.5 text-[11px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--verified-text)]"
                />
                Local engine
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--verified-text)]">
                Offline
              </span>
            </div>
          )}

          <button
            type="button"
            data-testid="sidebar-collapse-btn"
            onClick={handleToggleRail}
            title={
              railCollapsed
                ? "Expand navigation rail"
                : "Collapse navigation rail"
            }
            aria-label={
              railCollapsed
                ? "Expand navigation rail"
                : "Collapse navigation rail"
            }
            className="flex h-8 w-full items-center justify-center gap-2 rounded-[var(--r-input)] text-[12px] font-medium text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            {railCollapsed ? (
              <ChevronRight className="h-4 w-4" strokeWidth={1.6} />
            ) : (
              <>
                <ChevronDown className="h-4 w-4 rotate-90" strokeWidth={1.6} />
                <span>Collapse rail</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile investigation navigation"
          onClick={onCloseMobile}
          className="fixed inset-0 z-50 flex bg-[var(--backdrop-scrim)] p-3 lg:hidden"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="k-float-glass k-drawer-enter flex h-full w-72 max-w-[85vw] flex-col gap-3 overflow-y-auto px-3 py-3.5"
          >
            <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-[var(--ink)]">
                  Investigation Workflow
                </span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="rounded-[var(--r-input)] bg-[var(--surface-subtle)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};