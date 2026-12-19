import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  Mail,
  Scale,
  ShieldBan,
  Timer,
} from "lucide-react";
import {
  downloadArchivedDispatchEml,
  fetchDispatchOutbox,
} from "../../api/client";
import type {
  DispatchOutboxListResponse,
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
  onSwitchToCase?: (caseId: string) => Promise<void> | void;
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
  { key: "requests", label: "Requests", icon: ShieldBan },
  { key: "whatif", label: "What-if", icon: Timer },
  { key: "holds", label: "Hold clock", icon: CalendarClock },
] as const;

interface BankGroup {
  bankName: string;
  items: FreezeItem[];
  totalHeld: number;
  approvedCount: number;
  confirmedCount: number;
}

export const FreezeListPanel: React.FC<FreezeListPanelProps> = ({
  freezeList,
  whatIf,
  whatIfCurve,
  delayHours,
  onDelayChange,
  role,
  holdAsOfDate = "",
  onHoldAsOfChange,
  onExtendHold,
  onCoverHoldLegal,
  actorName,
  currentUsername,
  onAuditUpdated,
  onSwitchToCase,
}) => {
  const isSupervisor = canApproveFreezes(role);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("requests");
  const [groupByBank, setGroupByBank] = useState(false);
  const [letterTarget, setLetterTarget] = useState<BankGroup | null>(null);
  const [outboxData, setOutboxData] =
    useState<DispatchOutboxListResponse | null>(null);
  const [outboxRefreshTick, setOutboxRefreshTick] = useState(0);

  const confirmedHoldSet = useMemo(
    () => new Set((freezeList.holds ?? []).map((h) => h.account_id)),
    [freezeList.holds]
  );

  const pendingAckCount = useMemo(
    () =>
      freezeList.approved_accounts.filter((aid) => !confirmedHoldSet.has(aid))
        .length,
    [freezeList.approved_accounts, confirmedHoldSet]
  );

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
    freezeList.holds?.length ?? 0,
    outboxRefreshTick,
  ]);

  const comparison = whatIf
    ? normalizeWhatIfPoint(whatIf, freezeList.total_recoverable)
    : null;

  const bankGroups = useMemo<BankGroup[]>(() => {
    const map = new Map<string, BankGroup>();
    for (const item of freezeList.freeze_list) {
      const info = getEntityDisplay(item.account_id, role);
      const bank = info.bankName ?? "Unmapped Institution";
      const existing = map.get(bank);
      const isApp = freezeList.approved_accounts.includes(item.account_id);
      const isConf = confirmedHoldSet.has(item.account_id);
      if (existing) {
        existing.items.push(item);
        existing.totalHeld += item.balance;
        if (isApp) existing.approvedCount += 1;
        if (isConf) existing.confirmedCount += 1;
      } else {
        map.set(bank, {
          bankName: bank,
          items: [item],
          totalHeld: item.balance,
          approvedCount: isApp ? 1 : 0,
          confirmedCount: isConf ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalHeld - a.totalHeld);
  }, [
    freezeList.freeze_list,
    freezeList.approved_accounts,
    confirmedHoldSet,
    role,
  ]);

  return (
    <section
      aria-label="Golden hour freeze list and what-if"
      className="space-y-4 tabular-nums"
    >
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--violet)]" />
            <span>Stage 03 · Asset Recovery &amp; Dual Control</span>
          </div>
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Freeze accounts
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            {isSupervisor
              ? "Review sealed investigator warrants, sign PKCS#7 bank letters, and record bank-confirmed holds."
              : "Select target intermediary accounts and submit a sealed request for independent Supervisor sign-off."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isSupervisor && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] px-3 text-[12px] font-medium k-chip-warning">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Supervisor role required to sign</span>
            </span>
          )}

          {/* Modern Segmented View Tabs */}
          <div
            role="tablist"
            aria-label="Freeze views"
            className="inline-flex flex-wrap max-w-full min-h-9 items-center rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5"
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              const step = e.key === "ArrowRight" ? 1 : TABS.length - 1;
              const next =
                TABS[
                (TABS.findIndex((t) => t.key === tab) + step) % TABS.length
                ];
              setTab(next.key);
              document.getElementById(`freeze-tab-${next.key}`)?.focus();
            }}
          >
            {TABS.map((t) => {
              const TabIcon = t.icon;
              const isActive = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`freeze-tab-${t.key}`}
                  aria-controls={`freeze-panel-${t.key}`}
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[4px] px-3 text-[12px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${isActive
                    ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                >
                  <TabIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.label}</span>
                  {t.key === "holds" && (freezeList.holds?.length ?? 0) > 0 && (
                    <span className="rounded-full bg-[var(--verified-tint)] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[var(--verified-text)]">
                      {freezeList.holds?.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* 4-Metric Recovery Status Ribbon */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--hairline)] rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]">
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Traced freezable pool
          </div>
          <div className="mt-0.5 font-mono text-[18px] font-semibold text-[var(--violet)]">
            <Money amount={freezeList.total_recoverable} />
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <CheckCircle2
              className="w-3.5 h-3.5 text-[var(--verified-text)] shrink-0"
              aria-hidden="true"
            />
            <span>Bank-confirmed holds</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="font-mono text-[18px] font-semibold text-[var(--verified-text)]">
              {confirmedHoldSet.size}
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              of {freezeList.freeze_list.length} bank hold
              {confirmedHoldSet.size === 1 ? "" : "s"} confirmed
            </span>
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <Clock
              className="w-3.5 h-3.5 text-[var(--high-text)] shrink-0"
              aria-hidden="true"
            />
            <span>Awaiting bank ack</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="font-mono text-[18px] font-semibold text-[var(--ink)]">
              {pendingAckCount}
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              dispatched locally
            </span>
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <Building2
              className="w-3.5 h-3.5 text-[var(--info-text)] shrink-0"
              aria-hidden="true"
            />
            <span>Nodal banks targeted</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="font-mono text-[18px] font-semibold text-[var(--ink)]">
              {bankGroups.length}
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              {outboxData?.dispatches.length ?? 0} packets sent
            </span>
          </div>
        </div>
      </div>

      {/* TAB 1: REQUESTS (Maker-Checker Command Center + Supporting Account Priority & Outbox) */}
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
          approvedAccounts={freezeList.approved_accounts}
          role={role}
          actorName={actorName}
          currentUsername={currentUsername}
          onSwitchToCase={onSwitchToCase}
          onWorkflowUpdated={async (updatedCaseId) => {
            const targetCaseId =
              updatedCaseId && updatedCaseId !== freezeList.case_id && onSwitchToCase
                ? updatedCaseId
                : freezeList.case_id;
            if (targetCaseId !== freezeList.case_id && onSwitchToCase) {
              await onSwitchToCase(targetCaseId);
            } else {
              await onAuditUpdated?.();
            }
            setOutboxRefreshTick((t) => t + 1);
            try {
              const latestOutbox = await fetchDispatchOutbox(targetCaseId);
              setOutboxData(latestOutbox);
            } catch {
              // Ignore in isolated component tests
            }
          }}
        />

        {/* Supporting Section Header */}
        <div className="flex items-center gap-3 pt-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Candidate Ledger &amp; Nodal Dispatch Outbox
          </span>
          <div className="h-px flex-1 bg-[var(--hairline)]" />
        </div>

        {/* Priority-Ranked Accounts OR Grouped By Bank */}
        <div className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--ink)]">
                {groupByBank
                  ? `Grouped by bank (${bankGroups.length} institutions)`
                  : `Priority-ranked accounts (${freezeList.freeze_list.length})`}
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)]">
                {groupByBank
                  ? "Consolidated balances by bank for single-letter Nodal Officer dispatch."
                  : "Suggested review order by attributed balance × risk / 100. Requires approval."}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={groupByBank}
              onClick={() => setGroupByBank((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-3 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${groupByBank
                ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)]"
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
                  <tr className="bg-[var(--surface-subtle)]/70 border-b border-[var(--hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Bank / institution</th>
                    <th className="py-2.5 px-3">Accounts</th>
                    <th className="py-2.5 px-3 text-right">
                      This bank&apos;s letter
                    </th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {bankGroups.map((grp) => {
                    const allConfirmed =
                      grp.items.length > 0 &&
                      grp.confirmedCount === grp.items.length;
                    const anyDispatched = grp.approvedCount > 0;
                    return (
                      <tr
                        key={grp.bankName}
                        data-testid={`bank-row-${grp.bankName}`}
                        className="hover:bg-[var(--surface-subtle)]/50 transition-colors"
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
                                  className="rounded-[4px] bg-[var(--paper)] border border-[var(--hairline)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]"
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
                          {allConfirmed ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-success">
                              Hold active
                            </span>
                          ) : anyDispatched ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-accent">
                              Confirmation pending
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-warning">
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
                  <tr className="bg-[var(--surface-subtle)]/70 border-b border-[var(--hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Rank</th>
                    <th className="py-2.5 px-3">Account</th>
                    <th className="py-2.5 px-3 text-right">Attributed balance</th>
                    <th className="py-2.5 px-3">Risk</th>
                    <th className="py-2.5 px-3 text-right">
                      <Tooltip text="Priority = Attributed balance × Risk / 100">
                        <span>Priority</span>
                      </Tooltip>
                    </th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {freezeList.freeze_list.map((item, idx) => {
                    const isConfirmedHold = confirmedHoldSet.has(
                      item.account_id
                    );
                    const isDispatchedPending =
                      !isConfirmedHold &&
                      freezeList.approved_accounts.includes(item.account_id);
                    const isNextToFreeze =
                      idx === 0 && !isConfirmedHold && !isDispatchedPending;

                    return (
                      <tr
                        key={item.account_id}
                        data-testid={`freeze-row-${item.account_id}`}
                        className={`transition-colors ${isNextToFreeze
                          ? "bg-[var(--violet-tint)]/30"
                          : "hover:bg-[var(--surface-subtle)]/50"
                          }`}
                      >
                        <td className="py-2.5 px-4 text-[var(--ink-muted)] whitespace-nowrap font-mono text-[12px]">
                          <div className="flex items-center gap-2">
                            <span>#{idx + 1}</span>
                            {isNextToFreeze && (
                              <span className="rounded-[4px] px-2 py-0.5 font-sans text-[10px] font-semibold k-chip-accent">
                                Next to freeze
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <EntityLabel accountId={item.account_id} role={role} />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Money
                            amount={item.balance}
                            className="font-semibold text-[var(--ink)]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <RiskPill score={item.risk} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-[var(--ink-muted)]">
                          {Math.round(item.priority).toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4">
                          {isConfirmedHold ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-success">
                              Hold active
                            </span>
                          ) : isDispatchedPending ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-accent">
                              Confirmation pending
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium k-chip-warning">
                              Pending
                            </span>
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
            className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--ink)] flex items-center gap-2">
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
              <span className="rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--violet)]">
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
                    className="border-b border-[var(--hairline)] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)]/35 transition-colors"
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
                            grp.confirmedCount > 0
                              ? "k-chip-success px-2 py-0.5 rounded-[4px]"
                              : grp.approvedCount > 0
                                ? "k-chip-accent px-2 py-0.5 rounded-[4px]"
                                : "k-chip-warning px-2 py-0.5 rounded-[4px]"
                          }
                        >
                          {grp.confirmedCount > 0
                            ? `${grp.confirmedCount}/${grp.items.length} hold active`
                            : grp.approvedCount > 0
                              ? `${grp.approvedCount}/${grp.items.length} confirmation pending`
                              : `0/${grp.items.length} pending`}
                        </span>
                        <span className="text-[var(--ink)]">
                          <Money amount={grp.totalHeld} className="font-medium" />{" "}
                          in this bank&apos;s letter
                        </span>
                        {sentCount > 0 && (
                          <span className="k-chip-accent px-2 py-0.5 rounded-[4px]">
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
                <div className="bg-[var(--surface-subtle)]/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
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
                          <span className="k-chip-success px-2 py-0.5 rounded-[4px] text-[11px]">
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
        className="space-y-4"
      >
        {comparison && (
          <div
            data-testid="manual-vs-kautilya-card"
            className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-4 py-2.5 bg-[var(--surface-subtle)]/60">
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
                <div className="text-[24px] font-semibold font-mono text-[var(--ink)]">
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

              <div className="p-4 space-y-1 bg-[var(--violet-tint)]/20">
                <div className="text-[12px] font-semibold text-[var(--violet)]">
                  Kautilya (0h immediate freeze)
                </div>
                <div className="text-[24px] font-semibold font-mono text-[var(--ink)]">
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

        <div className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] p-4">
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
          className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3.5">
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
            <div className="p-8 text-center text-[13px] text-[var(--ink-muted)]">
              No bank-confirmed holds active yet. Recording a bank confirmation
              starts the 90-day hold clock with a 15-day prior SHO notice
              trigger.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="hold-deadlines-table"
                className="w-full text-[13px] text-left border-collapse"
              >
                <thead>
                  <tr className="bg-[var(--surface-subtle)]/70 border-b border-[var(--hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Account</th>
                    <th className="py-2.5 px-3">Start</th>
                    <th className="py-2.5 px-3">SHO notice due (15d prior)</th>
                    <th className="py-2.5 px-3">Expiry</th>
                    <th className="py-2.5 px-3">Remaining</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">
                      Supervisor actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {(freezeList.holds ?? []).map((h, idx) => (
                    <tr
                      key={`${h.account_id}-${idx}`}
                      data-testid={`hold-row-${h.account_id}`}
                      className="hover:bg-[var(--surface-subtle)]/50"
                    >
                      <td className="py-2.5 px-4 font-medium text-[var(--ink)]">
                        {formatCanonicalAccountLabel(h.account_id, role).fullLabel}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12px] text-[var(--ink)]">
                        {h.start_date}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12px] font-medium text-[var(--high-text)]">
                        {h.sho_notice_due_date}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12px] text-[var(--ink)]">
                        {h.expiry_date}
                        {h.extension_days > 0 && (
                          <span className="ml-1.5 text-[11px] text-[var(--violet)]">
                            (+{h.extension_days}d)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12px] text-[var(--ink)]">
                        {h.covered_by_legal_direction
                          ? h.legal_direction_ref || "Legal direction active"
                          : `${h.days_remaining}d`}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          data-testid={`hold-status-${h.account_id}`}
                          className={`inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium ${getHoldBadgeStyle(
                            h.status
                          )}`}
                        >
                          {h.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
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
                                  actorName?.trim() || "Supervisor"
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
                                  actorName?.trim() || "Supervisor"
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
      {letterTarget && (() => {
        const liveTarget =
          bankGroups.find((g) => g.bankName === letterTarget.bankName) ??
          letterTarget;
        return (
          <FreezeLetterModal
            bankName={liveTarget.bankName}
            caseId={freezeList.case_id}
            items={liveTarget.items}
            totalHeld={liveTarget.totalHeld}
            approvedCount={liveTarget.approvedCount}
            role={role}
            actorName={actorName}
            onAuditUpdated={onAuditUpdated}
            onDispatched={() => setOutboxRefreshTick((t) => t + 1)}
            onClose={() => setLetterTarget(null)}
          />
        );
      })()}
    </section>
  );
};