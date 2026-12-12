import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  Bot,
  Clock,
  Coins,
  Compass,
  Database,
  FolderUp,
  Gauge,
  GitFork,
  Globe2,
  MessageSquareCode,
  Network,
  PlayCircle,
  Search,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import type { CasePresetSummary, Role } from "../../api/types";
import rawDirectory from "../../data/entity_directory.json";
import type { ScreenTab } from "../../hooks/useCaseData";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";

interface CommandItem {
  id: string;
  category: "Screen" | "Entity" | "Scenario" | "Action";
  label: string;
  sublabel?: string;
  keywords: string;
  icon: React.FC<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  role: Role;
  presets: CasePresetSummary[];
  activeTotalRecoverable?: number | null;
  onNavigateTab: (tab: ScreenTab) => void;
  onInspectAccount: (accountId: string) => void;
  onLoadDemo: () => void;
  onLoadPreset: (presetId: string) => void;
  onOpenGuidedDemo: () => void;
  performanceMode: boolean;
  onTogglePerformanceMode: () => void;
}

const SCREEN_COMMANDS: {
  tab: ScreenTab;
  label: string;
  sublabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
    { tab: "ingest", label: "Cases and intake", sublabel: "Open or import case ledgers", icon: FolderUp },
    { tab: "alerts", label: "Alert queue", sublabel: "Ranked high-risk accounts and flag reasons", icon: AlertTriangle },
    { tab: "graph", label: "Money-flow graph", sublabel: "Directed network and node inspector", icon: GitFork },
    { tab: "geomap", label: "Geo-flow map", sublabel: "Offline inter-state and cross-border trails", icon: Globe2 },
    { tab: "nexus", label: "Kautilya Nexus", sublabel: "Multi-state salted-hash correlation", icon: Network },
    { tab: "replay", label: "Fund-trail replay", sublabel: "Chronological transfer playback", icon: PlayCircle },
    { tab: "timeline", label: "Timeline", sublabel: "Temporal account and transfer scrubber", icon: Clock },
    { tab: "freeze", label: "Freeze accounts", sublabel: "Freeze requests, decay curve, and hold clock", icon: ShieldBan },
    { tab: "refunds", label: "Refund shares", sublabel: "Exact fraction victim refund attribution", icon: Banknote },
    { tab: "crypto", label: "Crypto watchlist", sublabel: "Off-ramp registry matches and STR draft", icon: Coins },
    { tab: "copilot", label: "Copilot", sublabel: "Read-only structured graph query console", icon: MessageSquareCode },
    { tab: "agents", label: "Checks and approvals", sublabel: "Automated checks and human sign-off gate", icon: Bot },
    { tab: "legal", label: "Legal RAG", sublabel: "BNSS, PMLA, BSA, and IT Act provisions", icon: BookOpen },
    { tab: "evidence", label: "Evidence and audit", sublabel: "SHA-256 hash chain and Merkle verification", icon: ShieldCheck },
  ];

const ENTITY_IDS = Object.keys(rawDirectory).filter((k) => !k.startsWith("_"));

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  role,
  presets,
  activeTotalRecoverable = null,
  onNavigateTab,
  onInspectAccount,
  onLoadDemo,
  onLoadPreset,
  onOpenGuidedDemo,
  performanceMode,
  onTogglePerformanceMode,
}) => {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIdx(0);
      return;
    }
    const opener = document.activeElement as HTMLElement | null;
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(id);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];

    for (const sc of SCREEN_COMMANDS) {
      items.push({
        id: `screen-${sc.tab}`,
        category: "Screen",
        label: sc.label,
        sublabel: sc.sublabel,
        keywords: `${sc.label} ${sc.tab} ${sc.sublabel}`.toLowerCase(),
        icon: sc.icon,
        onSelect: () => {
          onNavigateTab(sc.tab);
          onClose();
        },
      });
    }

    for (const entityId of ENTITY_IDS) {
      const info = getEntityDisplay(entityId, role);
      items.push({
        id: `entity-${entityId}`,
        category: "Entity",
        label: `${info.displayName} (${info.idTag})`,
        sublabel: info.secondaryLine ?? info.entityType ?? "Case account node",
        keywords: `${entityId} ${info.displayName} ${info.idTag} ${info.bankName ?? ""} ${info.entityType ?? ""}`.toLowerCase(),
        icon: UserCheck,
        onSelect: () => {
          onInspectAccount(entityId);
          onClose();
        },
      });
    }

    items.push({
      id: "scenario-demo",
      category: "Scenario",
      label: "Open Canonical Demo (Operation Golden Hour)",
      sublabel:
        activeTotalRecoverable !== null
          ? `13-account layered trace · ${formatINR(activeTotalRecoverable)} recoverable`
          : "Canonical 13-account layered mule network investigation",
      keywords: "demo canonical golden hour open case load case scenario".toLowerCase(),
      icon: Database,
      onSelect: () => {
        onLoadDemo();
        onClose();
      },
    });

    for (const preset of presets) {
      items.push({
        id: `preset-${preset.preset_id}`,
        category: "Scenario",
        label: `Switch Scenario: ${preset.title}`,
        sublabel: `${preset.typology}, ${preset.num_accounts} accounts`,
        keywords: `preset scenario ${preset.title} ${preset.typology} ${preset.preset_id}`.toLowerCase(),
        icon: Database,
        onSelect: () => {
          onLoadPreset(preset.preset_id);
          onClose();
        },
      });
    }

    items.push({
      id: "action-guided-demo",
      category: "Action",
      label: "Start 30-Second Guided Demo",
      sublabel: "Auto-narrated walkthrough across key dashboard screens",
      keywords: "guided demo tour walkthrough voice".toLowerCase(),
      icon: Compass,
      onSelect: () => {
        onOpenGuidedDemo();
        onClose();
      },
    });

    items.push({
      id: "action-perf-mode",
      category: "Action",
      label: performanceMode ? "Disable Performance Mode" : "Enable Performance Mode",
      sublabel: "Toggle glass blur",
      keywords: "performance mode glass blur fps".toLowerCase(),
      icon: Gauge,
      onSelect: () => {
        onTogglePerformanceMode();
        onClose();
      },
    });

    return items;
  }, [
    role,
    presets,
    performanceMode,
    onNavigateTab,
    onInspectAccount,
    onLoadDemo,
    onLoadPreset,
    onOpenGuidedDemo,
    onTogglePerformanceMode,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Empty query: every screen, the demo case and the actions (not entities).
    if (!q) {
      return allItems.filter(
        (item) =>
          item.category === "Screen" ||
          item.category === "Action" ||
          item.id === "scenario-demo"
      );
    }
    return allItems.filter((item) => item.keywords.includes(q)).slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx, filtered]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) =>
        filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === "Enter" && filtered[selectedIdx]) {
      e.preventDefault();
      filtered[selectedIdx].onSelect();
    }
  };

  return (
    <div
      data-testid="command-palette"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex items-start justify-center pt-[12vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl k-float-glass k-modal-enter overflow-hidden"
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-2.5 px-3.5 h-10 border-b border-[var(--hairline)]">
          <Search className="w-4 h-4 text-[var(--violet)] shrink-0" />
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, account (Rohit K. Yadav, Z), or scenario..."
            className="flex-1 !bg-transparent !border-0 !p-0 !h-auto text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:!ring-0 focus:!outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono text-[var(--ink-muted)] bg-[var(--surface-subtle)] border border-[var(--hairline)] rounded-[var(--r-input)]">
            Esc
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="text-[var(--ink-muted)] hover:text-[var(--ink)] p-1 rounded-[var(--r-input)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[340px] overflow-y-auto p-1.5 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--ink-muted)]">
              No matching screens, accounts, or scenarios. Type a different name or ID.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-active={active}
                  aria-current={active ? "true" : undefined}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={item.onSelect}
                  className={`w-full min-h-[32px] flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[var(--r-input)] text-left transition-colors ${active
                    ? "bg-[var(--violet-tint)] border border-[var(--violet)] text-[var(--ink)]"
                    : "border border-transparent text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                    }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? "text-[var(--violet)]" : "text-[var(--ink-muted)]"
                        }`}
                    />
                    <div className="min-w-0 flex items-baseline gap-2">
                      <span className="text-[13px] font-medium truncate">
                        {item.label}
                      </span>
                      {item.sublabel && (
                        <span className="hidden sm:inline text-[12px] text-[var(--ink-muted)] truncate">
                          {item.sublabel}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-[var(--r-input)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] shrink-0">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer hint */}
        <div className="px-3.5 h-8 border-t border-[var(--hairline)] bg-[var(--surface-subtle)] flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
          <span>Up or down to select, Enter to open</span>
          <span className="font-mono">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
};