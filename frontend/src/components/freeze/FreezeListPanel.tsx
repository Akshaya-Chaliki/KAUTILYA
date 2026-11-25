import React, { useState } from "react";
import { CheckCircle2, Lock, ShieldBan, ShieldCheck } from "lucide-react";
import type {
  FreezeApprovalResponse,
  FreezeItem,
  FreezeListResponse,
  Role,
  WhatIfResponse,
} from "../../api/types";
import { formatINR, formatScore, formatSharePercent } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";
import { WhatIfPanel } from "./WhatIfPanel";

interface FreezeListPanelProps {
  freezeList: FreezeListResponse;
  whatIf: WhatIfResponse | null;
  delayHours: number;
  onDelayChange: (hours: number) => void;
  role: Role;
  approving: boolean;
  lastApproval: FreezeApprovalResponse | null;
  onApproveFreeze: (
    accountId: string,
    investigator: string
  ) => Promise<FreezeApprovalResponse | null>;
}

export const FreezeListPanel: React.FC<FreezeListPanelProps> = ({
  freezeList,
  whatIf,
  delayHours,
  onDelayChange,
  role,
  approving,
  lastApproval,
  onApproveFreeze,
}) => {
  const isSupervisor = canApproveFreezes(role);
  const [confirmTarget, setConfirmTarget] = useState<FreezeItem | null>(null);
  const [investigatorName, setInvestigatorName] = useState("Inspector_Sharma");

  const topCandidate = freezeList.freeze_list[0] ?? null;

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    const res = await onApproveFreeze(
      confirmTarget.account_id,
      investigatorName.trim() || "Supervisor"
    );
    if (res) {
      setConfirmTarget(null);
    }
  };

  return (
    <section
      aria-label="Golden hour freeze list and what-if"
      className="space-y-5"
    >
      {/* Recovery Summary + Approve Controls */}
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
            <ShieldBan className="w-4 h-4" />
            <span>Golden-Hour Freeze Prioritization</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-5 pt-1 tabular-nums">
            <div>
              <span className="text-xs text-chrome-400">
                Total Recoverable:{" "}
              </span>
              <span
                data-testid="freeze-total-recoverable"
                className="text-2xl font-black font-mono text-white"
              >
                {formatINR(freezeList.total_recoverable)}
              </span>
            </div>
            <div>
              <span className="text-xs text-chrome-400">Recovery Share: </span>
              <span
                data-testid="freeze-recovery-share"
                className="text-xl font-black font-mono text-crimson-400"
              >
                {formatSharePercent(freezeList.recovery_share)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!isSupervisor && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/35 rounded-lg px-3 py-2">
              <Lock className="w-3.5 h-3.5" />
              <span>Supervisor role required to approve freezes</span>
            </span>
          )}

          <button
            type="button"
            disabled={!isSupervisor || !topCandidate || approving}
            onClick={() => topCandidate && setConfirmTarget(topCandidate)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-crimson-600 to-crimson-500 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm px-5 py-2.5 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Approve Freezes</span>
          </button>
        </div>
      </div>

      {/* Confirmation Notice after real API response */}
      {lastApproval && (
        <div
          data-testid="freeze-approval-confirmation"
          className="rounded-xl bg-emerald-500/15 border border-emerald-500/45 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            API confirmed freeze approval for{" "}
            <strong className="font-mono">
              {maskAccountId(lastApproval.account_id, role)}
            </strong>{" "}
            by <strong>{lastApproval.investigator}</strong> at{" "}
            <span className="font-mono">{lastApproval.approved_at}</span>{" "}
            (logged to SHA-256 chain).
          </span>
        </div>
      )}

      {/* Split War-Room View: Ranked Freeze Table + Live What-If */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-bold text-chrome-100">
              Priority-Ranked Intermediary Accounts (
              {freezeList.freeze_list.length})
            </h3>
            <span className="font-mono text-[11px] text-chrome-400">
              Priority = Held Balance × Risk Score / 100
            </span>
          </div>
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left tabular-nums"
              data-testid="freeze-list-table"
            >
              <thead className="text-xs uppercase text-chrome-400 border-b border-chrome-600/40">
                <tr>
                  <th className="py-2.5 pr-3">Rank</th>
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="py-2.5 pr-3 text-right">Held Balance</th>
                  <th className="py-2.5 pr-3 text-right">Risk</th>
                  <th className="py-2.5 pr-3 text-right">Priority</th>
                  <th className="py-2.5 pr-3">Gate</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {freezeList.freeze_list.map((item, idx) => {
                  const isApproved = freezeList.approved_accounts.includes(
                    item.account_id
                  );
                  return (
                    <tr
                      key={item.account_id}
                      data-testid={`freeze-row-${item.account_id}`}
                      className="hover:bg-obsidian-800/70"
                    >
                      <td className="py-3 pr-3 font-mono text-chrome-400">
                        #{idx + 1}
                      </td>
                      <td className="py-3 pr-3 font-mono font-bold text-chrome-100">
                        {maskAccountId(item.account_id, role)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-right text-white font-semibold">
                        {formatINR(item.balance)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-right text-crimson-300">
                        {formatScore(item.risk)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-right text-chrome-300">
                        {Math.round(item.priority).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-crimson-500/15 text-crimson-300 border border-crimson-500/40">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          disabled={!isSupervisor || isApproved || approving}
                          onClick={() => setConfirmTarget(item)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-obsidian-950 hover:bg-crimson-500/20 border border-chrome-600/60 hover:border-crimson-500 text-chrome-200 hover:text-crimson-300 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-crimson-500"
                        >
                          {isApproved ? "Confirmed" : "Approve"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5">
          <WhatIfPanel
            delayHours={delayHours}
            whatIf={whatIf}
            onDelayChange={onDelayChange}
          />
        </div>
      </div>

      {/* Human Approval Confirmation Dialog */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-dialog-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmApprove(e)}
            className="w-full max-w-md rounded-2xl chrome-card border border-chrome-500/50 p-6 space-y-4 shadow-2xl"
          >
            <h3
              id="approve-dialog-title"
              className="text-lg font-bold text-chrome-100"
            >
              Confirm Human Approval Gate
            </h3>
            <p className="text-xs text-chrome-300 leading-relaxed">
              You are authorising a debit-freeze recommendation for account{" "}
              <strong className="font-mono text-crimson-400">
                {confirmTarget.account_id}
              </strong>{" "}
              (Held balance:{" "}
              <strong className="font-mono text-white">
                {formatINR(confirmTarget.balance)}
              </strong>
              ). This action will be recorded in the SHA-256 audit hash chain.
            </p>

            <div>
              <label
                htmlFor="investigator-input"
                className="block text-xs font-semibold text-chrome-300 mb-1.5"
              >
                Authorising Supervisor Name
              </label>
              <input
                id="investigator-input"
                type="text"
                required
                value={investigatorName}
                onChange={(e) => setInvestigatorName(e.target.value)}
                className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/60 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-xs font-medium text-chrome-200 focus:outline-none focus:ring-2 focus:ring-chrome-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={approving}
                className="px-4 py-2 rounded-lg bg-crimson-500 hover:bg-crimson-400 disabled:opacity-50 text-white text-xs font-bold shadow-laser focus:outline-none focus:ring-2 focus:ring-crimson-400"
              >
                {approving ? "Recording..." : "Confirm & Record Approval"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
