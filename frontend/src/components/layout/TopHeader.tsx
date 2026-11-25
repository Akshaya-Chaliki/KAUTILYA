import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Compass,
  Database,
  FolderUp,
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
import type { OperatorSession } from "../auth/LoginPage";
import { Tooltip } from "../common/Tooltip";

interface TopHeaderProps {
  session: OperatorSession;
  role: Role;
  onRoleChange: (role: Role) => void;
  onLogout: () => void;
  onTabChange: (tab: ScreenTab) => void;
  caseMeta: CaseLoadResponse | null;
  caseTitle: string;
  auditStatus: AuditVerifyResponse | null;
  loading: boolean;
  onLoadDemo: () => void;
  onResetCase: () => void;
  presetsCount: number;
  onOpenGuidedDemo: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  session,
  role,
  onRoleChange,
  onLogout,
  onTabChange,
  caseMeta,
  caseTitle,
  auditStatus,
  loading,
  onLoadDemo,
  onResetCase,
  presetsCount,
  onOpenGuidedDemo,
}) => {
  const [caseMenuOpen, setCaseMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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
    <header className="h-16 bg-[#121826] border-b border-white/[0.06] px-6 flex items-center justify-between gap-4 sticky top-0 z-40 shrink-0">
      {/* Left: Logo + Kautilya + Case Dropdown */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#22D3EE]/15 border border-[#22D3EE]/50 flex items-center justify-center font-bold text-base text-[#22D3EE]">
            K
          </div>
          <span className="text-base font-bold tracking-tight text-[#F1F5F9]">
            Kautilya
          </span>
        </div>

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
            <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
          </button>

          {caseMenuOpen && (
            <div
              role="menu"
              aria-label="Case actions"
              className="absolute left-0 mt-2 w-60 rounded-2xl bg-[#1A2233] border border-white/[0.1] p-2 shadow-xl space-y-1 z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaseMenuOpen(false);
                  onTabChange("ingest");
                }}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-[#121826] transition-colors"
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
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-[#121826] disabled:opacity-50 transition-colors"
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
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-sm text-[#F1F5F9] hover:bg-[#121826] disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#94A3B8]" />
                <span>Reset Case</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center: Truncated Active Case Name with Tooltip */}
      <div className="min-w-0 flex-1 flex justify-center">
        <span
          title={caseMeta ? caseTitle : "No active case loaded"}
          className="text-sm font-medium text-[#CBD5E1] truncate max-w-md px-3 py-1 rounded-lg bg-[#0B0F17] border border-white/[0.06]"
        >
          {caseMeta ? caseTitle : "No case loaded — open Case or Guided Demo"}
        </span>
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
            className={`h-10 inline-flex items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
              auditStatus?.valid
                ? "bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]"
                : "bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]"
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

        <div className="h-10 flex items-center gap-2.5 rounded-xl bg-[#1A2233] border border-white/[0.06] pl-2 pr-2.5">
          <div className="h-7 w-7 rounded-lg bg-[#22D3EE]/20 text-[#22D3EE] font-bold text-xs flex items-center justify-center shrink-0">
            {initials || "OP"}
          </div>
          <span className="text-sm font-medium text-[#F1F5F9] hidden xl:inline max-w-[120px] truncate">
            {session.operatorName}
          </span>
          <select
            id="role-selector"
            aria-label="Active Role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            className="!h-7 !px-2 !py-0 !text-xs font-medium !bg-[#0B0F17] !border-white/[0.1] !text-[#22D3EE] rounded-lg"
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
          className="k-btn-secondary !h-10 !w-10 !px-0"
        >
          <LogOut className="w-4 h-4 text-[#94A3B8]" />
        </button>
      </div>
    </header>
  );
};
