import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  FileText,
  Lock,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import type { AgentsTraceResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";

interface AgentPipelinePanelProps {
  agentsTrace: AgentsTraceResponse;
  role: Role;
  onGoToFreezeGate: () => void;
}

type AgentItem = AgentsTraceResponse["agents"][number];

const PANEL =
  "rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]";

function humanize(status: string): string {
  const s = status.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function agentLabel(name: string): string {
  return name.replace(/Agent$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
}

const StatusMark: React.FC<{ status: string }> = ({ status }) => {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--verified-text)]">
        <Check className="w-3 h-3" aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === "AWAITING_APPROVAL") {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--gate-rule)] bg-[var(--gate-tint)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--gate-text)]">
        <Lock className="w-3 h-3" aria-hidden="true" />
        Awaiting approval
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
      <Circle className="w-3 h-3" aria-hidden="true" />
      {humanize(status)}
    </span>
  );
};

export const AgentPipelinePanel: React.FC<AgentPipelinePanelProps> = ({
  agentsTrace,
  role,
  onGoToFreezeGate,
}) => {
  const [detail, setDetail] = useState<AgentItem | null>(null);
  const [openLogs, setOpenLogs] = useState<Set<number>>(new Set());
  const isSupervisor = canApproveFreezes(role);

  const toggleLog = (idx: number) =>
    setOpenLogs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });

  const ordered = agentsTrace.agents;
  const gateAt = ordered.findIndex((a) => /legal/i.test(a.name));
  const gateIndex = gateAt === -1 ? ordered.length : gateAt;

  const approved = agentsTrace.approval_granted;
  const completedCount = ordered.filter((a) => a.status === "COMPLETED").length;
  const progressPct =
    ordered.length > 0 ? Math.round((completedCount / ordered.length) * 100) : 0;

  const gateNode = (
    <li key="gate" className="flex min-w-0 items-stretch">
      <div
        data-testid="human-approval-gate-card"
        className={`relative w-full overflow-hidden rounded-[var(--r-panel)] border-2 p-3.5 space-y-2 transition-colors ${approved
          ? "border-[var(--verified-text)] bg-[var(--verified-tint)]/35"
          : "border-[var(--violet)] bg-[var(--gate-tint)]/45 shadow-[var(--violet-glow)]"
          }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${approved
              ? "border-[var(--verified-rule)] bg-[var(--surface)] text-[var(--verified-text)]"
              : "border-[var(--gate-rule)] bg-[var(--surface)] text-[var(--gate-text)]"
              }`}
          >
            {approved ? (
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Lock className="w-3 h-3" aria-hidden="true" />
            )}
            <span>Required sign-off</span>
          </span>
        </div>
        <div className="text-[14px] font-semibold text-[var(--ink)]">
          Human Approval Gate
        </div>
        <p className="text-[12px] text-[var(--ink-muted)] leading-snug">
          {approved
            ? agentsTrace.case_status === "CLOSED"
              ? `Bank holds confirmed for ${agentsTrace.approved_accounts
                .map((a) => maskAccountId(a, role))
                .join(", ")}.`
              : `Signed & dispatched for ${agentsTrace.approved_accounts
                .map((a) => maskAccountId(a, role))
                .join(", ")}; awaiting bank confirmation.`
            : "Execution halted before LegalAgent & ReportAgent until a supervisor signs off."}
        </p>
      </div>
    </li>
  );

  const agentNode = (ag: AgentItem) => {
    const isCompleted = ag.status === "COMPLETED";
    const isAwaiting = ag.status === "AWAITING_APPROVAL";
    return (
      <li key={ag.name} className="flex min-w-0 items-stretch">
        <button
          type="button"
          data-testid={`agent-card-${ag.name}`}
          onClick={() => setDetail(ag)}
          className={`group relative w-full min-h-[118px] text-left rounded-[var(--r-panel)] border bg-[var(--surface)] p-3.5 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${isCompleted
            ? "border-[var(--hairline)] border-t-2 border-t-[var(--verified-text)] hover:border-x-[var(--violet-border-30)] hover:border-b-[var(--violet-border-30)]"
            : isAwaiting
              ? "border-[var(--gate-rule)] border-t-2 border-t-[var(--gate-text)] hover:border-x-[var(--violet-border-30)] hover:border-b-[var(--violet-border-30)]"
              : "border-[var(--hairline)] hover:border-[var(--violet-border-30)]"
            }`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--ink-muted)]">
                Step {ag.order}
              </span>
              <Bot
                className="w-3.5 h-3.5 text-[var(--ink-muted)] group-hover:text-[var(--violet)] transition-colors"
                aria-hidden="true"
              />
            </div>
            <span className="block text-[14px] font-semibold text-[var(--ink)] group-hover:text-[var(--violet)] transition-colors break-words">
              {agentLabel(ag.name)}
            </span>
            <span className="block text-[11px] text-[var(--ink-muted)] line-clamp-1">
              {ag.role}
            </span>
          </div>
          <div className="pt-1">
            <StatusMark status={ag.status} />
          </div>
        </button>
      </li>
    );
  };

  const items: React.ReactNode[] = [];
  ordered.forEach((ag, i) => {
    if (i === gateIndex) items.push(gateNode);
    items.push(agentNode(ag));
  });
  if (gateIndex >= ordered.length) items.push(gateNode);

  return (
    <section aria-label="Multi-agent pipeline trace" className="space-y-4">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--violet)]" />
            <span>Stage 03 · Deterministic Orchestration</span>
          </div>
          <h2 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Checks and approvals
          </h2>
          <p className="text-[13px] text-[var(--ink-muted)]">
            Rule-based checks run in a fixed order and stop at the supervisor
            approval gate. Nothing is released until a named supervisor signs
            off.
          </p>
        </div>

        {!approved ? (
          <button
            type="button"
            onClick={onGoToFreezeGate}
            className="btn-glass-primary inline-flex h-9 items-center gap-2 px-4 text-[13px] font-semibold shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {isSupervisor
                ? "Review & Approve at Freeze Gate"
                : role === "investigator"
                  ? "Submit Freeze Request at Gate"
                  : "View Freeze Gate (Read-Only)"}
            </span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-3 py-1.5 text-[12px] font-medium text-[var(--verified-text)]">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>
              Approved by <strong>{agentsTrace.approved_by}</strong>
            </span>
          </div>
        )}
      </header>

      {/* Pipeline Orchestration Board */}
      <div className={`${PANEL} p-4 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
            <span className="text-[var(--ink-muted)]">Case state</span>
            <span
              className={`rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold ${approved
                ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
                : "border-[var(--gate-rule)] bg-[var(--gate-tint)] text-[var(--gate-text)]"
                }`}
            >
              {humanize(agentsTrace.case_status)}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-[12px] tabular-nums">
            <span className="font-mono text-[var(--ink-muted)]">
              {completedCount}/{ordered.length} checks complete
            </span>
            <div
              aria-hidden="true"
              className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-subtle)]"
            >
              <div
                style={{ width: `${progressPct}%` }}
                className={`h-full rounded-full transition-all duration-300 ${approved ? "bg-[var(--verified-text)]" : "bg-[var(--violet)]"
                  }`}
              />
            </div>
          </div>
        </div>

        <ol
          data-testid="agent-pipeline-grid"
          aria-label="Checks in execution order"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          {items}
        </ol>

        <p className="text-[12px] text-[var(--ink-muted)]">
          Select a step card to inspect what that agent checked and its output
          summary.
        </p>
      </div>

      {/* Post-Approval Artifacts */}
      {approved && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className={`${PANEL} p-4 space-y-2.5`}>
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
              <FileText
                className="w-4 h-4 text-[var(--violet)]"
                aria-hidden="true"
              />
              Drafted legal notices ({agentsTrace.legal_notices.length})
            </h3>
            <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3">
              {agentsTrace.legal_notices.map((notice, i) => (
                <li
                  key={i}
                  className="py-2.5 text-[12px] text-[var(--ink)] leading-relaxed"
                >
                  {notice}
                </li>
              ))}
            </ul>
          </section>

          {agentsTrace.final_report && (
            <section className={`${PANEL} p-4 space-y-3 tabular-nums`}>
              <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                <CheckCircle2
                  className="w-4 h-4 text-[var(--verified-text)]"
                  aria-hidden="true"
                />
                Report summary
              </h3>
              <dl className="grid grid-cols-2 gap-3 text-[12px]">
                <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3">
                  <dt className="text-[11px] text-[var(--ink-muted)]">
                    Total victim loss
                  </dt>
                  <dd className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--ink)]">
                    {formatINR(
                      Number(agentsTrace.final_report.total_victim_loss ?? 0)
                    )}
                  </dd>
                </div>
                <div className="rounded-[var(--r-input)] border border-[var(--verified-rule)] bg-[var(--verified-tint)]/35 p-3">
                  <dt className="text-[11px] text-[var(--verified-text)]">
                    Confirmed recovered holds
                  </dt>
                  <dd className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--verified-text)]">
                    {formatINR(
                      Number(agentsTrace.final_report.total_recovered ?? 0)
                    )}
                  </dd>
                </div>
                <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3">
                  <dt className="text-[11px] text-[var(--ink-muted)]">
                    Suspected collector
                  </dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-semibold text-[var(--ink)] truncate">
                    {maskAccountId(
                      String(agentsTrace.final_report.top_collector ?? "—"),
                      role
                    )}
                  </dd>
                </div>
                <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3">
                  <dt className="text-[11px] text-[var(--ink-muted)]">
                    Logged trace events
                  </dt>
                  <dd className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--ink)]">
                    {String(agentsTrace.final_report.audit_trail_events ?? 0)}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      )}

      {/* Execution Log */}
      <section className={`${PANEL} overflow-hidden`}>
        <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/45 px-4 py-3">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
            <Terminal
              className="w-4 h-4 text-[var(--violet)]"
              aria-hidden="true"
            />
            <span>Execution log ({agentsTrace.step_logs.length})</span>
          </h3>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            Deterministic trace
          </span>
        </div>

        <div className="overflow-auto max-h-80 glass-sidebar-scroll">
          <table className="w-full text-[13px] text-left tabular-nums border-collapse">
            <thead className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)] sticky top-0 bg-[var(--surface-subtle)]/90 backdrop-blur-sm">
              <tr className="border-b border-[var(--hairline)]">
                <th scope="col" className="h-9 px-4">
                  Logged at
                </th>
                <th scope="col" className="h-9 px-3">
                  Agent
                </th>
                <th scope="col" className="h-9 px-3">
                  Action
                </th>
                <th scope="col" className="h-9 px-3">
                  Status
                </th>
                <th scope="col" className="h-9 px-4 text-right">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hairline)]">
              {agentsTrace.step_logs.map((log, idx) => {
                const open = openLogs.has(idx);
                return (
                  <React.Fragment key={idx}>
                    <tr className="text-[var(--ink)] hover:bg-[var(--surface-subtle)]/50 transition-colors">
                      <td className="py-2 px-4 whitespace-nowrap font-mono text-[12px] text-[var(--ink-muted)]">
                        {log.timestamp.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2 px-3 font-medium">{log.agent}</td>
                      <td className="py-2 px-3 font-mono text-[12px] text-[var(--info-text)]">
                        {log.action}
                      </td>
                      <td className="py-2 px-3 text-[12px]">
                        {humanize(String(log.status))}
                      </td>
                      <td className="py-2 px-4 text-right">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => toggleLog(idx)}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--violet)] hover:border-[var(--violet)]"
                        >
                          {open ? (
                            <ChevronDown
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronRight
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          )}
                          {open ? "Hide JSON" : "Show JSON"}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="bg-[var(--paper)]">
                        <td colSpan={5} className="px-4 py-3">
                          <pre className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-all">
                            {JSON.stringify(log.details, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Slide-Over Step Detail Drawer */}
      <Dialog.Root
        open={detail !== null}
        onOpenChange={(o) => !o && setDetail(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)] backdrop-blur-[3px]" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed z-50 right-0 top-0 h-full w-full max-w-sm bg-[var(--surface)] border-l border-[var(--hairline)] shadow-[var(--shadow-float)] flex flex-col overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="h-[3px] w-full bg-gradient-to-r from-[var(--violet)] via-[var(--info-text)] to-[var(--verified-text)]"
            />
            {detail && (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-4">
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Step {detail.order}
                    </span>
                    <Dialog.Title className="text-[17px] font-semibold text-[var(--ink)]">
                      {detail.name}
                    </Dialog.Title>
                    <div>
                      <StatusMark status={detail.status} />
                    </div>
                  </div>
                  <Dialog.Close
                    aria-label="Close step details"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                  >
                    <X className="w-4 h-4" />
                  </Dialog.Close>
                </div>

                <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3.5 space-y-1">
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                    Role
                  </h4>
                  <p className="text-[13px] font-medium text-[var(--ink)]">
                    {detail.role}
                  </p>
                </div>

                <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3.5 space-y-1.5">
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                    What it checked
                  </h4>
                  <p className="text-[13px] text-[var(--ink)] leading-relaxed">
                    {detail.summary}
                  </p>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
};
