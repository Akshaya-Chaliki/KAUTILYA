import { WorkspaceHelp } from "./WorkspaceHelp";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/Dialog";
import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock,
  Compass,
  Database,
  FolderUp,
  FolderOpen,
  Gauge,
  Lock,
  LogOut,
  Menu,
  RotateCcw,
  Search,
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

interface TopHeaderProps {
  highRiskCount?: number;
  onOpenAssignedCase?: (id: string) => void;
  offline?: boolean;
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

const ROLE_AVATAR_STYLE: Record<Role, string> = {
  admin: "bg-[var(--surface-subtle)] text-[var(--ink)]",
  supervisor:
    "bg-[var(--violet-tint)] text-[var(--violet)] border border-[var(--violet-border-30)]",
  investigator:
    "bg-[var(--info-tint)] text-[var(--info-text)] border border-[var(--info-rule)]",
  viewer:
    "bg-[var(--surface-subtle)] text-[var(--ink-muted)] border border-[var(--hairline)]",
};

const ROLE_BADGE_STYLE: Record<Role, string> = {
  admin: "bg-[var(--surface-subtle)] text-[var(--ink)]",
  supervisor:
    "bg-[var(--violet-tint)] border-[var(--violet-border-30)] text-[var(--violet)]",
  investigator:
    "bg-[var(--info-tint)] border-[var(--info-rule)] text-[var(--info-text)]",
  viewer:
    "bg-[var(--surface-subtle)] border-[var(--hairline)] text-[var(--ink-muted)]",
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  highRiskCount = 0,
  onOpenAssignedCase,
  offline,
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
  const [assignedOpen, setAssignedOpen] = useState(false);
  const [caseMenuOpen, setCaseMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const menuRef = useRef<HTMLDivElement>(null);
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
      if (userRef.current && !userRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCaseMenuOpen(false);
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
    <header className="app-topbar h-[56px] glass-topbar px-3.5 flex items-center gap-3 shrink-0 z-40">
      {/* Left: Mobile Nav Trigger + Brand + Active Case Switcher */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        {onOpenMobileNav && (
          <button
            type="button"
            data-testid="mobile-nav-trigger"
            aria-label="Open navigation menu"
            onClick={onOpenMobileNav}
            className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-[var(--r-input)] text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <Menu className="w-4 h-4" strokeWidth={1.6} />
          </button>
        )}

        <button
          type="button"
          onClick={() => onTabChange("ingest")}
          aria-label="Go to Cases & Intake"
          className="inline-flex items-center gap-2 rounded-[var(--r-input)] px-1.5 py-1 hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] transition-colors shrink-0"
        >
          <Logo variant="mark" size="sm" className="!h-7 !w-7" />
          <div className="hidden sm:flex flex-col text-left leading-none">
            <span className="text-[14px] font-semibold tracking-tight text-[var(--ink)] whitespace-nowrap">
              Kautilya
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)] mt-0.5">
              Forensics
            </span>
          </div>
        </button>

        <span
          aria-hidden="true"
          className="h-4 w-px bg-[var(--hairline)] hidden sm:inline-block mx-0.5"
        />

        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            aria-label="Case"
            aria-haspopup="menu"
            aria-expanded={caseMenuOpen}
            title={caseMeta ? `Case › ${caseTitle}` : "Cases & Intake"}
            onClick={() => setCaseMenuOpen((o) => !o)}
            className={`h-8 px-2.5 inline-flex items-center gap-2 rounded-[var(--r-input)] border text-[13px] font-medium transition-colors whitespace-nowrap ${caseMeta
              ? "border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink)] hover:border-[var(--hairline-strong)]"
              : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              }`}
          >
            {caseMeta && (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--violet)] shrink-0"
              />
            )}
            <span className="max-w-[36vw] truncate lg:max-w-[340px]" aria-hidden="true">
              Case
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 transition-transform ${caseMenuOpen ? "rotate-180" : ""
                }`}
              strokeWidth={1.6}
            />
          </button>

          {caseMenuOpen && (
            <div
              role="menu"
              aria-label="Case actions"
              className="absolute left-0 mt-2 w-72 k-float-glass p-1.5 space-y-0.5 z-50"
            >
              <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Workspace
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaseMenuOpen(false);
                  onTabChange("ingest");
                }}
                className="w-full h-9 flex items-center justify-between gap-2.5 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <FolderUp className="w-4 h-4 text-[var(--violet)]" strokeWidth={1.6} />
                  <span>Cases &amp; Intake ({presetsCount})</span>
                </span>
              </button>

              {role !== "viewer" && onOpenAssignedCase && (
                <button type="button" role="menuitem" disabled={loading}
                  className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] hover:bg-[var(--surface-subtle)]"
                  onClick={() => { setCaseMenuOpen(false); setAssignedOpen(true); }}>
                  <FolderOpen size={16} className="text-[var(--violet)]" />
                  Open assigned case
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                disabled={loading}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onLoadDemo();
                }}
                className="w-full h-9 flex items-center gap-2.5 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 transition-colors"
              >
                <Database className="w-4 h-4 text-[var(--violet)]" strokeWidth={1.6} />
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
                className="w-full h-9 flex items-center gap-2.5 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[var(--ink-muted)]" strokeWidth={1.6} />
                <span>Reset Case</span>
              </button>

              {presets.length > 0 && onLoadPreset && (
                <>
                  <div className="h-px bg-[var(--hairline)] my-1.5" />
                  <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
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
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[var(--r-input)] text-left text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 transition-colors"
                    >
                      <span className="truncate">{preset.title}</span>
                      <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--violet-tint)] text-[var(--violet)] shrink-0">
                        {preset.num_accounts}a
                      </span>
                    </button>
                  ))}
                </>
              )}

              {onTogglePerformanceMode && (
                <>
                  <div className="h-px bg-[var(--hairline)] my-1.5" />
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={performanceMode}
                    data-testid="performance-mode-toggle"
                    onClick={() => {
                      onTogglePerformanceMode();
                      setCaseMenuOpen(false);
                    }}
                    className="w-full h-9 flex items-center justify-between gap-2.5 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Gauge className="w-4 h-4 text-[var(--violet)]" strokeWidth={1.6} />
                      <span>Performance mode</span>
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-[var(--r-input)] border ${performanceMode
                        ? "bg-[var(--violet-tint)] border-[var(--violet-border-30)] text-[var(--violet)]"
                        : "bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)]"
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

      {/* Flexible Spacer */}
      <div className="flex-1 min-w-0" />

      {/* Right: Command Search, Offline/Clock Telemetry, Hash Chain Status, User Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            data-testid="command-palette-trigger"
            onClick={onOpenCommandPalette}
            title="Open Command Palette (Ctrl+K)"
            className="h-8 w-8 sm:w-44 md:w-52 px-2.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[var(--hairline-strong)] inline-flex items-center justify-center sm:justify-between gap-2 transition-colors whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              <span className="hidden sm:inline truncate text-[12px]">
                Search case or jump…
              </span>
            </span>
            <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--ink-muted)]">
              ⌘K
            </kbd>
          </button>
        )}

        {/* Air-Gapped & Active Case Clock Telemetry */}
        <div
          data-testid="airgapped-badge"
          title={offline ? "SMTP and Colab are disabled. Local analysis remains available." : "Check server settings before handling sensitive records."}
          className="hidden xl:inline-flex items-center gap-2 h-8 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12px] text-[var(--ink-muted)] whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--verified-text)]">
            <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
            <span>{offline === undefined ? "Mode unknown" : offline ? "Offline mode" : "Standard mode"}</span>
          </span>
          <span className="sr-only">
            {offline ? "External delivery disabled" : "Offline restrictions unconfirmed"}
          </span>
          {caseMeta && caseLoadedAtMs && (
            <>
              <span aria-hidden="true" className="h-3.5 w-px bg-[var(--hairline)]" />
              <div
                data-testid="golden-hour-clock"
                className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium tabular-nums text-[var(--ink)]"
              >
                <Clock
                  className="w-3.5 h-3.5 text-[var(--violet)] shrink-0"
                  strokeWidth={1.6}
                />
                <span>{formatElapsed(nowMs - caseLoadedAtMs)}</span>
                <span className="sr-only">
                  Estimated leakage if unfrozen:{" "}
                  <strong>{formatINR(leakagePerMin)}/min</strong>
                  {leakagePerMin > 0 && (
                    <span>
                      (~{formatINR(Math.max(1, Math.round(leakagePerMin / 60)))}/sec)
                    </span>
                  )}
                </span>
              </div>
            </>
          )}
        </div>

        <WorkspaceHelp key={session.username} username={session.username} count={highRiskCount} caseId={caseMeta?.case_id} />

        {/* Hash Chain Verification Pill */}
        <button
          type="button"
          data-testid="hash-chain-badge"
          title="Open Evidence & audit ledger"
          onClick={() => onTabChange("evidence")}
          className={`h-8 inline-flex items-center gap-1.5 rounded-[var(--r-input)] px-2.5 text-[12px] font-medium border transition-colors whitespace-nowrap ${!auditStatus
            ? "bg-[var(--surface-subtle)] border-[var(--hairline)] text-[var(--ink-muted)] hover:border-[var(--hairline-strong)]"
            : auditStatus.valid
              ? "bg-[var(--verified-tint)] border-[var(--verified-rule)] text-[var(--verified-text)] hover:border-[var(--verified-text)]"
              : "bg-[var(--high-tint)] border-[var(--high-rule)] text-[var(--high-text)] hover:border-[var(--high-text)]"
            }`}
        >
          {auditStatus?.valid ? (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
          )}
          <span className="hidden lg:inline">
            {!auditStatus
              ? "Chain not checked"
              : auditStatus.valid
                ? "Hash Chain Verified"
                : "Chain Unverified"}
          </span>
          <span className="lg:hidden">Audit</span>
        </button>

        {/* Operator Menu */}
        <div className="relative" ref={userRef}>
          <button
            type="button"
            aria-expanded={userMenuOpen}
            data-testid="user-menu-trigger"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="h-8 flex items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2 hover:border-[var(--hairline-strong)] transition-colors whitespace-nowrap"
          >
            <div
              className={`hidden sm:flex h-5 w-5 rounded-[4px] font-semibold text-[11px] items-center justify-center shrink-0 ${ROLE_AVATAR_STYLE[role]}`}
            >
              {initials || "OP"}
            </div>
            <span
              data-testid="signed-in-user-name"
              className="text-[13px] font-medium text-[var(--ink)] max-w-[120px] truncate"
            >
              {session.operatorName}
            </span>
            <span
              data-testid="signed-in-role-badge"
              className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[11px] font-semibold border capitalize ${ROLE_BADGE_STYLE[role]}`}
            >
              {role}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--ink-muted)] transition-transform ${userMenuOpen ? "rotate-180" : ""
                }`}
              strokeWidth={1.6}
            />
          </button>

          <div
            role="group"
            onFocus={(e) => {
              // Keyboard users must never land on an invisible control.
              if (e.target.matches(":focus-visible")) setUserMenuOpen(true);
            }}
            className={
              userMenuOpen
                ? "absolute right-0 mt-2 w-64 k-float-glass p-2 space-y-1.5 z-50"
                : "sr-only"
            }
          >
            <div className="px-2 py-1.5 border-b border-[var(--hairline)]">
              <div className="text-[13px] font-semibold text-[var(--ink)] truncate">
                {session.operatorName}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] capitalize">
                {role} clearance · Local session
              </div>
            </div>

            <div className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Theme
            </div>
            <ThemeSegmentedControl />

            <div className="h-px bg-[var(--hairline)]" />

            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                onOpenGuidedDemo();
              }}
              aria-label="Guided Demo"
              className="w-full h-8 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] flex items-center gap-2 transition-colors"
            >
              <Compass className="w-4 h-4 text-[var(--violet)]" strokeWidth={1.6} />
              <span>Guided Demo</span>
            </button>
            <div className="h-px bg-[var(--hairline)]" />
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                onLogout();
              }}
              aria-label="Sign Out"
              className="w-full h-8 px-2.5 rounded-[var(--r-input)] text-[13px] text-[var(--critical-text)] hover:bg-[var(--critical-tint)] flex items-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.6} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
      {role !== "viewer" && onOpenAssignedCase && (
        <Dialog open={assignedOpen} onOpenChange={setAssignedOpen}>
          <DialogContent className="max-w-md" onCloseAutoFocus={event => {
            event.preventDefault();
            menuRef.current?.querySelector("button")?.focus();
          }}>
            <DialogTitle>Open assigned case</DialogTitle>
            <DialogDescription className="mt-2">
              Enter the full case ID to review an assigned investigation in Copilot.
            </DialogDescription>
            <form className="mt-5 space-y-4" onSubmit={event => {
              event.preventDefault();
              const id = String(new FormData(event.currentTarget).get("caseId")).trim();
              setAssignedOpen(false);
              onOpenAssignedCase(id);
            }}>
              <label className="block text-sm font-medium">Case ID
                <input required autoFocus name="caseId" maxLength={36} autoComplete="off"
                  pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"
                  title="Use the full case UUID" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="mt-2 block w-full rounded-lg border border-[var(--border-control)] bg-transparent p-2 font-mono text-sm" />
              </label>
              <div className="flex justify-end gap-3">
                <button type="button" className="k-btn-secondary px-3" onClick={() => setAssignedOpen(false)}>Cancel</button>
                <button type="submit" disabled={loading} className="k-btn-primary px-3">Open Copilot</button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </header>
  );
};