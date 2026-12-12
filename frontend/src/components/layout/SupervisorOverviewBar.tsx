import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { SupervisorStatsResponse } from "../../api/types";
import { formatINR } from "../../utils/format";
import { Money } from "../forensic/primitives";

interface SupervisorOverviewBarProps {
  stats: SupervisorStatsResponse | null;
  loading?: boolean;
  onRefresh: () => void;
  onOpenPendingQueue: (caseId?: string) => void;
}

function roleLabel(role: string): string {
  switch (role) {
    case "supervisor":
      return "Supervisor";
    case "investigator":
      return "Investigator";
    default:
      return "Viewer";
  }
}

export const SupervisorOverviewBar: React.FC<SupervisorOverviewBarProps> = ({
  stats,
  loading = false,
  onRefresh,
  onOpenPendingQueue,
}) => {
  const casesSolved = stats?.cases_solved ?? 0;
  const casesTotal = stats?.cases_total ?? 0;
  const activeHolds = stats?.active_holds_count ?? 0;
  const frozenInr = stats?.total_frozen_inr ?? 0;
  const recoverableInr = stats?.total_recoverable_inr ?? 0;
  const pendingCount = stats?.pending_approvals_count ?? 0;
  const staffCounts = stats?.staff_counts ?? {
    total: 0,
    supervisors: 0,
    investigators: 0,
    viewers: 0,
  };
  const signedCount = stats?.signed_letters_count ?? 0;
  const dispatchedCount = stats?.dispatched_packets_count ?? 0;
  const auditCount = stats?.audit_records_count ?? 0;
  const auditValid = stats?.audit_chain_valid ?? true;

  return (
    <section
      aria-label="Supervisor command dashboard"
      data-testid="supervisor-dashboard"
      className="w-full space-y-4 border-b border-[var(--hairline)] pb-6 tabular-nums"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-sans text-[20px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
              Supervisor command dashboard
            </h1>
            <span className="inline-flex items-center gap-1 rounded-[var(--r-input)] bg-[var(--verified-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--verified-text)]">
              <Database className="h-3 w-3" aria-hidden="true" />
              <span>SQLite live sync</span>
            </span>
          </div>
          <p className="font-sans text-[13px] text-[var(--ink-muted)]">
            Cyber-cell resolution metrics, frozen funds, pending Maker-Checker approvals, and active personnel.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <button
              type="button"
              data-testid="supervisor-open-queue-btn"
              onClick={() =>
                onOpenPendingQueue(stats?.pending_requests[0]?.case_id)
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-3 font-sans text-[12px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)]"
            >
              <span>Review {pendingCount} pending</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh supervisor telemetry"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 font-sans text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--ink-muted)] ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 5-Cell Telemetry Strip (Single hairline container, no nested cards) */}
      <div className="grid grid-cols-2 md:grid-cols-5 overflow-hidden rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] divide-y md:divide-y-0 md:divide-x divide-[var(--hairline)]">
        <div className="px-4 py-3 space-y-1">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Refunds completed
          </div>
          <div className="text-[22px] font-semibold leading-7 text-[var(--ink)]">
            {casesSolved}{" "}
            <span className="text-[13px] font-normal text-[var(--ink-muted)]">
              / {casesTotal} active
            </span>
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {activeHolds} account {activeHolds === 1 ? "hold" : "holds"} active
          </div>
        </div>

        <div className="px-4 py-3 space-y-1">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Bank-confirmed holds
          </div>
          <div className="text-[22px] font-semibold leading-7 text-[var(--verified-text)]">
            <Money amount={frozenInr} />
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {formatINR(recoverableInr)} in active pool
          </div>
        </div>

        <div className="px-4 py-3 space-y-1">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Pending approvals
          </div>
          <div
            className={`text-[22px] font-semibold leading-7 ${
              pendingCount > 0 ? "text-[var(--gate-text)]" : "text-[var(--ink)]"
            }`}
          >
            {pendingCount}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {pendingCount > 0 ? "Awaiting Supervisor gate" : "Approval queue clear"}
          </div>
        </div>

        <div className="px-4 py-3 space-y-1">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Cyber-cell staff
          </div>
          <div className="text-[22px] font-semibold leading-7 text-[var(--ink)]">
            {staffCounts.total}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {staffCounts.supervisors} Sup · {staffCounts.investigators} Inv ·{" "}
            {staffCounts.viewers} View
          </div>
        </div>

        <div className="px-4 py-3 space-y-1 col-span-2 md:col-span-1">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Orders &amp; audit chain
          </div>
          <div className="text-[22px] font-semibold leading-7 text-[var(--ink)]">
            {signedCount}{" "}
            <span className="text-[13px] font-normal text-[var(--ink-muted)]">
              signed · {dispatchedCount} sent
            </span>
          </div>
          <div
            className={`inline-flex items-center gap-1 text-[11px] ${
              auditValid ? "text-[var(--verified-text)]" : "text-[var(--critical-text)]"
            }`}
          >
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {auditCount} blocks · {auditValid ? "Verified" : "Tamper alert"}
            </span>
          </div>
        </div>
      </div>

      {/* Operational Split: Pending Queue (Left 7 cols) + Staff Roster (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          data-testid="supervisor-pending-queue"
          className="lg:col-span-7 overflow-hidden rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--paper)] px-3.5 py-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink)]">
              <Clock className="h-3.5 w-3.5 text-[var(--violet)]" aria-hidden="true" />
              <span>Pending Maker-Checker freeze warrants</span>
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              {pendingCount} waiting
            </span>
          </div>

          {!stats || stats.pending_requests.length === 0 ? (
            <div className="flex items-center gap-2 px-3.5 py-4 text-[12px] text-[var(--ink-muted)]">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--verified-text)]"
                aria-hidden="true"
              />
              <span>
                No pending freeze warrants in queue. Open any investigation file below to inspect or execute holds.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--hairline)]">
              {stats.pending_requests.map((req) => (
                <div
                  key={req.id}
                  className="flex h-10 items-center justify-between gap-3 px-3.5 text-[12px] hover:bg-[var(--violet-hover-4)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <code className="font-mono font-medium text-[var(--violet)]">
                      {req.id}
                    </code>
                    <span className="truncate text-[var(--ink)]">
                      {req.created_by_name}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {req.account_count} accts
                    </span>
                    {req.review_alert_exceeded && (
                      <span className="rounded-[var(--r-input)] bg-[var(--critical-tint)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--critical-text)]">
                        SLA
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Money
                      amount={req.total_held_amount}
                      className="font-medium text-[var(--ink)]"
                    />
                    <button
                      type="button"
                      onClick={() => onOpenPendingQueue(req.case_id)}
                      className="inline-flex h-7 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                    >
                      <span>Review</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          data-testid="supervisor-staff-roster"
          className="lg:col-span-5 overflow-hidden rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--paper)] px-3.5 py-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink)]">
              <Users className="h-3.5 w-3.5 text-[var(--violet)]" aria-hidden="true" />
              <span>Cyber-cell personnel roster</span>
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              {staffCounts.total} registered
            </span>
          </div>

          {!stats || stats.staff_roster.length === 0 ? (
            <div className="px-3.5 py-4 text-[12px] text-[var(--ink-muted)]">
              Loading staff directory...
            </div>
          ) : (
            <div className="max-h-40 overflow-y-auto divide-y divide-[var(--hairline)]">
              {stats.staff_roster.map((st) => (
                <div
                  key={st.username}
                  className="flex h-8 items-center justify-between gap-2 px-3.5 text-[12px]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-[var(--ink)]">
                      {st.display_name}
                    </span>
                    <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {st.badge_id}
                    </code>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-[var(--r-input)] bg-[var(--paper)] border border-[var(--hairline)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                      {roleLabel(st.role)}
                    </span>
                    {st.totp_enabled && (
                      <CheckCircle2
                        className="h-3 w-3 text-[var(--verified-text)]"
                        aria-label="2FA verified"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
