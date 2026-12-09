import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  FileText,
  Lock,
  ShieldCheck,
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

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)] p-4";

function humanize(status: string): string {
  const s = status.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const StatusMark: React.FC<{ status: string }> = ({ status }) => {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1 text-meta text-[var(--safe)]">
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === "AWAITING_APPROVAL") {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-medium text-[var(--gate-text)]">
        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
        Awaiting approval
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-meta text-[var(--text-secondary)]">
      <Circle className="w-3.5 h-3.5" aria-hidden="true" />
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

  // The copy says execution halts before LegalAgent, so the gate sits there.
  // If no such agent exists the gate goes last, as before.
  const ordered = agentsTrace.agents;
  const gateAt = ordered.findIndex((a) => /legal/i.test(a.name));
  const gateIndex = gateAt === -1 ? ordered.length : gateAt;

  const approved = agentsTrace.approval_granted;

  const gateNode = (
    <li key="gate" className="flex items-stretch">
      <div
        data-testid="human-approval-gate-card"
        className={`min-w-[170px] w-[170px] rounded-md border-2 border-[var(--violet,var(--primary))] p-3 space-y-1.5 ${approved ? "bg-[var(--safe-soft)]" : "bg-[var(--gate-tint,var(--surface-muted))]"
          }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-meta font-medium text-[var(--gate-text)]">
            Required sign-off
          </span>
          {approved ? (
            <CheckCircle2 className="w-4 h-4 text-[var(--safe)]" aria-hidden="true" />
          ) : (
            <Lock className="w-4 h-4 text-[var(--gate-text)]" aria-hidden="true" />
          )}
        </div>
        <div className="text-body font-semibold text-[var(--text)]">
          Human Approval Gate
        </div>
        <p className="text-label text-[var(--text)] leading-snug">
          {approved
            ? `Released by ${agentsTrace.approved_by} for ${agentsTrace.approved_accounts
              .map((a) => maskAccountId(a, role))
              .join(", ")}.`
            : "Execution halted before LegalAgent & ReportAgent until a supervisor signs off."}
        </p>
      </div>
    </li>
  );

  const agentNode = (ag: AgentItem) => (
    <li key={ag.name} className="flex items-stretch">
      <button
        type="button"
        data-testid={`agent-card-${ag.name}`}
        onClick={() => setDetail(ag)}
        className="min-w-[132px] w-[132px] text-left rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] p-3 space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        <span className="block text-meta text-[var(--text-secondary)]">
          Step {ag.order}
        </span>
        <span className="block text-body font-semibold text-[var(--text)] break-words">
          {ag.name}
        </span>
        <StatusMark status={ag.status} />
      </button>
    </li>
  );

  const items: React.ReactNode[] = [];
  ordered.forEach((ag, i) => {
    if (i === gateIndex) items.push(gateNode);
    items.push(agentNode(ag));
  });
  if (gateIndex >= ordered.length) items.push(gateNode);

  const withArrows = items.flatMap((node, i) =>
    i === 0
      ? [node]
      : [
        <li
          key={`arrow-${i}`}
          aria-hidden="true"
          className="flex items-center text-[var(--text-secondary)]"
        >
          <ChevronRight className="w-4 h-4" />
        </li>,
        node,
      ]
  );

  return (
    <section aria-label="Multi-agent pipeline trace" className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <h2 className="text-title font-semibold text-[var(--text)]">
            Checks and approvals
          </h2>
          <p className="text-body text-[var(--text-secondary)]">
            Rule-based checks run in a fixed order and stop at the supervisor
            approval gate. Nothing is released until a named supervisor signs
            off.
          </p>
        </div>

        {!approved ? (
          <button
            type="button"
            onClick={onGoToFreezeGate}
            className="k-btn-primary px-3"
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
          <div className="inline-flex items-center gap-2 text-body text-[var(--safe)]">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>
              Approved by <strong>{agentsTrace.approved_by}</strong>
            </span>
          </div>
        )}
      </header>

      <div className={`${PANEL} space-y-3`}>
        <div className="flex items-baseline gap-2 text-body">
          <span className="text-[var(--text-secondary)]">Case state</span>
          <span className="font-semibold text-[var(--text)]">
            {humanize(agentsTrace.case_status)}
          </span>
        </div>
        <ol
          data-testid="agent-pipeline-grid"
          aria-label="Checks in execution order"
          className="flex items-stretch gap-1 overflow-x-auto pb-1"
        >
          {withArrows}
        </ol>
        <p className="text-label text-[var(--text-secondary)]">
          Select a step to see what it checked.
        </p>
      </div>

      {approved && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className={`${PANEL} space-y-2`}>
            <h3 className="flex items-center gap-2 text-section font-semibold text-[var(--text)]">
              <FileText className="w-4 h-4 text-[var(--link)]" aria-hidden="true" />
              Drafted legal notices ({agentsTrace.legal_notices.length})
            </h3>
            <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
              {agentsTrace.legal_notices.map((notice, i) => (
                <li key={i} className="py-2 text-body text-[var(--text)] leading-relaxed">
                  {notice}
                </li>
              ))}
            </ul>
          </section>

          {agentsTrace.final_report && (
            <section className={`${PANEL} space-y-2 tabular-nums`}>
              <h3 className="flex items-center gap-2 text-section font-semibold text-[var(--text)]">
                <CheckCircle2 className="w-4 h-4 text-[var(--safe)]" aria-hidden="true" />
                Report summary
              </h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-label">
                <div>
                  <dt className="text-[var(--text-secondary)]">Total victim loss</dt>
                  <dd className="text-section font-semibold text-[var(--text)]">
                    {formatINR(Number(agentsTrace.final_report.total_victim_loss ?? 0))}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Approved freeze sum</dt>
                  <dd className="text-section font-semibold text-[var(--text)]">
                    {formatINR(Number(agentsTrace.final_report.total_recovered ?? 0))}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Suspected collector</dt>
                  <dd className="font-mono text-body text-[var(--text)]">
                    {maskAccountId(String(agentsTrace.final_report.top_collector ?? "—"), role)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Logged trace events</dt>
                  <dd className="text-section font-semibold text-[var(--text)]">
                    {String(agentsTrace.final_report.audit_trail_events ?? 0)}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      )}

      <section className={`${PANEL} space-y-2`}>
        <h3 className="text-section font-semibold text-[var(--text)]">
          Execution log ({agentsTrace.step_logs.length})
        </h3>
        <div className="overflow-auto max-h-80">
          <table className="w-full text-body text-left tabular-nums">
            <thead className="text-label font-medium text-[var(--text-secondary)] sticky top-0 bg-[var(--surface)]">
              <tr className="border-b border-[var(--border)]">
                <th scope="col" className="h-8 pr-3">Logged at</th>
                <th scope="col" className="h-8 pr-3">Agent</th>
                <th scope="col" className="h-8 pr-3">Action</th>
                <th scope="col" className="h-8 pr-3">Status</th>
                <th scope="col" className="h-8">Details</th>
              </tr>
            </thead>
            <tbody>
              {agentsTrace.step_logs.map((log, idx) => {
                const open = openLogs.has(idx);
                return (
                  <React.Fragment key={idx}>
                    <tr className="border-b border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-muted)]">
                      <td className="min-h-row py-1.5 pr-3 whitespace-nowrap text-[var(--text-secondary)]">
                        {log.timestamp.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-1.5 pr-3 font-medium">{log.agent}</td>
                      <td className="py-1.5 pr-3 font-mono text-label">{log.action}</td>
                      <td className="py-1.5 pr-3">{humanize(String(log.status))}</td>
                      <td className="py-1.5">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => toggleLog(idx)}
                          className="inline-flex items-center gap-1 text-label text-[var(--link)] hover:underline"
                        >
                          {open ? (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {open ? "Hide JSON" : "Show JSON"}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)]">
                        <td colSpan={5} className="px-3 py-2">
                          <pre className="font-mono text-meta text-[var(--text)] whitespace-pre-wrap break-all">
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

      <Dialog.Root open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed z-50 right-0 top-0 h-full w-full max-w-sm bg-[var(--surface)] border-l border-[var(--border)] p-5 space-y-4 overflow-y-auto"
          >
            {detail && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-label text-[var(--text-secondary)]">
                      Step {detail.order}
                    </span>
                    <Dialog.Title className="text-section font-semibold text-[var(--text)]">
                      {detail.name}
                    </Dialog.Title>
                    <StatusMark status={detail.status} />
                  </div>
                  <Dialog.Close
                    aria-label="Close step details"
                    className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text)]"
                  >
                    <X className="w-4 h-4" />
                  </Dialog.Close>
                </div>
                <div className="space-y-1">
                  <h4 className="text-label font-medium text-[var(--text-secondary)]">Role</h4>
                  <p className="text-body text-[var(--text)]">{detail.role}</p>
                </div>
                <div className="space-y-1">
                  <h4 className="text-label font-medium text-[var(--text-secondary)]">
                    What it checked
                  </h4>
                  <p className="text-body text-[var(--text)] leading-relaxed">
                    {detail.summary}
                  </p>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
};