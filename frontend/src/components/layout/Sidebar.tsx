import React from "react";
import {
  Check,
  Cpu,
  Database,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import type { AuditVerifyResponse, CaseLoadResponse, Role } from "../../api/types";
import { canApproveFreezes, shouldMaskPii } from "../../utils/rbac";

interface SidebarProps {
  role: Role;
  onRoleChange: (role: Role) => void;
  caseMeta: CaseLoadResponse | null;
  auditStatus: AuditVerifyResponse | null;
  loading: boolean;
  onLoadDemo: () => void;
  onResetCase: () => void;
}

const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  {
    value: "viewer",
    label: "Viewer (Read-only, Masked)",
    hint: "Account IDs masked to last 4 chars; freeze approvals blocked.",
  },
  {
    value: "investigator",
    label: "Investigator (Triage)",
    hint: "Full account IDs visible; supervisor required to approve freezes.",
  },
  {
    value: "supervisor",
    label: "Supervisor (Approval Gate)",
    hint: "Full forensic visibility + authorised to approve freeze orders.",
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  role,
  onRoleChange,
  caseMeta,
  auditStatus,
  loading,
  onLoadDemo,
  onResetCase,
}) => {
  const isViewer = shouldMaskPii(role);
  const isSupervisor = canApproveFreezes(role);

  return (
    <aside
      aria-label="Case controls and RBAC sidebar"
      className="w-72 shrink-0 bg-obsidian-950 border-r border-chrome-600/35 flex flex-col justify-between p-5"
    >
      <div className="space-y-5">
        {/* Brand Identity */}
        <div className="pb-4 border-b border-chrome-600/30">
          <div className="flex items-center gap-3">
            <div className="relative h-10 w-10 rounded-xl bg-gradient-to-br from-crimson-500/35 via-obsidian-850 to-obsidian-950 border border-crimson-500/80 flex items-center justify-center text-white font-black text-xl shadow-laser">
              K
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-crimson-500 border-2 border-obsidian-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-[0.18em] text-chrome-100">
                  KAUTILYA
                </h1>
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-crimson-500/20 text-crimson-300 border border-crimson-500/45">
                  AI COPILOT
                </span>
              </div>
              <p className="text-[11px] text-chrome-400">
                Forensic Fund-Trail Intelligence
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[10px] font-mono">
            <div className="flex items-center gap-1.5 rounded bg-obsidian-900 border border-chrome-600/35 px-2 py-1 text-chrome-300">
              <Lock className="w-3 h-3 text-crimson-400 shrink-0" />
              <span>AIR-GAPPED</span>
            </div>
            <div className="flex items-center gap-1.5 rounded bg-obsidian-900 border border-chrome-600/35 px-2 py-1 text-chrome-300">
              <Cpu className="w-3 h-3 text-chrome-200 shrink-0" />
              <span>CPU • INT INR</span>
            </div>
          </div>
        </div>

        {/* Role Selector */}
        <div className="space-y-2.5">
          <label
            htmlFor="role-selector"
            className="block text-[10px] font-bold uppercase tracking-[0.14em] text-chrome-400"
          >
            Operator Clearance (RBAC)
          </label>
          <select
            id="role-selector"
            aria-label="Active Role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            className="w-full rounded-lg bg-obsidian-900 border border-chrome-600/55 px-3 py-2 text-xs font-medium text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div
            data-testid="role-status-banner"
            className={`rounded-xl p-3 text-xs border space-y-2 chrome-card ${
              isViewer
                ? "border-amber-500/40 text-amber-200"
                : isSupervisor
                  ? "border-crimson-500/45 text-chrome-100"
                  : "border-chrome-600/45 text-chrome-200"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold">
                <UserCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSupervisor ? "text-crimson-400" : "text-chrome-300"
                  }`}
                />
                <span className="capitalize">{role} Mode</span>
              </div>
              <span
                className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded ${
                  isSupervisor
                    ? "bg-crimson-500/20 text-crimson-300"
                    : "bg-obsidian-800 text-chrome-400"
                }`}
              >
                {isSupervisor ? "FULL GATE" : isViewer ? "MASKED" : "READ+TRIAGE"}
              </span>
            </div>
            <p className="text-[11px] text-chrome-400 leading-relaxed">
              {ROLE_OPTIONS.find((r) => r.value === role)?.hint}
            </p>
            <div className="pt-1.5 border-t border-chrome-600/25 space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-chrome-400">Unmasked Account IDs</span>
                {!isViewer ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <X className="w-3.5 h-3.5 text-amber-400" />
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-chrome-400">Approve Freeze Gate</span>
                {isSupervisor ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <X className="w-3.5 h-3.5 text-crimson-400" />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Case Controls */}
        <div className="space-y-2.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-chrome-400">
            Case Engine
          </div>

          <button
            type="button"
            onClick={onLoadDemo}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-crimson-600 via-crimson-500 to-crimson-400 hover:brightness-110 disabled:opacity-50 text-white font-bold text-xs tracking-wide uppercase px-4 py-3 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
          >
            <Database className="w-4 h-4" />
            <span>{loading ? "Loading Demo Case..." : "Load Demo Case"}</span>
          </button>

          <button
            type="button"
            onClick={onResetCase}
            disabled={loading || !caseMeta}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-obsidian-900 hover:bg-obsidian-800 disabled:opacity-40 border border-chrome-600/45 text-chrome-200 font-medium text-xs px-4 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Case</span>
          </button>

          {caseMeta && (
            <div
              data-testid="active-case-summary"
              className="rounded-xl bg-obsidian-900 border border-chrome-600/40 p-3 text-xs space-y-1.5 tabular-nums chrome-card"
            >
              <div className="flex justify-between text-chrome-400">
                <span>Case ID</span>
                <span className="font-mono text-chrome-200 truncate max-w-[125px]">
                  {caseMeta.case_id}
                </span>
              </div>
              <div className="flex justify-between text-chrome-400">
                <span>Entities</span>
                <span className="font-mono text-chrome-100 font-bold">
                  {caseMeta.num_accounts}
                </span>
              </div>
              <div className="flex justify-between text-chrome-400">
                <span>Transactions</span>
                <span className="font-mono text-crimson-400 font-bold">
                  {caseMeta.num_transactions}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Hash-Chain Verified Badge */}
      <div className="pt-4 border-t border-chrome-600/30">
        <div
          data-testid="hash-chain-badge"
          className={`rounded-xl border p-3 text-xs tabular-nums ${
            auditStatus == null
              ? "bg-obsidian-900 border-chrome-600/40 text-chrome-400"
              : auditStatus.valid
                ? "bg-obsidian-900 border-emerald-500/45 text-emerald-200"
                : "bg-crimson-500/15 border-crimson-500/60 text-red-200"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {auditStatus?.valid === false ? (
              <ShieldAlert className="w-4 h-4 text-crimson-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>
              {auditStatus == null
                ? "Audit Chain: Checking..."
                : auditStatus.valid
                  ? "Hash Chain Verified"
                  : `Chain Tampered (#${auditStatus.tampered_index})`}
            </span>
          </div>
          {auditStatus && (
            <div className="mt-1.5 text-[11px] text-chrome-300 space-y-0.5">
              <div>Records chained: {auditStatus.total_records}</div>
              {auditStatus.latest_hash && (
                <div className="font-mono truncate text-chrome-400">
                  SHA-256: {auditStatus.latest_hash.slice(0, 16)}…
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
