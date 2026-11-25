import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock,
  Compass,
  Database,
  FolderUp,
  Gauge,
  LogOut,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  AuditVerifyResponse,
  CaseLoadResponse,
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
  onRoleChange: (role: Role) => void;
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
  onOpenGuidedDemo: () => void;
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
  onRoleChange,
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
  onOpenGuidedDemo,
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
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initials = session.operatorName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <header className="h-16 k-glass-1 border-b px-6 flex items-center justify-between gap-4 sticky top-0 z-40 shrink-0">
      {/* Left: New Shield-Dial Logo Lockup + Case Dropdown */}
      <div className="flex items-center gap-4 shrink-0">
        <Logo variant="lockup" size="sm" />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={caseMenuOpen}
            onClick={() => setCaseMenuOpen((o) => !o)}
            className="k-btn-secondary !h-10 !px-3.5 text-sm"
          >
            <Database className="w-4 h-4 text-[#22D3EE]" />
            <span>Case</span>
            <ChevronDown className="w-4 h-4 text-[#9FB0C8]" />
          </button>

          {caseMenuOpen && (
            <div
              role="menu"
              aria-label="Case actions"
              className="absolute left-0 mt-2 w-64 k-glass-3 p-2 space-y-1 z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaseMenuOpen(false);
                  onTabChange("ingest");
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#E8EEF7] hover:bg-white/[0.06] transition-colors"
              >
                <FolderUp className="w-4 h-4 text-[#22D3EE]" />
                <span>Upload / Cases ({presetsCount})</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={loading}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onLoadDemo();
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#E8EEF7] hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
              >
                <Database className="w-4 h-4 text-[#22D3EE]" />
                <span>Load Demo Case</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={loading || !caseMeta}
                onClick={() => {
                  setCaseMenuOpen(false);
                  onResetCase();
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#E8EEF7] hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#9FB0C8]" />
                <span>Reset Case</span>
              </button>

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
                    className="w-full h-10 flex items-center justify-between gap-2.5 px-3 rounded-xl text-sm text-[#E8EEF7] hover:bg-white/[0.06] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Gauge className="w-4 h-4 text-[#22D3EE]" />
                      <span>Performance mode</span>
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-md ${
                        performanceMode
                          ? "k-chip-accent"
                          : "bg-white/[0.07] text-[#9FB0C8]"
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

      {/* Center: Active Case Name + Live Golden-Hour Clock */}
      <div className="min-w-0 flex-1 flex items-center justify-center gap-3">
        <span
          title={caseMeta ? caseTitle : "No active case loaded"}
          className="text-sm font-medium text-[#9FB0C8] truncate max-w-[240px] px-3 py-1 rounded-xl bg-[rgba(14,19,30,0.75)] border border-white/[0.08]"
        >
          {caseMeta ? caseTitle : "No case loaded — open Case or Guided Demo"}
        </span>

        {caseMeta && caseLoadedAtMs && (
          <div
            data-testid="golden-hour-clock"
            className="hidden lg:inline-flex items-center gap-2 rounded-xl bg-[rgba(14,19,30,0.75)] border border-white/[0.08] px-3 py-1.5 text-xs tabular-nums shrink-0"
          >
            <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span className="font-mono font-semibold text-[#E8EEF7]">
              {formatElapsed(nowMs - caseLoadedAtMs)}
            </span>
            <span className="text-[#8395AE]">·</span>
            <span className="text-[#9FB0C8]">
              Estimated leakage if unfrozen:{" "}
              <strong className="font-mono text-[#F59E0B]">
                {formatINR(leakagePerMin)}/min
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Right: Guided Demo, Hash Chain Verified, User Avatar + Role Badge, Logout */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onOpenGuidedDemo}
          className="k-btn-secondary !h-10 !px-3.5 text-sm"
        >
          <Compass className="w-4 h-4 text-[#22D3EE]" />
          <span>Guided Demo</span>
        </button>

        <Tooltip term="Hash Chain">
          <div
            data-testid="hash-chain-badge"
            className={`h-10 inline-flex items-center gap-2 rounded-xl px-3 text-xs font-semibold ${
              auditStatus?.valid ? "k-chip-success" : "k-chip-warning"
            }`}
          >
            {auditStatus?.valid ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>
              {auditStatus?.valid ? "Hash Chain Verified" : "Chain Unverified"}
            </span>
          </div>
        </Tooltip>

        <div className="h-10 flex items-center gap-2.5 rounded-xl bg-[rgba(14,19,30,0.75)] border border-white/[0.08] pl-2 pr-2.5">
          <div className="h-7 w-7 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/35 text-[#22D3EE] font-bold text-xs flex items-center justify-center shrink-0">
            {initials || "OP"}
          </div>
          <span className="text-sm font-medium text-[#E8EEF7] hidden xl:inline max-w-[120px] truncate">
            {session.operatorName}
          </span>
          <select
            id="role-selector"
            aria-label="Active Role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            className="!h-7 !px-2 !py-0 !text-xs font-medium !bg-[#0B0F17]/90 !border-white/[0.1] !text-[#22D3EE] rounded-lg"
          >
            <option value="supervisor">Supervisor</option>
            <option value="investigator">Investigator</option>
            <option value="viewer">Viewer</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign Out"
          title="Sign Out"
          className="k-btn-ghost !h-10 !w-10 !px-0"
        >
          <LogOut className="w-4 h-4 text-[#9FB0C8]" />
        </button>
      </div>
    </header>
  );
};
