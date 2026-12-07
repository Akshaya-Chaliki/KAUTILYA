import React from "react";
import {
  Bot,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
} from "lucide-react";
import type { AgentsTraceResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { canApproveFreezes, maskAccountId } from "../../utils/rbac";
import { PageHeader } from "../common/SkeletonLoader";

interface AgentPipelinePanelProps {
  agentsTrace: AgentsTraceResponse;
  role: Role;
  onGoToFreezeGate: () => void;
}

function statusStyle(status: string): string {
  if (status === "COMPLETED") {
    return "k-chip-success";
  }
  if (status === "AWAITING_APPROVAL") {
    return "k-chip-danger";
  }
  return "k-chip-neutral";
}

export const AgentPipelinePanel: React.FC<AgentPipelinePanelProps> = ({
  agentsTrace,
  role,
  onGoToFreezeGate,
}) => {
  const isSupervisor = canApproveFreezes(role);

  return (
    <section aria-label="Multi-agent pipeline trace" className="space-y-6">
      <PageHeader
        eyebrow="Step 4 · Deterministic Orchestration"
        title="7-Agent Execution Trace"
        description="Step-by-step autonomous forensic pipeline strictly halted at the mandatory Supervisor Human Approval Gate."
      />

      {/* 7-Agent Sequence Banner */}
      <div className="k-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Bot className="w-5 h-5 text-[var(--link)]" />
            <h2 className="text-base font-bold text-[var(--text)]">
              Case State:{" "}
              <span className="font-mono text-[var(--link)]">
                {agentsTrace.case_status}
              </span>
            </h2>
          </div>

          {!agentsTrace.approval_granted ? (
            <button
              type="button"
              onClick={onGoToFreezeGate}
              className="k-btn-primary px-4"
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
            <div className="inline-flex items-center gap-2 rounded-xl k-chip-success px-3.5 py-2 text-xs">
              <CheckCircle2 className="w-4 h-4 text-[var(--safe)]" />
              <span>
                Approved by <strong>{agentsTrace.approved_by}</strong>
              </span>
            </div>
          )}
        </div>

        {/* 7 Agents Cards in Execution Order */}
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3"
          data-testid="agent-pipeline-grid"
        >
          {agentsTrace.agents.map((ag) => (
            <div
              key={ag.name}
              data-testid={`agent-card-${ag.name}`}
              className={`rounded-xl border p-4 space-y-2 transition-colors ${
                ag.status === "AWAITING_APPROVAL"
                  ? "bg-[var(--critical-soft)] border-[var(--critical-border)] "
                  : ag.status === "COMPLETED"
                    ? "bg-[var(--surface-muted)] border-[var(--border)]"
                    : "bg-[var(--surface-muted)] border-[var(--border)] opacity-85"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                  AGENT 0{ag.order}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${statusStyle(
                    ag.status
                  )}`}
                >
                  {ag.status}
                </span>
              </div>
              <div className="font-mono font-bold text-sm text-[var(--text)]">
                {ag.name}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">{ag.role}</div>
              <p className="text-xs text-[var(--text)] pt-1.5 border-t border-[var(--border)] leading-relaxed">
                {ag.summary}
              </p>
            </div>
          ))}

          {/* Human Gate Card */}
          <div
            data-testid="human-approval-gate-card"
            className={`rounded-xl border p-4 space-y-2 ${
              agentsTrace.approval_granted
                ? "bg-[var(--safe-soft)] border-[var(--success-border)]"
                : "bg-[var(--critical-soft)] border-[var(--critical-border)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[10px] font-mono font-bold ${
                  agentsTrace.approval_granted
                    ? "text-[var(--safe)]"
                    : "text-[var(--critical)]"
                }`}
              >
                MANDATORY GATE
              </span>
              {agentsTrace.approval_granted ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--safe)]" />
              ) : (
                <Lock className="w-4 h-4 text-[var(--critical)]" />
              )}
            </div>
            <div className="font-bold text-sm text-[var(--text)]">
              Human Approval Gate
            </div>
            <p className="text-xs text-[var(--text)] leading-relaxed">
              {agentsTrace.approval_granted
                ? `Released by ${agentsTrace.approved_by} for ${agentsTrace.approved_accounts
                    .map((a) => maskAccountId(a, role))
                    .join(", ")}.`
                : "Execution halted before LegalAgent & ReportAgent until a supervisor signs off."}
            </p>
          </div>
        </div>
      </div>

      {/* Post-Approval Legal Notices & Report Dossier */}
      {agentsTrace.approval_granted && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="k-glass-solid p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--link)]">
              <FileText className="w-4 h-4" />
              <span>
                LegalAgent Drafted Notices ({agentsTrace.legal_notices.length})
              </span>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {agentsTrace.legal_notices.map((notice, i) => (
                <div
                  key={i}
                  className="k-tile p-3 text-xs text-[var(--text)] leading-relaxed"
                >
                  {notice}
                </div>
              ))}
            </div>
          </div>

          {agentsTrace.final_report && (
            <div className="k-glass-solid p-5 space-y-3 tabular-nums">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--safe)]">
                <CheckCircle2 className="w-4 h-4" />
                <span>ReportAgent Sealed Dossier</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="k-tile p-3">
                  <div className="text-[var(--text-secondary)]">Total Victim Loss</div>
                  <div className="font-mono font-bold text-[var(--text)] text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_victim_loss ?? 0)
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[var(--text-secondary)]">Approved Freeze Sum</div>
                  <div className="font-mono font-bold text-[var(--safe)] text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_recovered ?? 0)
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[var(--text-secondary)]">Suspected Collector</div>
                  <div className="font-mono font-bold text-[var(--text)] mt-0.5">
                    {maskAccountId(
                      String(agentsTrace.final_report.top_collector ?? "—"),
                      role
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[var(--text-secondary)]">Logged Trace Events</div>
                  <div className="font-mono font-bold text-[var(--text)] mt-0.5">
                    {String(agentsTrace.final_report.audit_trail_events ?? 0)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Per-Step Execution Log */}
      <div className="k-glass-solid p-5 space-y-3">
        <h3 className="text-sm font-bold text-[var(--text)]">
          Per-Step Agent &amp; Tool Execution Log ({agentsTrace.step_logs.length})
        </h3>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="text-[var(--text-secondary)] border-b border-[var(--border)] sticky top-0 bg-[var(--surface-muted)]">
              <tr>
                <th className="py-2.5 pr-3">Timestamp</th>
                <th className="py-2.5 pr-3">Agent</th>
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {agentsTrace.step_logs.map((log, idx) => (
                <tr
                  key={idx}
                  className="text-[var(--text)] hover:bg-[var(--surface-muted)]"
                >
                  <td className="py-2 pr-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                    {log.timestamp.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text)]">
                    {log.agent}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[var(--link)]">
                    {log.action}
                  </td>
                  <td className="py-2 pr-3 font-mono">{log.status}</td>
                  <td className="py-2 font-mono text-[11px] text-[var(--text-secondary)] truncate max-w-md">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
