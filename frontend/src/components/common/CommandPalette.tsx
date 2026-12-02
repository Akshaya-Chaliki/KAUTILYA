
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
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
  { tab: "ingest", label: "Cases & Data Intake", sublabel: "Import case data or open demo cases", icon: FolderUp },
    { tab: "alerts", label: "Alert Queue", sublabel: "High-risk flagged accounts & SHAP", icon: AlertTriangle },
    { tab: "graph", label: "Money-Flow Graph", sublabel: "Interactive fund flow & node inspector", icon: GitFork },
    { tab: "geomap", label: "Geo-Flow Map", sublabel: "Offline India inter-state & global exits", icon: Globe2 },
    { tab: "nexus", label: "Kautilya Nexus", sublabel: "Multi-state salted SHA-256 federation", icon: Network },
    { tab: "replay", label: "Fund-Trail Replay", sublabel: "Chronological hop-by-hop ledger", icon: PlayCircle },
    { tab: "timeline", label: "Network Timeline", sublabel: "Temporal burst & layering chart", icon: Clock },
    { tab: "freeze", label: "Freeze & What-If", sublabel: "Golden-Hour freeze & delay simulator", icon: ShieldBan },
    { tab: "refunds", label: "Victim Refunds", sublabel: "Victim-wise traced & loss pro-rata refunds", icon: Coins },
    { tab: "crypto", label: "Crypto Watchlist", sublabel: "Virtual asset & off-ramp indicators", icon: Coins },
    { tab: "copilot", label: "Investigation Copilot", sublabel: "Natural-language graph & trail Q&A", icon: MessageSquareCode },
    { tab: "agents", label: "Agent Trace", sublabel: "Multi-agent orchestration timeline", icon: Bot },
    { tab: "legal", label: "Legal RAG", sublabel: "BNSS, PMLA, BSA & IT Act citations", icon: BookOpen },
    { tab: "evidence", label: "Evidence & Audit", sublabel: "SHA-256 hash chain & Merkle QR", icon: ShieldCheck },
  ];

const ENTITY_IDS = Object.keys(rawDirectory).filter((k) => !k.startsWith("_"));

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  role,
  presets,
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

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIdx(0);
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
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
      sublabel: "Standard 13-account ₹13,00,000 traced remaining investigation",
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
        sublabel: `${preset.typology} · ${preset.num_accounts} accounts`,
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
      sublabel: "Auto-narrated walkthrough across key War Room screens",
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
      sublabel: "Toggle glass blur & ambient orb animation",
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
    if (!q) return allItems.slice(0, 14);
    return allItems.filter((item) => item.keywords.includes(q)).slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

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
      aria-label="War Room Command Palette"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl k-glass-3 k-modal-enter overflow-hidden shadow-2xl border border-[#22D3EE]/35"
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[#22D3EE] shrink-0" />
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, entity (Bluepeak, Z), or scenario..."
            className="flex-1 !bg-transparent !border-0 !p-0 !h-auto text-sm text-[#E8EEF7] placeholder:text-[#6B7C93] focus:!ring-0 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono text-[#9FB0C8] bg-white/[0.06] border border-white/[0.1] rounded">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="text-[#9FB0C8] hover:text-[#E8EEF7] p-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#9FB0C8]">
              No matching screens, entities, or scenarios found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={item.onSelect}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${active
                      ? "bg-[#22D3EE]/15 border border-[#22D3EE]/45 text-[#E8EEF7]"
                      : "border border-transparent text-[#CBD5E1] hover:bg-white/[0.05]"
                    }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? "text-[#22D3EE]" : "text-[#9FB0C8]"
                        }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {item.label}
                      </div>
                      {item.sublabel && (
                        <div className="text-xs text-[#9FB0C8] truncate">
                          {item.sublabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.06] text-[#9FB0C8] shrink-0">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer hint */}
        <div className="px-4 py-2 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between text-[11px] text-[#9FB0C8]">
          <span>↑↓ navigate · ↵ select</span>
          <span className="font-mono">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
};
