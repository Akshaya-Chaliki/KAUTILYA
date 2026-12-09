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
import { formatINR } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { emitToast } from "../common/Toast";
import { Tooltip } from "../common/Tooltip";
import {
  Callout,
  formatCanonicalAccountLabel,
  Money,
  RiskPill,
} from "../forensic/primitives";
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

const TABS = [
  { key: "requests", label: "Requests" },
  { key: "whatif", label: "What-if" },
  { key: "holds", label: "Hold clock" },
] as const;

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
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("requests");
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
  }, [
    freezeList.case_id,
    freezeList.approved_accounts.length,
    outboxRefreshTick,
  ]);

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
        title: "Freeze approval recorded",
        detail: `${confirmTargets.length} account(s) sealed to audit chain`,
        tone: "success",
      });
      setConfirmTargets(null);
    }
  };

  return (
    <section
      aria-label="Golden hour freeze list and what-if"
      className="space-y-5 tabular-nums"
    >
      {/* Page Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--ink)]">
            Freeze accounts
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            {isSupervisor
              ? "Review investigator freeze requests, sign PKCS#7 bank letters, and dispatch to Nodal Officers."
              : "Select accounts to freeze and submit a sealed request for Supervisor sign-off."}{" "}
            <Money
              amount={freezeList.total_recoverable}
              className="font-semibold text-[var(--ink)]"
            />{" "}
            held across all freezable accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isSupervisor && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-3 text-[12px] font-medium k-chip-warning">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Supervisor role required to sign</span>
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
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-4 text-[13px] font-medium text-[var(--on-violet)] transition-colors hover:bg-[var(--violet-hover)] disabled:opacity-50"
          >
            {isSupervisor ? (
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {pendingItems.length === 0
                ? "All freezes approved"
                : "Approve all freezes"}
            </span>
          </button>
        </div>
      </header>

      {/* Clean 3-Tab Navigation */}
      <div
        role="tablist"
        aria-label="Freeze views"
        className="flex gap-5 border-b border-[var(--hairline)]"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const step = e.key === "ArrowRight" ? 1 : TABS.length - 1;
          const next =
            TABS[(TABS.findIndex((t) => t.key === tab) + step) % TABS.length];
          setTab(next.key);
          document.getElementById(`freeze-tab-${next.key}`)?.focus();
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`freeze-tab-${t.key}`}
            aria-controls={`freeze-panel-${t.key}`}
            aria-selected={tab === t.key}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            className={`-mb-px h-9 border-b-2 px-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${tab === t.key
              ? "border-[var(--violet)] text-[var(--ink)]"
              : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
          >
            <span>{t.label}</span>
            {t.key === "holds" && (freezeList.holds?.length ?? 0) > 0 && (
              <span className="ml-1.5 rounded-[var(--r-input)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--ink-muted)]">
                {freezeList.holds?.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: REQUESTS (Maker-Checker Governance + Priority Accounts + Bank Outbox) */}
      <div
        role="tabpanel"
        id="freeze-panel-requests"
        aria-labelledby="freeze-tab-requests"
        hidden={tab !== "requests"}
        className="space-y-5"
      >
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

        {lastApproval && (
          <div
            data-testid="freeze-approval-confirmation"
            className="rounded-[var(--r-panel)] bg-[var(--verified-tint)] border border-[var(--verified-rule)] px-4 py-2.5 text-[13px] text-[var(--ink)] flex items-center gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-[var(--verified-text)] shrink-0" />
            <span>
              Freeze approval recorded for{" "}
              <code className="font-mono font-semibold text-[var(--violet)]">
                {maskAccountId(lastApproval.account_id, role)}
              </code>{" "}
              by <strong>{lastApproval.investigator}</strong> (logged at{" "}
              <span className="tabular-nums">{lastApproval.approved_at}</span>).
            </span>
          </div>
        )}

        {/* Priority-Ranked Accounts OR Grouped By Bank */}
        <div
          ref={tableRef}
          className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                {groupByBank
                  ? `Grouped by bank (${bankGroups.length} institutions)`
                  : `Priority-ranked accounts (${freezeList.freeze_list.length})`}
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)]">
                {groupByBank
                  ? "Consolidated balances by bank for single-letter Nodal Officer dispatch."
                  : "Ordered by freeze priority score (Held balance × Risk / 100)."}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={groupByBank}
              onClick={() => setGroupByBank((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-3 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${groupByBank
                ? "border-[var(--violet)] bg-[var(--violet-tint)] text-[var(--violet)]"
                : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--violet)]"
                }`}
            >
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Group by bank</span>
            </button>
          </div>

          {freezeList.freeze_list.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--ink-muted)]">
              No intermediary balances require freeze approval for this case.
            </div>
          ) : groupByBank ? (
            <div className="overflow-x-auto">
              <table
                className="w-full text-[13px] text-left border-collapse"
                data-testid="freeze-bank-table"
              >
                <thead>
                  <tr className="bg-[var(--paper)] border-b border-[var(--hairline)] text-[12px] font-medium text-[var(--ink-muted)]">
                    <th className="py-2 px-4 font-medium">Bank / institution</th>
                    <th className="py-2 px-3 font-medium">Accounts</th>
                    <th className="py-2 px-3 text-right font-medium">
                      This bank&apos;s letter
                    </th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {bankGroups.map((grp) => {
                    const allApproved = grp.approvedCount === grp.items.length;
                    return (
                      <tr
                        key={grp.bankName}
                        data-testid={`bank-row-${grp.bankName}`}
                        className="hover:bg-[var(--violet-hover-4)] transition-colors"
                      >
                        <td className="py-2.5 px-4 font-medium text-[var(--ink)]">
                          {grp.bankName}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {grp.items.map((it) => {
                              const info = getEntityDisplay(
                                it.account_id,
                                role
                              );
                              return (
                                <span
                                  key={it.account_id}
                                  className="rounded-[var(--r-input)] bg-[var(--paper)] border border-[var(--hairline)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]"
                                >
                                  {info.displayName}{" "}
                                  <code className="font-mono">
                                    ({info.idTag})
                                  </code>
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Money
                            amount={grp.totalHeld}
                            className="font-semibold text-[var(--ink)]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          {allApproved ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-medium k-chip-success">
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-medium k-chip-warning">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setLetterTarget(grp)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5 text-[var(--violet)]" />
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
                className="w-full text-[13px] text-left border-collapse"
                data-testid="freeze-list-table"
              >
                <thead>
                  <tr className="bg-[var(--paper)] border-b border-[var(--hairline)] text-[12px] font-medium text-[var(--ink-muted)]">
                    <th className="py-2 px-4 font-medium">Rank</th>
                    <th className="py-2 px-3 font-medium">Account</th>
                    <th className="py-2 px-3 text-right font-medium">
                      Held balance
                    </th>
                    <th className="py-2 px-3 font-medium">Risk</th>
                    <th className="py-2 px-3 text-right font-medium">
                      <Tooltip text="Priority = Held Balance × Risk / 100">
                        <span>Priority</span>
                      </Tooltip>
                    </th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-4 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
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
                        className={`transition-colors ${isNextToFreeze
                          ? "bg-[var(--violet-tint)]/35"
                          : "hover:bg-[var(--violet-hover-4)]"
                          }`}
                      >
                        <td className="py-2 px-4 text-[var(--ink-muted)] whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>#{idx + 1}</span>
                            {isNextToFreeze && (
                              <span className="rounded-[var(--r-input)] px-2 py-0.5 text-[11px] font-medium k-chip-accent">
                                Next to freeze
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <EntityLabel accountId={item.account_id} role={role} />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <Money
                            amount={item.balance}
                            className="font-semibold text-[var(--ink)]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <RiskPill score={item.risk} />
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                          {Math.round(item.priority).toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 px-3">
                          {isApproved ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-medium k-chip-success">
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-medium k-chip-warning">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-right relative">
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
                            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--violet)] hover:text-[var(--ink)]"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute right-4 mt-1 w-52 k-float-glass rounded-[var(--r-float)] p-1 z-20 text-left"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                disabled={
                                  !isSupervisor || isApproved || approving
                                }
                                title={
                                  !isSupervisor
                                    ? "Supervisor role required"
                                    : undefined
                                }
                                onClick={() => {
                                  setOpenMenuAccountId(null);
                                  setConfirmTargets([item]);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-[var(--r-input)] text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2"
                              >
                                {isSupervisor ? (
                                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--violet)]" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5 text-[var(--high-text)]" />
                                )}
                                <span>
                                  {isApproved
                                    ? "Already frozen"
                                    : isSupervisor
                                      ? "Approve account freeze"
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

        {/* Bank Nodal Dispatch Outbox */}
        {bankGroups.length > 0 && (
          <div
            data-testid="bank-dispatch-outbox-card"
            className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--ink)] flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[var(--violet)]" />
                  <span>Bank nodal dispatch outbox</span>
                </h2>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Approve holds first, then export signed{" "}
                  <code className="font-mono">.eml</code> packets or dispatch
                  via{" "}
                  {outboxData?.smtp_configured
                    ? `SMTP relay (${outboxData.smtp_host})`
                    : "air-gapped local outbox"}
                  .
                </p>
              </div>
              <span className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1 text-[12px] font-medium text-[var(--violet)]">
                {outboxData?.dispatches.length ?? 0} dispatched
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--hairline)]">
              {bankGroups.map((grp) => {
                const targetMeta = outboxData?.targets.find(
                  (t) => t.bank_name === grp.bankName
                );
                const sentCount =
                  outboxData?.dispatches.filter(
                    (d) => d.bank_name === grp.bankName
                  ).length ?? 0;
                return (
                  <div
                    key={grp.bankName}
                    className="border-b border-[var(--hairline)] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-[13px] font-semibold text-[var(--ink)] truncate">
                        {grp.bankName}
                      </div>
                      <code className="block text-[11px] font-mono text-[var(--ink-muted)] truncate">
                        {targetMeta?.nodal_email ?? "Nodal Compliance Desk"}
                      </code>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={
                            grp.approvedCount > 0
                              ? "k-chip-success px-2 py-0.5 rounded-[var(--r-input)]"
                              : "k-chip-warning px-2 py-0.5 rounded-[var(--r-input)]"
                          }
                        >
                          {grp.approvedCount}/{grp.items.length} approved
                        </span>
                        <span className="text-[var(--ink)]">
                          <Money amount={grp.totalHeld} className="font-medium" />{" "}
                          in this bank&apos;s letter
                        </span>
                        {sentCount > 0 && (
                          <span className="k-chip-accent px-2 py-0.5 rounded-[var(--r-input)]">
                            {sentCount} sent
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`open-dispatch-${grp.bankName}`}
                      onClick={() => setLetterTarget(grp)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--violet)]" />
                      <span>Letter &amp; dispatch</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {outboxData && outboxData.dispatches.length > 0 && (
              <div className="overflow-x-auto border-t border-[var(--hairline)]">
                <div className="bg-[var(--paper)] px-4 py-2 text-[12px] font-medium text-[var(--ink-muted)]">
                  Recorded dispatch log
                </div>
                <table
                  data-testid="dispatch-history-table"
                  className="w-full text-[12px] text-left border-collapse"
                >
                  <thead>
                    <tr className="border-y border-[var(--hairline)] bg-[var(--paper)] text-[var(--ink-muted)]">
                      <th className="py-2 px-4 font-medium">Dispatch ID</th>
                      <th className="py-2 px-3 font-medium">
                        Bank / recipient
                      </th>
                      <th className="py-2 px-3 font-medium">Mode</th>
                      <th className="py-2 px-3 font-medium">PDF SHA-256</th>
                      <th className="py-2 px-3 font-medium">Logged at (IST)</th>
                      <th className="py-2 px-4 text-right font-medium">
                        Packet
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {outboxData.dispatches.map((d) => (
                      <tr key={d.dispatch_id} className="text-[var(--ink)]">
                        <td className="py-2 px-4 font-mono text-[var(--violet)]">
                          {d.dispatch_id}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium">{d.bank_name}</div>
                          <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                            {d.recipient_email}
                          </code>
                        </td>
                        <td className="py-2 px-3">
                          <span className="k-chip-success px-2 py-0.5 rounded-[var(--r-input)] text-[11px]">
                            {d.delivery_mode === "smtp"
                              ? "SMTP relay"
                              : "Local outbox"}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {d.pdf_sha256.slice(0, 14)}…
                        </td>
                        <td className="py-2 px-3 text-[var(--ink-muted)]">
                          {d.dispatched_at_ist}
                        </td>
                        <td className="py-2 px-4 text-right">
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
                                window.setTimeout(
                                  () => URL.revokeObjectURL(url),
                                  1000
                                );
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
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
      </div>

      {/* TAB 2: WHAT-IF DELAY SIMULATOR */}
      <div
        role="tabpanel"
        id="freeze-panel-whatif"
        aria-labelledby="freeze-tab-whatif"
        hidden={tab !== "whatif"}
        className="space-y-5"
      >
        {comparison && (
          <div
            data-testid="manual-vs-kautilya-card"
            className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-4 py-2.5 bg-[var(--paper)]">
              <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                Manual response vs Kautilya
              </h2>
              <span className="text-[12px] text-[var(--ink-muted)]">
                Comparing {delayHours.toFixed(1)}h manual delay against 0h
                immediate freeze
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--hairline)]">
              <div className="p-4 space-y-1">
                <div className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Manual response ({delayHours.toFixed(1)}h delay)
                </div>
                <div className="text-[22px] font-semibold text-[var(--ink)]">
                  <Money amount={comparison.recoverableAfterDelay} />
                </div>
                <div
                  data-testid="manual-delta"
                  className={`text-[12px] font-medium ${comparison.leakageLoss > 0
                    ? "text-[var(--critical-text)]"
                    : "text-[var(--ink-muted)]"
                    }`}
                >
                  {comparison.leakageLoss > 0
                    ? `-${formatINR(comparison.leakageLoss)} (-${comparison.leakagePct.toFixed(1)}% leaked vs 0h)`
                    : "₹0 lost at 0.0h delay. Select a delay chip or drag the slider below."}
                </div>
              </div>

              <div className="p-4 space-y-1">
                <div className="text-[12px] font-medium text-[var(--violet)]">
                  Kautilya (0h immediate freeze)
                </div>
                <div className="text-[22px] font-semibold text-[var(--ink)]">
                  <Money amount={comparison.recoverableNow} />
                </div>
                <div
                  data-testid="kautilya-delta"
                  className="text-[12px] font-medium text-[var(--verified-text)]"
                >
                  {comparison.leakageLoss > 0
                    ? `+${formatINR(comparison.leakageLoss)} (+${comparison.leakagePct.toFixed(1)}% preserved over manual)`
                    : "100% of current held pool preserved"}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <WhatIfPanel
            delayHours={delayHours}
            whatIf={whatIf}
            whatIfCurve={whatIfCurve}
            totalRecoverable={freezeList.total_recoverable}
            onDelayChange={onDelayChange}
          />
        </div>
      </div>

      {/* TAB 3: STATUTORY HOLD CLOCK */}
      <div
        role="tabpanel"
        id="freeze-panel-holds"
        aria-labelledby="freeze-tab-holds"
        hidden={tab !== "holds"}
        className="space-y-4"
      >
        <div
          data-testid="hold-deadline-clock"
          className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
                <CalendarClock className="w-4 h-4 text-[var(--violet)]" />
                <span>Hold deadline clock</span>
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)]">
                90-day statutory hold window and 15-day prior SHO notice
                trigger, with +90d extension and legal direction tracking.
                Verify with a legal source.
              </p>
            </div>

            {onHoldAsOfChange && (
              <label className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
                <span>As-of date</span>
                <input
                  type="date"
                  data-testid="hold-as-of-input"
                  value={holdAsOfDate}
                  onChange={(e) => onHoldAsOfChange(e.target.value)}
                  className="!h-8 !px-2.5 !py-0 text-[12px]"
                />
              </label>
            )}
          </div>

          {(freezeList.holds?.length ?? 0) === 0 ? (
            <div className="p-6 text-center text-[13px] text-[var(--ink-muted)]">
              No approved holds active yet. Approving a freeze starts the 90-day
              hold clock with a 15-day prior SHO notice trigger.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="hold-deadlines-table"
                className="w-full text-[13px] text-left border-collapse"
              >
                <thead>
                  <tr className="bg-[var(--paper)] border-b border-[var(--hairline)] text-[12px] font-medium text-[var(--ink-muted)]">
                    <th className="py-2 px-4 font-medium">Account</th>
                    <th className="py-2 px-3 font-medium">Start</th>
                    <th className="py-2 px-3 font-medium">
                      SHO notice due (15d prior)
                    </th>
                    <th className="py-2 px-3 font-medium">Expiry</th>
                    <th className="py-2 px-3 font-medium">Remaining</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-4 text-right font-medium">
                      Supervisor actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {(freezeList.holds ?? []).map((h, idx) => (
                    <tr
                      key={`${h.account_id}-${idx}`}
                      data-testid={`hold-row-${h.account_id}`}
                      className="hover:bg-[var(--violet-hover-4)]"
                    >
                      <td className="py-2 px-4 font-medium text-[var(--ink)]">
                        {formatCanonicalAccountLabel(h.account_id, role).fullLabel}
                      </td>
                      <td className="py-2 px-3 text-[var(--ink)]">
                        {h.start_date}
                      </td>
                      <td className="py-2 px-3 font-medium text-[var(--high-text)]">
                        {h.sho_notice_due_date}
                      </td>
                      <td className="py-2 px-3 text-[var(--ink)]">
                        {h.expiry_date}
                        {h.extension_days > 0 && (
                          <span className="ml-1.5 text-[11px] text-[var(--violet)]">
                            (+{h.extension_days}d)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[var(--ink)]">
                        {h.covered_by_legal_direction
                          ? h.legal_direction_ref || "Legal direction active"
                          : `${h.days_remaining}d`}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          data-testid={`hold-status-${h.account_id}`}
                          className={`inline-flex items-center px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-medium ${getHoldBadgeStyle(
                            h.status
                          )}`}
                        >
                          {h.status}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right">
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
                                  title: "Statutory hold extended",
                                  detail: `${maskAccountId(h.account_id, role)} extended by +90d`,
                                  tone: "info",
                                });
                              }}
                              className="inline-flex h-7 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-40"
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
                                  title: "Legal direction recorded",
                                  detail: `${maskAccountId(h.account_id, role)} covered under BNSS Sec 106`,
                                  tone: "success",
                                });
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-40"
                            >
                              <Scale className="w-3 h-3 text-[var(--verified-text)]" />
                              <span>Legal direction</span>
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
      </div>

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
          className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] backdrop-blur-[6px] flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleConfirmApprove(e)}
            className="w-full max-w-md rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-float)] p-5 space-y-4"
          >
            <h3
              id="approve-dialog-title"
              className="text-[15px] font-semibold text-[var(--ink)]"
            >
              Confirm supervisor approval gate
            </h3>
            <p className="text-[13px] text-[var(--ink)] leading-relaxed">
              You are authorising debit-freeze orders for{" "}
              <strong className="text-[var(--violet)]">
                {confirmTargets
                  .map(
                    (t) =>
                      formatCanonicalAccountLabel(t.account_id, role).fullLabel
                  )
                  .join(", ")}
              </strong>{" "}
              (Total held:{" "}
              <Money
                amount={confirmTargets.reduce(
                  (sum, item) => sum + item.balance,
                  0
                )}
                className="font-semibold"
              />
              ). Every approval is sealed to the SHA-256 audit hash chain.
            </p>
            <Callout variant="gate">
              Nothing is recorded until you confirm.
            </Callout>

            <div className="space-y-1.5">
              <label
                htmlFor="investigator-input"
                className="block text-[12px] font-medium text-[var(--ink)]"
              >
                Authorising supervisor name
              </label>
              <input
                id="investigator-input"
                type="text"
                value={investigatorName}
                onChange={(e) => setInvestigatorName(e.target.value)}
                required
                className="w-full h-9 px-3 text-[13px]"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmTargets(null)}
                className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={approving}
                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-4 text-[13px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
              >
                {approving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {approving ? "Recording..." : "Confirm & record approval"}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};