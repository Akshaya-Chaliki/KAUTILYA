import React, { useState } from "react";
import {
  CheckCircle2,
  Lock,
  MoreHorizontal,
  ShieldCheck,
} from "lucide-react";
import type {
  FreezeApprovalResponse,
  FreezeItem,
  FreezeListResponse,
  Role,
  WhatIfResponse,
} from "../../api/types";
import { formatINR, formatScore } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";
import { Tooltip } from "../common/Tooltip";
import { WhatIfPanel } from "./WhatIfPanel";

interface FreezeListPanelProps {
  freezeList: FreezeListResponse;
  whatIf: WhatIfResponse | null;
  whatIfCurve?: WhatIfResponse[];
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

function getRiskBarColor(risk: number): string {
  if (risk >= 75) return "bg-[#EF4444]";
  if (risk >= 40) return "bg-[#F59E0B]";
  return "bg-[#10B981]";
}

export const FreezeListPanel: React.FC<FreezeListPanelProps> = ({
  freezeList,
  whatIf,
  whatIfCurve,
  delayHours,
  onDelayChange,
  role,
  approving,
  lastApproval,
  onApproveFreeze,
}) => {
  const isSupervisor = canApproveFreezes(role);
  const [confirmTargets, setConfirmTargets] = useState<FreezeItem[] | null>(
    null
  );
  const [investigatorName, setInvestigatorName] = useState("Inspector_Sharma");
  const [openMenuAccountId, setOpenMenuAccountId] = useState<string | null>(
    null
  );

  const pendingItems = freezeList.freeze_list.filter(
    (item) => !freezeList.approved_accounts.includes(item.account_id)
  );

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTargets || confirmTargets.length === 0) return;
    const actor = investigatorName.trim() || "Supervisor";
    let ok = true;
    for (const item of confirmTargets) {
      const res = await onApproveFreeze(item.account_id, actor);
      if (!res) ok = false;
    }
    if (ok) {
      setConfirmTargets(null);
    }
  };

  return (
    <section
      aria-label="Golden hour freeze list and what-if"
      className="space-y-6"
    >
      {/* Page Header Row with Primary Approve All Freezes CTA (No duplicate summary card) */}
      <PageHeader
        title="Freeze Prioritization"
        description="Execute supervisor-gated debit freezes on prioritized accounts and model Golden-Hour recovery decay."
        actions={
          <div className="flex items-center gap-3">
            {!isSupervisor && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] bg-[#F59E0B]/15 rounded-xl px-3 py-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Supervisor role required</span>
              </span>
            )}
            <button
              type="button"
              disabled={!isSupervisor || pendingItems.length === 0 || approving}
              title={
                !isSupervisor
                  ? "Supervisor role required"
                  : pendingItems.length === 0
                    ? "All candidate accounts are already frozen"
                    : "Approve prioritized freeze orders"
              }
              onClick={() => setConfirmTargets(pendingItems)}
              className="k-btn-primary px-5"
            >
              {isSupervisor ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {pendingItems.length === 0
                  ? "All Freezes Approved"
                  : "Approve All Freezes"}
              </span>
            </button>
          </div>
        }
      />

      {/* Confirmation Notice after real API response */}
      {lastApproval && (
        <div
          data-testid="freeze-approval-confirmation"
          className="rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 px-5 py-3.5 text-sm text-[#F1F5F9] flex items-center gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
          <span>
            API confirmed freeze approval for{" "}
            <strong className="font-mono text-[#22D3EE]">
              {maskAccountId(lastApproval.account_id, role)}
            </strong>{" "}
            by <strong>{lastApproval.investigator}</strong> at{" "}
            <span className="font-mono text-xs text-[#CBD5E1]">
              {lastApproval.approved_at}
            </span>
            .
          </span>
        </div>
      )}

      {/* Priority-Ranked Table */}
      <div className="k-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#F1F5F9]">
            Priority-Ranked Accounts ({freezeList.freeze_list.length})
          </h2>
          <span className="text-xs font-medium text-[#94A3B8]">
            Ordered by freeze priority score
          </span>
        </div>

        {freezeList.freeze_list.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#94A3B8]">
            No intermediary balances require freeze approval for this case.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left tabular-nums"
              data-testid="freeze-list-table"
            >
              <thead className="text-xs font-semibold text-[#94A3B8] border-b border-white/[0.06]">
                <tr>
                  <th className="py-3 pr-3">Rank</th>
                  <th className="py-3 pr-3">Account</th>
                  <th className="py-3 pr-3 text-right">Held Balance</th>
                  <th className="py-3 pr-3">Risk</th>
                  <th className="py-3 pr-3 text-right">
                    <Tooltip text="Priority = Held Balance × Risk / 100">
                      <span>Priority</span>
                    </Tooltip>
                  </th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {freezeList.freeze_list.map((item, idx) => {
                  const isApproved = freezeList.approved_accounts.includes(
                    item.account_id
                  );
                  const isNextToFreeze = idx === 0 && !isApproved;
                  const menuOpen = openMenuAccountId === item.account_id;

                  return (
                    <tr
                      key={item.account_id}
                      data-testid={`freeze-row-${item.account_id}`}
                      className={`transition-colors duration-150 ${isNextToFreeze
                        ? "bg-[#22D3EE]/[0.07]"
                        : "hover:bg-[#1A2233]/70"
                        }`}
                    >
                      <td className="py-3.5 pr-3 font-mono text-[#94A3B8]">
                        <div className="flex items-center gap-2">
                          <span>#{idx + 1}</span>
                          {isNextToFreeze && (
                            <span className="text-xs font-sans font-medium px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 text-[#22D3EE]">
                              Next to freeze
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 pr-3">
                        <EntityLabel accountId={item.account_id} role={role} />
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-right text-[#F1F5F9] font-semibold">
                        {formatINR(item.balance)}
                      </td>
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center gap-2.5 min-w-[120px]">
                          <div className="w-16 h-2 rounded-full bg-[#1A2233] overflow-hidden shrink-0">
                            <div
                              className={`h-full rounded-full ${getRiskBarColor(
                                item.risk
                              )}`}
                              style={{
                                width: `${Math.min(100, Math.max(4, item.risk))}%`,
                              }}
                            />
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#F1F5F9]">
                            {formatScore(item.risk)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-right text-[#CBD5E1]">
                        {Math.round(item.priority).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3.5 pr-3">
                        {isApproved ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#10B981]/15 text-[#10B981]">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F59E0B]/15 text-[#F59E0B]">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 text-right relative">
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-label={`Actions for ${maskAccountId(
                            item.account_id,
                            role
                          )}`}
                          onClick={() =>
                            setOpenMenuAccountId(
                              menuOpen ? null : item.account_id
                            )
                          }
                          className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-[#1A2233] text-[#CBD5E1] hover:text-[#22D3EE] transition-colors focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 mt-1 w-48 rounded-xl bg-[#1A2233] border border-white/[0.1] p-1.5 shadow-xl z-20 text-left"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              disabled={!isSupervisor || isApproved || approving}
                              title={
                                !isSupervisor
                                  ? "Supervisor role required"
                                  : undefined
                              }
                              onClick={() => {
                                setOpenMenuAccountId(null);
                                setConfirmTargets([item]);
                              }}
                              className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-[#F1F5F9] hover:bg-[#121826] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                              {isSupervisor ? (
                                <ShieldCheck className="w-3.5 h-3.5 text-[#22D3EE]" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                              )}
                              <span>
                                {isApproved
                                  ? "Already Frozen"
                                  : isSupervisor
                                    ? "Approve Account Freeze"
                                    : "Supervisor role required"}
                              </span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full-Width What-If Delay Chart Card */}
      <WhatIfPanel
        delayHours={delayHours}
        whatIf={whatIf}
        whatIfCurve={whatIfCurve}
        totalRecoverable={freezeList.total_recoverable}
        onDelayChange={onDelayChange}
      />

      {/* Human Approval Confirmation Dialog */}
      {confirmTargets && confirmTargets.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-dialog-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmApprove(e)}
            className="w-full max-w-md rounded-2xl bg-[#121826] border border-white/[0.1] p-6 space-y-5 shadow-2xl"
          >
            <h3
              id="approve-dialog-title"
              className="text-lg font-bold text-[#F1F5F9]"
            >
              Confirm Human Approval Gate
            </h3>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              You are authorising debit-freeze orders for{" "}
              <strong className="font-mono text-[#22D3EE]">
                {confirmTargets.map((t) => t.account_id).join(", ")}
              </strong>{" "}
              (Total held:{" "}
              <strong className="font-mono text-[#F1F5F9]">
                {formatINR(
                  confirmTargets.reduce((sum, item) => sum + item.balance, 0)
                )}
              </strong>
              ). Every approval is sealed to the SHA-256 audit hash chain.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="investigator-input"
                className="block text-sm font-medium text-[#CBD5E1]"
              >
                Authorising Supervisor Name
              </label>
              <input
                id="investigator-input"
                type="text"
                value={investigatorName}
                onChange={(e) => setInvestigatorName(e.target.value)}
                required
                className="w-full h-10 px-3"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmTargets(null)}
                className="k-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={approving}
                className="k-btn-primary px-5"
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
