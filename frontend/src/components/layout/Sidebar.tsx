import React from "react";
import {
  Database,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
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
      className="w-72 shrink-0 bg-navy-900 border-r border-navy-700/80 flex flex-col justify-between p-5"
    >
      <div className="space-y-6">
        {/* Brand */}
        <div className="border-b border-navy-700/70 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-teal-500/15 border border-teal-500/40 flex items-center justify-center text-teal-400 font-bold text-lg">
              K
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                KAUTILYA
              </h1>
              <p className="text-xs text-slate-400">
                On-Premise AI Forensic Copilot
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-teal-400 bg-teal-500/10 border border-teal-500/20 rounded px-2 py-1">
            <Lock className="w-3 h-3 shrink-0" />
            <span>Air-Gapped • CPU-Only • Integer INR</span>
          </div>
        </div>

        {/* Role Selector */}
        <div>
          <label
            htmlFor="role-selector"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
          >
            Active Operator Role
          </label>
          <select
            id="role-selector"
            aria-label="Active Role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            className="w-full rounded-lg bg-navy-950 border border-navy-700 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div
            data-testid="role-status-banner"
            className={`mt-2.5 rounded-lg p-2.5 text-xs border ${
              isViewer
                ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                : isSupervisor
                  ? "bg-teal-500/10 border-teal-500/30 text-teal-200"
                  : "bg-slate-800/70 border-slate-700 text-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold mb-0.5">
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="capitalize">{role} Mode</span>
            </div>
            <p className="text-[11px] opacity-90">
              {ROLE_OPTIONS.find((r) => r.value === role)?.hint}
            </p>
          </div>
        </div>

        {/* Case Loader & Reset */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Case Management
          </div>

          <button
            type="button"
            onClick={onLoadDemo}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-navy-950 font-semibold text-sm px-4 py-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-400"
          >
            <Database className="w-4 h-4" />
            <span>{loading ? "Loading Demo Case..." : "Load Demo Case"}</span>
          </button>

          <button
            type="button"
            onClick={onResetCase}
            disabled={loading || !caseMeta}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-40 border border-navy-700 text-slate-200 font-medium text-sm px-4 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Case</span>
          </button>

          {caseMeta && (
            <div
              data-testid="active-case-summary"
              className="rounded-lg bg-navy-950/80 border border-navy-700/80 p-3 text-xs space-y-1.5"
            >
              <div className="flex justify-between text-slate-400">
                <span>Case ID</span>
                <span className="font-mono text-slate-200 truncate max-w-[135px]">
                  {caseMeta.case_id}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Accounts</span>
                <span className="font-mono text-teal-400 font-semibold">
                  {caseMeta.num_accounts}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Transactions</span>
                <span className="font-mono text-teal-400 font-semibold">
                  {caseMeta.num_transactions}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Hash-Chain Verified Badge */}
      <div className="pt-4 border-t border-navy-700/70">
        <div
          data-testid="hash-chain-badge"
          className={`rounded-lg border p-3 text-xs ${
            auditStatus == null
              ? "bg-navy-950 border-navy-700 text-slate-400"
              : auditStatus.valid
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-200"
                : "bg-red-500/15 border-red-500/50 text-red-200"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {auditStatus?.valid === false ? (
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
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
            <div className="mt-1.5 text-[11px] text-slate-300 space-y-0.5">
              <div>Records chained: {auditStatus.total_records}</div>
              {auditStatus.latest_hash && (
                <div className="font-mono truncate text-slate-400">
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
