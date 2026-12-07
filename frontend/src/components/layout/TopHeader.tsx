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
import { ThemeSegmentedControl } from "../common/ThemeSegmentedControl";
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
  const [systemMenuOpen, setSystemMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const menuRef = useRef<HTMLDivElement>(null);
  const systemRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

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
      if (systemRef.current && !systemRef.current.contains(e.target as Node)) {
        setSystemMenuOpen(false);
      }
      if (userRef.current && !userRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCaseMenuOpen(false);
        setSystemMenuOpen(false);
        setUserMenuOpen(false);
      }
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
    <header className="app-topbar h-[52px] glass-topbar px-3 flex items-center gap-3 shrink-0 z-40">
      {/* Left: Mobile Nav Trigger + Logo + Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        {onOpenMobileNav && (
          <button
            type="button"
            data-testid="mobile-nav-trigger"
            aria-label="Open navigation menu"
            onClick={onOpenMobileNav}
            className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}

        <button
          type="button"
          onClick={() => onTabChange("ingest")}
          aria-label="Go to Cases & Intake"
          className="inline-flex items-center gap-2 rounded-[6px] px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] shrink-0"
        >
          <Logo variant="mark" size="sm" className="!h-7 !w-7" />
          <span className="hidden sm:inline text-[14px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
            Kautilya
          </span>
        </button>

        <span className="text-[var(--text-secondary)] hidden sm:inline">/</span>

        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            aria-label="Case"
            aria-haspopup="menu"
            aria-expanded={caseMenuOpen}
            title={caseMeta ? `Case › ${caseTitle}` : "Cases & Intake"}
            onClick={() => setCaseMenuOpen((o) => !o)}
            className="h-8 px-2 inline-flex items-center gap-1.5 rounded-[6px] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors whitespace-nowrap"
          >
            <span>
              {caseMeta ? `Case › ${caseTitle}` : "Cases & Intake"}
            </span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
          </button>

          {caseMenuOpen && (
            <div
              role="menu"
              aria-label="Case actions"
              className="absolute left-0 mt-2 w-64 bg-[var(--surface)] border border-[var(--border)] rounded-[6px] p-2 space-y-1 z-50 shadow-[var(--shadow-overlay)]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaseMenuOpen(false);
                  onTabChange("ingest");
                }}
                className="w-full h-9 flex items-center gap-2.5 px-3 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                <FolderUp className="w-4 h-4 text-[var(--accent-link)]" strokeWidth={1.5} />
                <span>Cases &amp; Intake ({presetsCount})</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={loading}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onLoadDemo();
                }}
                className="w-full h-9 flex items-center gap-2.5 px-3 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors"
              >
                <Database className="w-4 h-4 text-[var(--accent-link)]" strokeWidth={1.5} />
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
                className="w-full h-9 flex items-center gap-2.5 px-3 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
                <span>Reset Case</span>
              </button>

              {presets.length > 0 && onLoadPreset && (
                <>
                  <div className="h-px bg-[var(--border)] my-1" />
                  <div className="px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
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
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors"
                    >
                      <span className="truncate">{preset.title}</span>
                      <span className="text-[12px] font-mono tabular-nums text-[var(--accent-link)] shrink-0">
                        {preset.num_accounts}a
                      </span>
                    </button>
                  ))}
                </>
              )}

              {onTogglePerformanceMode && (
                <>
                  <div className="h-px bg-[var(--border)] my-1" />
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={performanceMode}
                    data-testid="performance-mode-toggle"
                    onClick={() => {
                      onTogglePerformanceMode();
                      setCaseMenuOpen(false);
                    }}
                    className="w-full h-9 flex items-center justify-between gap-2.5 px-3 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Gauge className="w-4 h-4 text-[var(--accent-link)]" strokeWidth={1.5} />
                      <span>Performance mode</span>
                    </span>
                    <span className="text-[12px] font-mono font-semibold px-2 py-0.5 rounded-[6px] bg-[var(--bg)] border border-[var(--border)] text-[var(--text-secondary)]">
                      {performanceMode ? "ON" : "OFF"}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Flexible Spacer */}
      <div className="flex-1 min-w-0" />

      {/* Right: Command Palette, Hash Chain Status, User Menu (Theme, Guided Demo, Sign Out) */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            data-testid="command-palette-trigger"
            onClick={onOpenCommandPalette}
            title="Open Command Palette (Ctrl+K)"
            className="h-8 px-2.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Command className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span className="font-mono text-[12px]">⌘K</span>
          </button>
        )}

        <div className="relative" ref={systemRef}>
          <button
            type="button"
            data-testid="hash-chain-badge"
            aria-haspopup="dialog"
            aria-expanded={systemMenuOpen}
            onClick={() => setSystemMenuOpen((v) => !v)}
            className={`h-8 inline-flex items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium border transition-colors whitespace-nowrap ${
              auditStatus?.valid
                ? "bg-[var(--success-subtle)] border-[var(--success-border)] text-[var(--safe)]"
                : "bg-[var(--high-subtle)] border-[var(--high-border)] text-[var(--high)]"
            }`}
          >
            {auditStatus?.valid ? (
              <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            )}
            <span className="hidden lg:inline">
              {auditStatus?.valid ? "Hash Chain Verified" : "Chain Unverified"}
            </span>
            <span className="lg:hidden">System</span>
          </button>

          <div
            data-testid="airgapped-badge"
            className={
              systemMenuOpen
                ? "absolute right-0 mt-2 w-80 bg-[var(--surface)] border border-[var(--border)] rounded-[6px] p-4 space-y-2.5 z-50 shadow-[var(--shadow-overlay)]"
                : "sr-only"
            }
          >
            <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--safe)]" strokeWidth={1.5} />
                <span>100% Air-Gapped</span>
              </span>
              <span className="text-[12px] text-[var(--safe)]">Offline</span>
            </div>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Zero external APIs, CDNs, or cloud LLM calls.
            </p>
            <div className="h-px bg-[var(--border)]" />
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">Hash chain</span>
              <span className={auditStatus?.valid ? "text-[var(--safe)]" : "text-[var(--high)]"}>
                {auditStatus?.valid ? "Verified intact" : "Pending verification"}
              </span>
            </div>
            {caseMeta && caseLoadedAtMs && (
              <div
                data-testid="golden-hour-clock"
                className="flex items-center justify-between gap-2 text-[12px] tabular-nums pt-1"
              >
                <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--high)]" strokeWidth={1.5} />
                  <span>{formatElapsed(nowMs - caseLoadedAtMs)}</span>
                </span>
                <span className="text-[var(--text-secondary)] text-right">
                  Estimated leakage if unfrozen:{" "}
                  <strong className="font-mono text-[var(--high)]">
                    {formatINR(leakagePerMin)}/min
                  </strong>
                  {leakagePerMin > 0 && (
                    <span className="ml-1 font-mono text-[var(--critical)]">
                      (~{formatINR(Math.max(1, Math.round(leakagePerMin / 60)))}/sec)
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="relative" ref={userRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            data-testid="user-menu-trigger"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="h-8 flex items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-2.5 hover:border-[var(--border-strong)] transition-colors whitespace-nowrap"
          >
            <div className="hidden sm:flex h-5 w-5 rounded-[4px] bg-[var(--accent-subtle)] text-[var(--accent-link)] font-semibold text-[12px] items-center justify-center shrink-0">
              {initials || "OP"}
            </div>
            <span
              data-testid="signed-in-user-name"
              className="text-[13px] font-medium text-[var(--text-primary)]"
            >
              {session.operatorName}
            </span>
            <span
              data-testid="signed-in-role-badge"
              className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] capitalize"
            >
              {role}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
          </button>

          <div
            role="menu"
            className={
              userMenuOpen
                ? "absolute right-0 mt-2 w-60 bg-[var(--surface)] border border-[var(--border)] rounded-[6px] p-2 space-y-1.5 z-50 shadow-[var(--shadow-overlay)]"
                : "sr-only"
            }
          >
            <div className="px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
              Theme
            </div>
            <ThemeSegmentedControl />

            <div className="h-px bg-[var(--border)]" />

            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                onOpenGuidedDemo();
              }}
              aria-label="Guided Demo"
              className="w-full h-8 px-2.5 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] flex items-center gap-2 transition-colors"
            >
              <Compass className="w-4 h-4 text-[var(--accent-link)]" strokeWidth={1.5} />
              <span>Guided Demo</span>
            </button>
            <div className="h-px bg-[var(--border)]" />
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                onLogout();
              }}
              aria-label="Sign Out"
              className="w-full h-8 px-2.5 rounded-[6px] text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] flex items-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
