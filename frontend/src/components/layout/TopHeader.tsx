import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock,
  Command,
  Compass,
  Database,
  FolderUp,
  Gauge,
  Lock,
  LogOut,
  Menu,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  AuditVerifyResponse,
  CaseLoadResponse,
  CasePresetSummary,
  Role,
} from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatINR } from "../../utils/format";
import type { OperatorSession } from "../auth/LoginPage";
import { Logo } from "../common/Logo";
import { Tooltip } from "../common/Tooltip";

interface TopHeaderProps {
  session: OperatorSession;
  role: Role;
  onLogout: () => void;
  onTabChange: (tab: ScreenTab) => void;
  caseMeta: CaseLoadResponse | null;
  caseTitle: string;
  caseLoadedAtMs?: number | null;
  leakagePerMin?: number;
  auditStatus: AuditVerifyResponse | null;
  loading: boolean;
  onLoadDemo: () => void;
  onResetCase: () => void;
  presetsCount: number;
  presets?: CasePresetSummary[];
  onLoadPreset?: (presetId: string) => void;
  onOpenGuidedDemo: () => void;
  onOpenCommandPalette?: () => void;
  onOpenMobileNav?: () => void;
  performanceMode?: boolean;
  onTogglePerformanceMode?: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  session,
  role,
  onLogout,
  onTabChange,
  caseMeta,
  caseTitle,
  caseLoadedAtMs = null,
  leakagePerMin = 0,
  auditStatus,
  loading,
  onLoadDemo,
  onResetCase,
  presetsCount,
  presets = [],
  onLoadPreset,
  onOpenGuidedDemo,
  onOpenCommandPalette,
  onOpenMobileNav,
  performanceMode = false,
  onTogglePerformanceMode,
}) => {
  const [caseMenuOpen, setCaseMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!caseMeta || !caseLoadedAtMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [caseMeta, caseLoadedAtMs]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCaseMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCaseMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const initials = session.operatorName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <header className="h-16 k-glass-1 border-b px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-40 shrink-0">
      {/* Left: Mobile Nav Trigger + Logo Lockup + Case Dropdown */}
      <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
        {onOpenMobileNav && (
          <button
            type="button"
            data-testid="mobile-nav-trigger"
            aria-label="Open navigation menu"
            onClick={onOpenMobileNav}
            className="lg:hidden k-btn-ghost !h-9 !w-9 !px-0"
          >
            <Menu className="w-5 h-5 text-[#E8EEF7]" />
          </button>
        )}

        <span className="sm:hidden">
          <Logo variant="mark" size="sm" />
        </span>
        <span className="hidden sm:inline-flex">
          <Logo variant="lockup" size="sm" />
        </span>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={caseMenuOpen}
            onClick={() => setCaseMenuOpen((o) => !o)}
            className="k-btn-secondary !h-9 sm:!h-10 !px-2.5 sm:!px-3 text-xs sm:text-sm"
          >
            <Database className="w-4 h-4 text-[#22D3EE]" />
            <span>Case</span>
            <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B6C4D8]" />
          </button>

          {caseMenuOpen && (
            <div
              role="menu"
              aria-label="Case actions"
              className="absolute left-0 mt-2 w-64 k-glass-3 k-modal-enter p-2 space-y-1 z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaseMenuOpen(false);
                  onTabChange("ingest");
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-white/[0.07] transition-colors"
              >
                <FolderUp className="w-4 h-4 text-[#22D3EE]" />
                <span>Cases & Intake ({presetsCount})</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={loading}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onLoadDemo();
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-white/[0.07] disabled:opacity-50 transition-colors"
              >
                <Database className="w-4 h-4 text-[#22D3EE]" />
                <span>Open Demo Case</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={loading || !caseMeta}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onResetCase();
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-white/[0.07] disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#B6C4D8]" />
                <span>Reset Case</span>
              </button>

              {presets.length > 0 && onLoadPreset && (
                <>
                  <div className="h-px bg-white/[0.08] my-1" />
                  <div className="px-3 py-1 text-[11px] font-medium text-[#8A9BB3]">
                    Quick Scenario Switch
                  </div>
                  {presets.slice(0, 4).map((preset) => (
                    <button
                      key={preset.preset_id}
                      type="button"
                      role="menuitem"
                      disabled={loading}
                      data-testid={`scenario-switch-${preset.preset_id}`}
                      onClick={() => {
                        setCaseMenuOpen(false);
                        onLoadPreset(preset.preset_id);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs text-[#F1F5F9] hover:bg-white/[0.07] disabled:opacity-50 transition-colors"
                    >
                      <span className="truncate">{preset.title}</span>
                      <span className="text-[10px] font-mono text-[#22D3EE] shrink-0">
                        {preset.num_accounts}a
                      </span>
                    </button>
                  ))}
                </>
              )}

              {onTogglePerformanceMode && (
                <>
                  <div className="h-px bg-white/[0.08] my-1" />
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={performanceMode}
                    data-testid="performance-mode-toggle"
                    onClick={() => {
                      onTogglePerformanceMode();
                      setCaseMenuOpen(false);
                    }}
                    className="w-full h-10 flex items-center justify-between gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-white/[0.07] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Gauge className="w-4 h-4 text-[#22D3EE]" />
                      <span>Performance mode</span>
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-md ${
                        performanceMode
                          ? "k-chip-accent"
                          : "bg-white/[0.07] text-[#B6C4D8]"
                      }`}
                    >
                      {performanceMode ? "ON" : "OFF"}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center: Active Case Pill + Live Golden-Hour Clock (shown only where horizontal room allows) */}
      <div className="hidden lg:flex min-w-0 flex-1 items-center justify-center gap-2.5">
        <span
          title={caseMeta ? caseTitle : "No active case loaded"}
          className="text-xs sm:text-sm font-medium text-[#CBD5E1] truncate max-w-[240px] px-3 py-1.5 rounded-xl bg-[#080C14]/75 border border-white/[0.08]"
        >
          {caseMeta ? caseTitle : "No case loaded — open Case or Guided Demo"}
        </span>

        {caseMeta && caseLoadedAtMs && (
          <div
            data-testid="golden-hour-clock"
            className="hidden xl:inline-flex items-center gap-2 rounded-xl bg-[#080C14]/75 border border-white/[0.08] px-3 py-1.5 text-xs tabular-nums shrink-0"
          >
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#F59E0B] animate-pulse shrink-0"
            />
            <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span className="font-mono font-semibold text-[#F1F5F9]">
              {formatElapsed(nowMs - caseLoadedAtMs)}
            </span>
            <span className="text-[#8A9BB3]">·</span>
            <span className="text-[#B6C4D8]">
              Estimated leakage if unfrozen:{" "}
              <strong className="font-mono text-[#F59E0B]">
                {formatINR(leakagePerMin)}/min
              </strong>
              {leakagePerMin > 0 && (
                <span className="ml-1.5 font-mono text-[11px] text-[#FCA5A5]">
                  (~{formatINR(Math.max(1, Math.round(leakagePerMin / 60)))}/sec)
                </span>
              )}
            </span>
          </div>
        )}
      </div>

      {/* Right: Command Palette, Air-Gapped Pill, Guided Demo, Hash Chain, User, Logout */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            data-testid="command-palette-trigger"
            onClick={onOpenCommandPalette}
            title="Open Command Palette (Ctrl+K)"
            className="k-btn-secondary !h-9 sm:!h-10 !px-2.5 sm:!px-3 text-xs hidden sm:inline-flex"
          >
            <Command className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span className="font-mono text-[#B6C4D8]">⌘K</span>
          </button>
        )}

        <div
          data-testid="airgapped-badge"
          title="100% Air-Gapped: zero external APIs, CDNs, or cloud LLM calls"
          className="hidden 2xl:inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium bg-[#10B981]/10 border border-[#10B981]/30 text-[#6EE7B7]"
        >
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>100% Air-Gapped</span>
        </div>

        <button
          type="button"
          onClick={onOpenGuidedDemo}
          aria-label="Guided Demo"
          title="Guided Demo"
          className="k-btn-secondary !h-9 sm:!h-10 !px-2 sm:!px-3.5 text-xs sm:text-sm"
        >
          <Compass className="w-4 h-4 text-[#22D3EE]" />
          <span className="hidden md:inline">Guided Demo</span>
        </button>

        <div className="hidden sm:inline-flex">
          <Tooltip term="Hash Chain">
            <div
              data-testid="hash-chain-badge"
              className={`h-9 sm:h-10 inline-flex items-center gap-2 rounded-xl px-3 text-xs font-semibold ${
                auditStatus?.valid ? "k-chip-success" : "k-chip-warning"
              }`}
            >
              {auditStatus?.valid ? (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden xl:inline">
                {auditStatus?.valid ? "Hash Chain Verified" : "Chain Unverified"}
              </span>
              <span className="xl:hidden">
                {auditStatus?.valid ? "Verified" : "Unverified"}
              </span>
            </div>
          </Tooltip>
        </div>

        <div className="h-9 sm:h-10 flex items-center gap-1.5 sm:gap-2 rounded-xl bg-[#080C14]/75 border border-white/[0.08] px-1.5 sm:pl-2 sm:pr-3">
          <div className="hidden sm:flex h-7 w-7 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/35 text-[#22D3EE] font-bold text-xs items-center justify-center shrink-0">
            {initials || "OP"}
          </div>
          <span
            data-testid="signed-in-user-name"
            className="text-sm font-medium text-[#F1F5F9] hidden xl:inline max-w-[140px] truncate"
          >
            {session.operatorName}
          </span>
          <span
            data-testid="signed-in-role-badge"
            className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] sm:text-xs font-semibold bg-[#22D3EE]/10 border border-[#22D3EE]/35 text-[#22D3EE] capitalize"
          >
            {role}
          </span>
        </div>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign Out"
          title="Sign Out"
          className="k-btn-ghost !h-9 sm:!h-10 !w-9 sm:!w-10 !px-0"
        >
          <LogOut className="w-4 h-4 text-[#B6C4D8]" />
        </button>
      </div>
    </header>
  );
};
