import React from "react";
import {
  Check,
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
      className="w-72 shrink-0 bg-obsidian-900 border-r border-chrome-600/40 flex flex-col justify-between p-5 obsidian-glass"
    >
      <div className="space-y-6">
        {/* Brand */}
        <div className="border-b border-chrome-600/35 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-crimson-500/30 via-obsidian-800 to-obsidian-950 border border-crimson-500/70 flex items-center justify-center text-crimson-400 font-extrabold text-xl shadow-laser">
              K
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-widest text-chrome-100">
                  KAUTILYA
                </h1>
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-crimson-500/20 text-crimson-300 border border-crimson-500/40">
                  v0.2
                </span>
              </div>
              <p className="text-xs text-chrome-400">
                On-Premise AML Forensic Copilot
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-chrome-200 bg-obsidian-950 border border-chrome-600/45 rounded-md px-2.5 py-1.5">
            <Lock className="w-3 h-3 shrink-0 text-crimson-400" />
            <span>Air-Gapped • CPU-Only • Integer INR</span>
          </div>
        </div>

        {/* Role Selector + Clear Capability Matrix */}
        <div>
          <label
            htmlFor="role-selector"
            className="block text-[11px] font-semibold uppercase tracking-wider text-chrome-400 mb-2"
          >
            Operator Access Level
          </label>
          <select
            id="role-selector"
            aria-label="Active Role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/60 px-3 py-2 text-sm text-chrome-100 focus:outline-none focus:ring-2 focus:ring-crimson-500"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div
            data-testid="role-status-banner"
            className={`mt-2.5 rounded-lg p-3 text-xs border space-y-2 ${
              isViewer
                ? "bg-amber-500/10 border-amber-500/35 text-amber-200"
                : isSupervisor
                  ? "bg-crimson-500/10 border-crimson-500/45 text-chrome-100"
                  : "bg-obsidian-800 border-chrome-600/45 text-chrome-200"
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <UserCheck
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSupervisor ? "text-crimson-400" : "text-chrome-300"
                }`}
              />
              <span className="capitalize">{role} Permissions</span>
            </div>
            <p className="text-[11px] text-chrome-300 leading-relaxed">
              {ROLE_OPTIONS.find((r) => r.value === role)?.hint}
            </p>
            <div className="pt-1.5 border-t border-chrome-600/25 grid grid-cols-1 gap-1 text-[11px]">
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

        {/* Case Loader & Reset */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-chrome-400">
            Investigation Workspace
          </div>

          <button
            type="button"
            onClick={onLoadDemo}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-crimson-600 to-crimson-500 hover:from-crimson-500 hover:to-crimson-400 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
          >
            <Database className="w-4 h-4" />
            <span>{loading ? "Loading Demo Case..." : "Load Demo Case"}</span>
          </button>

          <button
            type="button"
            onClick={onResetCase}
            disabled={loading || !caseMeta}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 disabled:opacity-40 border border-chrome-600/50 text-chrome-200 font-medium text-sm px-4 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Case</span>
          </button>

          {caseMeta && (
            <div
              data-testid="active-case-summary"
              className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-3 text-xs space-y-1.5 tabular-nums"
            >
              <div className="flex justify-between text-chrome-400">
                <span>Case ID</span>
                <span className="font-mono text-chrome-200 truncate max-w-[125px]">
                  {caseMeta.case_id}
                </span>
              </div>
              <div className="flex justify-between text-chrome-400">
                <span>Entities</span>
                <span className="font-mono text-chrome-100 font-semibold">
                  {caseMeta.num_accounts}
                </span>
              </div>
              <div className="flex justify-between text-chrome-400">
                <span>Transactions</span>
                <span className="font-mono text-crimson-400 font-semibold">
                  {caseMeta.num_transactions}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Hash-Chain Verified Badge */}
      <div className="pt-4 border-t border-chrome-600/35">
        <div
          data-testid="hash-chain-badge"
          className={`rounded-lg border p-3 text-xs tabular-nums ${
            auditStatus == null
              ? "bg-obsidian-950 border-chrome-600/40 text-chrome-400"
              : auditStatus.valid
                ? "bg-obsidian-950 border-emerald-500/40 text-emerald-200"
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
