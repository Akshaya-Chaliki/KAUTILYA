import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Lock,
  Mail,
  MoreHorizontal,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  downloadArchivedDispatchEml,
  fetchDispatchOutbox,
} from "../../api/client";
import type {
  DispatchOutboxListResponse,
  FreezeApprovalResponse,
  FreezeItem,
  FreezeListResponse,
  HoldDeadlineItem,
  Role,
  WhatIfResponse,
} from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR, formatScore } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";
import { emitToast } from "../common/Toast";
import { Tooltip } from "../common/Tooltip";
import { FreezeLetterModal } from "./FreezeLetterModal";
import { MakerCheckerFreezePanel } from "./MakerCheckerFreezePanel";
import { normalizeWhatIfPoint, WhatIfPanel } from "./WhatIfPanel";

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
  holdAsOfDate?: string;
  onHoldAsOfChange?: (asOf: string) => void;
  onExtendHold?: (
    accountId: string,
    extensionDays: number,
    actor: string
  ) => Promise<void>;
  onCoverHoldLegal?: (
    accountId: string,
    reference: string,
    actor: string
  ) => Promise<void>;
  actorName?: string;
  currentUsername?: string;
  onAuditUpdated?: () => Promise<void> | void;
}

function getHoldBadgeStyle(status: HoldDeadlineItem["status"]): string {
  switch (status) {
    case "covered by legal direction":
      return "k-chip-success";
    case "extended":
      return "k-chip-accent";
    case "notice due":
      return "k-chip-warning";
    case "expired":
      return "k-chip-danger";
    default:
      return "k-chip-success";
  }
}

function getRiskBarColor(risk: number): string {
  if (risk >= 75) return "bg-[var(--critical)]";
  if (risk >= 40) return "bg-[var(--high)]";
  return "bg-[var(--safe)]";
}

interface BankGroup {
  bankName: string;
  items: FreezeItem[];
  totalHeld: number;
  approvedCount: number;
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
  holdAsOfDate = "",
  onHoldAsOfChange,
  onExtendHold,
  onCoverHoldLegal,
  actorName,
  currentUsername,
  onAuditUpdated,
}) => {
  const isSupervisor = canApproveFreezes(role);
  const [confirmTargets, setConfirmTargets] = useState<FreezeItem[] | null>(
    null
  );
  const [investigatorName, setInvestigatorName] = useState("Inspector_Sharma");
  const [openMenuAccountId, setOpenMenuAccountId] = useState<string | null>(
    null
  );
  const [groupByBank, setGroupByBank] = useState(false);
  const [letterTarget, setLetterTarget] = useState<BankGroup | null>(null);
  const [outboxData, setOutboxData] =
    useState<DispatchOutboxListResponse | null>(null);
  const [outboxRefreshTick, setOutboxRefreshTick] = useState(0);
  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchDispatchOutbox(freezeList.case_id)
      .then((res) => {
        if (!cancelled) setOutboxData(res);
      })
      .catch(() => {
        // Ignore in isolated component unit tests without backend mock.
      });
    return () => {
      cancelled = true;
    };
  }, [freezeList.case_id, freezeList.approved_accounts.length, outboxRefreshTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuAccountId(null);
        setConfirmTargets(null);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        openMenuAccountId &&
        tableRef.current &&
        !tableRef.current.contains(e.target as Node)
      ) {
        setOpenMenuAccountId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [openMenuAccountId]);

  const pendingItems = freezeList.freeze_list.filter(
    (item) => !freezeList.approved_accounts.includes(item.account_id)
  );

  const comparison = whatIf
    ? normalizeWhatIfPoint(whatIf, freezeList.total_recoverable)
    : null;

  const bankGroups = useMemo<BankGroup[]>(() => {
    const map = new Map<string, BankGroup>();
    for (const item of freezeList.freeze_list) {
      const info = getEntityDisplay(item.account_id, role);
      const bank = info.bankName ?? "Other Financial Institution";
      const existing = map.get(bank);
      const isApp = freezeList.approved_accounts.includes(item.account_id);
      if (existing) {
        existing.items.push(item);
        existing.totalHeld += item.balance;
        if (isApp) existing.approvedCount += 1;
      } else {
        map.set(bank, {
          bankName: bank,
          items: [item],
          totalHeld: item.balance,
          approvedCount: isApp ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalHeld - a.totalHeld);
  }, [freezeList.freeze_list, freezeList.approved_accounts, role]);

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
      emitToast({
        title: "Freeze Approval Recorded",
        detail: `${confirmTargets.length} account(s) sealed to audit chain`,
        tone: "success",
      });
      setConfirmTargets(null);
    }
  };

  return (
    <section
      aria-label="Golden hour freeze list and what-if"
      className="space-y-6"
    >
      <PageHeader
        eyebrow="Step 3 · Supervisor-Gated Asset Freezing"
        title="Freeze Prioritization"
        description="Execute supervisor-gated debit freezes on prioritized accounts and model Golden-Hour recovery decay."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {!isSupervisor && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium k-chip-warning rounded-xl px-3 py-2">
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

      {/* Maker-Checker Freeze Governance Panel */}
      <MakerCheckerFreezePanel
        caseId={freezeList.case_id}
        candidates={freezeList.freeze_list}
        role={role}
        currentUsername={currentUsername}
        onWorkflowUpdated={async () => {
          setOutboxRefreshTick((t) => t + 1);
          await onAuditUpdated?.();
        }}
      />

      {/* Hero Comparison Card: Manual response vs Kautilya */}
      {comparison && (
        <div
          data-testid="manual-vs-kautilya-card"
          className="k-card space-y-4 tabular-nums"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text)]">
              Manual response vs Kautilya
            </h2>
            <span className="text-xs text-[var(--text-secondary)]">
              Comparing selected {delayHours.toFixed(1)}h response delay against
              0h freeze
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="k-tile p-4 space-y-1.5">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Manual response ({delayHours.toFixed(1)}h delay)
              </div>
              <div className="text-2xl font-bold font-mono text-[var(--text)]">
                {formatINR(comparison.recoverableAfterDelay)}
              </div>
              <div
                data-testid="manual-delta"
                className={`text-xs font-semibold ${
                  comparison.leakageLoss > 0
                    ? "text-[var(--critical)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {comparison.leakageLoss > 0
                  ? `-${formatINR(comparison.leakageLoss)} (-${comparison.leakagePct.toFixed(1)}% leaked vs 0h)`
                  : "₹0 lost at 0.0h delay — slide What-If below to test delay"}
              </div>
            </div>

            <div className="k-tile p-4 space-y-1.5 border border-[var(--primary)]">
              <div className="text-xs font-medium text-[var(--link)]">
                Kautilya (0h immediate freeze)
              </div>
              <div className="text-2xl font-bold font-mono text-[var(--text)]">
                {formatINR(comparison.recoverableNow)}
              </div>
              <div
                data-testid="kautilya-delta"
                className="text-xs font-semibold text-[var(--safe)]"
              >
                {comparison.leakageLoss > 0
                  ? `+${formatINR(comparison.leakageLoss)} (+${comparison.leakagePct.toFixed(1)}% preserved over manual)`
                  : "100% of current held pool preserved"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Notice after real API response */}
      {lastApproval && (
        <div
          data-testid="freeze-approval-confirmation"
          className="rounded-2xl bg-[var(--safe-soft)] border border-[var(--success-border)] px-5 py-3.5 text-sm text-[var(--text)] flex items-center gap-3 k-page-enter"
        >
          <CheckCircle2 className="w-5 h-5 text-[var(--safe)] shrink-0" />
          <span>
            API confirmed freeze approval for{" "}
            <strong className="font-mono text-[var(--link)]">
              {maskAccountId(lastApproval.account_id, role)}
            </strong>{" "}
            by <strong>{lastApproval.investigator}</strong> at{" "}
            <span className="font-mono text-xs text-[var(--text)]">
              {lastApproval.approved_at}
            </span>
            .
          </span>
        </div>
      )}

      {/* Priority-Ranked Table OR Grouped By Bank View */}
      <div ref={tableRef} className="k-glass-solid p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              {groupByBank
                ? `Grouped by Bank (${bankGroups.length} institutions)`
                : `Priority-Ranked Accounts (${freezeList.freeze_list.length})`}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {groupByBank
                ? "Consolidated freeze volume by bank for single-letter Nodal Officer dispatch."
                : "Ordered by freeze priority score (Held Balance × Risk / 100)."}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={groupByBank}
            onClick={() => setGroupByBank((v) => !v)}
            className={`h-9 px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-2 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
              groupByBank
                ? "bg-[var(--selected)] border-[var(--primary)] text-[var(--link)]"
                : "bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)]"
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Group by bank</span>
          </button>
        </div>

        {freezeList.freeze_list.length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
            No intermediary balances require freeze approval for this case.
          </div>
        ) : groupByBank ? (
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left tabular-nums"
              data-testid="freeze-bank-table"
            >
              <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]">
                <tr>
                  <th className="py-3 pr-3">Bank / Institution</th>
                  <th className="py-3 pr-3">Accounts</th>
                  <th className="py-3 pr-3 text-right">Total Held</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {bankGroups.map((grp) => {
                  const allApproved = grp.approvedCount === grp.items.length;
                  return (
                    <tr
                      key={grp.bankName}
                      data-testid={`bank-row-${grp.bankName}`}
                      className="hover:bg-[var(--surface-muted)] transition-colors"
                    >
                      <td className="py-3.5 pr-3 font-semibold text-[var(--text)]">
                        {grp.bankName}
                      </td>
                      <td className="py-3.5 pr-3">
                        <div className="text-xs font-medium text-[var(--text)]">
                          {grp.items.length}{" "}
                          {grp.items.length === 1 ? "account" : "accounts"}
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {grp.items.map((it) => {
                            const info = getEntityDisplay(it.account_id, role);
                            return (
                              <span
                                key={it.account_id}
                                className="text-xs px-2 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--text-secondary)]"
                              >
                                {info.displayName} ({info.idTag})
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-right font-bold text-[var(--text)]">
                        {formatINR(grp.totalHeld)}
                      </td>
                      <td className="py-3.5 pr-3">
                        {allApproved ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium k-chip-success">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium k-chip-warning">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setLetterTarget(grp)}
                          className="k-btn-secondary !h-9 !px-3 text-xs whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5 text-[var(--link)]" />
                          <span>Generate freeze request letter</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left tabular-nums"
              data-testid="freeze-list-table"
            >
              <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]">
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
              <tbody className="divide-y divide-[var(--border)]">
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
                      style={
                        { "--k-stagger": Math.min(idx, 12) } as React.CSSProperties
                      }
                      className={`k-stagger-item transition-colors duration-150 ${
                        isNextToFreeze
                          ? "bg-[var(--primary)]/[0.07]"
                          : "hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <td className="py-3.5 pr-3 font-mono text-[var(--text-secondary)]">
                        <div className="flex items-center gap-2">
                          <span>#{idx + 1}</span>
                          {isNextToFreeze && (
                            <span className="text-xs font-sans font-medium px-2.5 py-0.5 rounded-full k-chip-accent whitespace-nowrap">
                              Next to freeze
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 pr-3">
                        <EntityLabel accountId={item.account_id} role={role} />
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-right text-[var(--text)] font-semibold">
                        {formatINR(item.balance)}
                      </td>
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center gap-2.5 min-w-[120px]">
                          <div className="w-16 h-2 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] overflow-hidden shrink-0">
                            <div
                              className={`h-full rounded-full ${getRiskBarColor(
                                item.risk
                              )}`}
                              style={{
                                width: `${Math.min(100, Math.max(4, item.risk))}%`,
                              }}
                            />
                          </div>
                          <span className="font-mono text-sm font-semibold text-[var(--text)]">
                            {formatScore(item.risk)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-right text-[var(--text)]">
                        {Math.round(item.priority).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3.5 pr-3">
                        {isApproved ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium k-chip-success">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium k-chip-warning">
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
                          className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text)] hover:text-[var(--link)] hover:border-[var(--primary)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 mt-1 w-52 k-glass-3 k-modal-enter p-1.5 z-20 text-left"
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
                              className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                              {isSupervisor ? (
                                <ShieldCheck className="w-3.5 h-3.5 text-[var(--link)]" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-[var(--high)]" />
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

      {/* Hold Deadline Clock */}
      <div
        data-testid="hold-deadline-clock"
        className="k-glass-solid p-5 sm:p-6 space-y-4 tabular-nums"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
              <CalendarClock className="w-4 h-4 text-[var(--link)]" />
              <span>Hold Deadline Clock</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              90-day statutory hold window, 15-day SHO notice trigger (VERIFY
              WITH A LEGAL SOURCE), optional +90d extension, and legal direction
              tracking.
            </p>
          </div>

          {onHoldAsOfChange && (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>As-of date</span>
              <input
                type="date"
                data-testid="hold-as-of-input"
                value={holdAsOfDate}
                onChange={(e) => onHoldAsOfChange(e.target.value)}
                className="!h-9 !px-2.5 !py-1 !text-xs font-mono"
              />
            </label>
          )}
        </div>

        {(freezeList.holds?.length ?? 0) === 0 ? (
          <div className="k-tile p-4 text-xs text-[var(--text-secondary)]">
            No approved holds active yet. Approving a freeze starts the 90-day
            hold clock with a 15-day prior SHO notice trigger.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              data-testid="hold-deadlines-table"
              className="w-full text-xs text-left"
            >
              <thead className="font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]">
                <tr>
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="py-2.5 pr-3">Start</th>
                  <th className="py-2.5 pr-3">SHO Notice Due (15d prior)</th>
                  <th className="py-2.5 pr-3">Expiry</th>
                  <th className="py-2.5 pr-3">Remaining</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Supervisor Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(freezeList.holds ?? []).map((h, idx) => (
                  <tr
                    key={`${h.account_id}-${idx}`}
                    data-testid={`hold-row-${h.account_id}`}
                    className="hover:bg-[var(--surface-muted)]"
                  >
                    <td className="py-3 pr-3 font-mono text-[var(--text)]">
                      {h.account_id.includes("*") || role === "viewer"
                        ? maskAccountId(h.account_id, role)
                        : h.account_id}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[var(--text)]">
                      {h.start_date}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[var(--high)]">
                      {h.sho_notice_due_date}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[var(--text)]">
                      {h.expiry_date}
                      {h.extension_days > 0 && (
                        <span className="ml-1.5 text-[11px] text-[var(--link)]">
                          (+{h.extension_days}d)
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[var(--text)]">
                      {h.covered_by_legal_direction
                        ? h.legal_direction_ref || "Legal direction active"
                        : `${h.days_remaining}d`}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        data-testid={`hold-status-${h.account_id}`}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${getHoldBadgeStyle(
                          h.status
                        )}`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {onExtendHold && (
                          <button
                            type="button"
                            disabled={
                              !isSupervisor ||
                              h.covered_by_legal_direction ||
                              h.extension_days >= 90
                            }
                            data-testid={`hold-extend-btn-${h.account_id}`}
                            onClick={async () => {
                              await onExtendHold(
                                h.account_id,
                                90 - h.extension_days,
                                investigatorName.trim() || "Supervisor"
                              );
                              emitToast({
                                title: "Statutory Hold Extended",
                                detail: `${maskAccountId(h.account_id, role)} extended by +90d`,
                                tone: "info",
                              });
                            }}
                            className="k-btn-secondary !h-8 !px-2.5 text-[11px] disabled:opacity-40"
                          >
                            Extend +90d
                          </button>
                        )}
                        {onCoverHoldLegal && (
                          <button
                            type="button"
                            disabled={
                              !isSupervisor || h.covered_by_legal_direction
                            }
                            data-testid={`hold-legal-btn-${h.account_id}`}
                            onClick={async () => {
                              await onCoverHoldLegal(
                                h.account_id,
                                "BNSS Sec 106 Order",
                                investigatorName.trim() || "Supervisor"
                              );
                              emitToast({
                                title: "Legal Direction Recorded",
                                detail: `${maskAccountId(h.account_id, role)} covered under BNSS Sec 106`,
                                tone: "success",
                              });
                            }}
                            className="k-btn-secondary !h-8 !px-2.5 text-[11px] disabled:opacity-40"
                          >
                            <Scale className="w-3 h-3 text-[var(--safe)]" />
                            <span>Legal Direction</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bank Nodal Dispatch Outbox */}
      {bankGroups.length > 0 && (
        <div
          data-testid="bank-dispatch-outbox-card"
          className="k-card space-y-4 tabular-nums"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--link)]" />
                <span>Bank Nodal Dispatch Outbox</span>
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Two-key governance: approve freeze holds first, then export signed RFC 5322{" "}
                <code className="font-mono text-[var(--text)]">.eml</code> packets or dispatch via{" "}
                {outboxData?.smtp_configured
                  ? `SMTP relay (${outboxData.smtp_host})`
                  : "Air-Gapped Local Outbox"}
                .
              </p>
            </div>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-[var(--surface-muted)] text-[var(--link)] border border-[var(--border)]">
              {outboxData?.dispatches.length ?? 0} Dispatched
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {bankGroups.map((grp) => {
              const targetMeta = outboxData?.targets.find(
                (t) => t.bank_name === grp.bankName
              );
              const sentCount =
                outboxData?.dispatches.filter((d) => d.bank_name === grp.bankName)
                  .length ?? 0;
              return (
                <div
                  key={grp.bankName}
                  className="k-tile p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-semibold text-[var(--text)] truncate">
                      {grp.bankName}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
                      {targetMeta?.nodal_email ?? "Nodal Compliance Desk"}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={
                          grp.approvedCount > 0
                            ? "k-chip-success px-2 py-0.5 rounded-full"
                            : "k-chip-warning px-2 py-0.5 rounded-full"
                        }
                      >
                        {grp.approvedCount}/{grp.items.length} approved
                      </span>
                      <span className="font-mono text-[var(--text)]">
                        {formatINR(grp.totalHeld)}
                      </span>
                      {sentCount > 0 && (
                        <span className="k-chip-accent px-2 py-0.5 rounded-full">
                          {sentCount} sent
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`open-dispatch-${grp.bankName}`}
                    onClick={() => setLetterTarget(grp)}
                    className="k-btn-secondary !h-9 !px-3 text-xs shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5 text-[var(--link)]" />
                    <span>Letter &amp; Dispatch</span>
                  </button>
                </div>
              );
            })}
          </div>

          {outboxData && outboxData.dispatches.length > 0 && (
            <div className="overflow-x-auto border-t border-[var(--border)] pt-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
                Recorded Dispatch Log
              </div>
              <table
                data-testid="dispatch-history-table"
                className="w-full text-xs text-left tabular-nums"
              >
                <thead className="text-[var(--text-secondary)] border-b border-[var(--border)]">
                  <tr>
                    <th className="py-2 pr-3">Dispatch ID</th>
                    <th className="py-2 pr-3">Bank / Nodal Recipient</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3">PDF SHA-256</th>
                    <th className="py-2 pr-3">Dispatched (IST)</th>
                    <th className="py-2 text-right">Packet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {outboxData.dispatches.map((d) => (
                    <tr key={d.dispatch_id} className="text-[var(--text)]">
                      <td className="py-2 pr-3 font-mono text-[var(--link)]">
                        {d.dispatch_id}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="font-medium">{d.bank_name}</div>
                        <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {d.recipient_email}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <span className="k-chip-success px-2 py-0.5 rounded-full text-[11px]">
                          {d.delivery_mode === "smtp" ? "SMTP Relay" : "Local Outbox"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-[var(--text)]">
                        {d.pdf_sha256.slice(0, 14)}…
                      </td>
                      <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">
                        {d.dispatched_at_ist}
                      </td>
                      <td className="py-2 text-right">
                        {role !== "viewer" && (
                          <button
                            type="button"
                            onClick={async () => {
                              const { blob, filename } =
                                await downloadArchivedDispatchEml(
                                  freezeList.case_id,
                                  d.dispatch_id
                                );
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = filename;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                            }}
                            className="k-btn-secondary !h-7 !px-2.5 text-[11px]"
                          >
                            <Download className="w-3 h-3" />
                            <span>.eml</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Freeze Request Letter Modal */}
      {letterTarget && (
        <FreezeLetterModal
          bankName={letterTarget.bankName}
          caseId={freezeList.case_id}
          items={letterTarget.items}
          totalHeld={letterTarget.totalHeld}
          approvedCount={letterTarget.approvedCount}
          role={role}
          actorName={actorName}
          onAuditUpdated={onAuditUpdated}
          onDispatched={() => setOutboxRefreshTick((t) => t + 1)}
          onClose={() => setLetterTarget(null)}
        />
      )}

      {/* Human Approval Confirmation Dialog */}
      {confirmTargets && confirmTargets.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-dialog-title"
          onClick={() => setConfirmTargets(null)}
          className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleConfirmApprove(e)}
            className="w-full max-w-md k-glass-3 k-modal-enter p-6 space-y-5"
          >
            <h3
              id="approve-dialog-title"
              className="text-lg font-bold text-[var(--text)]"
            >
              Confirm Human Approval Gate
            </h3>
            <p className="text-sm text-[var(--text)] leading-relaxed">
              You are authorising debit-freeze orders for{" "}
              <strong className="font-mono text-[var(--link)]">
                {confirmTargets.map((t) => t.account_id).join(", ")}
              </strong>{" "}
              (Total held:{" "}
              <strong className="font-mono text-[var(--text)]">
                {formatINR(
                  confirmTargets.reduce((sum, item) => sum + item.balance, 0)
                )}
              </strong>
              ). Every approval is sealed to the SHA-256 audit hash chain.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="investigator-input"
                className="block text-sm font-medium text-[var(--text)]"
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
                {approving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {approving ? "Recording..." : "Confirm & Record Approval"}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
