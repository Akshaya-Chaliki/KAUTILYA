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
            <Bot className="w-5 h-5 text-[#22D3EE]" />
            <h2 className="text-base font-bold text-[#F1F5F9]">
              Case State:{" "}
              <span className="font-mono text-[#22D3EE]">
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
                  : "View Freeze Gate (Supervisor Only)"}
              </span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl k-chip-success px-3.5 py-2 text-xs">
              <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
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
                  ? "bg-[#EF4444]/10 border-[#EF4444]/65 shadow-laser"
                  : ag.status === "COMPLETED"
                    ? "bg-[#080C14]/85 border-white/[0.1]"
                    : "bg-[#080C14]/55 border-white/[0.06] opacity-85"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-[#8A9BB3]">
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
              <div className="font-mono font-bold text-sm text-[#F1F5F9]">
                {ag.name}
              </div>
              <div className="text-[11px] text-[#8A9BB3]">{ag.role}</div>
              <p className="text-xs text-[#CBD5E1] pt-1.5 border-t border-white/[0.06] leading-relaxed">
                {ag.summary}
              </p>
            </div>
          ))}

          {/* Human Gate Card */}
          <div
            data-testid="human-approval-gate-card"
            className={`rounded-xl border p-4 space-y-2 ${
              agentsTrace.approval_granted
                ? "bg-[#10B981]/10 border-[#10B981]/45"
                : "bg-[#EF4444]/14 border-[#EF4444] shadow-laser"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[10px] font-mono font-bold ${
                  agentsTrace.approval_granted
                    ? "text-[#6EE7B7]"
                    : "text-[#FCA5A5]"
                }`}
              >
                MANDATORY GATE
              </span>
              {agentsTrace.approval_granted ? (
                <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
              ) : (
                <Lock className="w-4 h-4 text-[#EF4444]" />
              )}
            </div>
            <div className="font-bold text-sm text-[#F1F5F9]">
              Human Approval Gate
            </div>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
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
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#22D3EE]">
              <FileText className="w-4 h-4" />
              <span>
                LegalAgent Drafted Notices ({agentsTrace.legal_notices.length})
              </span>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {agentsTrace.legal_notices.map((notice, i) => (
                <div
                  key={i}
                  className="k-tile p-3 text-xs text-[#CBD5E1] leading-relaxed"
                >
                  {notice}
                </div>
              ))}
            </div>
          </div>

          {agentsTrace.final_report && (
            <div className="k-glass-solid p-5 space-y-3 tabular-nums">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#10B981]">
                <CheckCircle2 className="w-4 h-4" />
                <span>ReportAgent Sealed Dossier</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="k-tile p-3">
                  <div className="text-[#8A9BB3]">Total Victim Loss</div>
                  <div className="font-mono font-bold text-[#F1F5F9] text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_victim_loss ?? 0)
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[#8A9BB3]">Approved Freeze Sum</div>
                  <div className="font-mono font-bold text-[#10B981] text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_recovered ?? 0)
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[#8A9BB3]">Suspected Collector</div>
                  <div className="font-mono font-bold text-[#F1F5F9] mt-0.5">
                    {maskAccountId(
                      String(agentsTrace.final_report.top_collector ?? "—"),
                      role
                    )}
                  </div>
                </div>
                <div className="k-tile p-3">
                  <div className="text-[#8A9BB3]">Logged Trace Events</div>
                  <div className="font-mono font-bold text-[#F1F5F9] mt-0.5">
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
        <h3 className="text-sm font-bold text-[#F1F5F9]">
          Per-Step Agent &amp; Tool Execution Log ({agentsTrace.step_logs.length})
        </h3>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="text-[#8A9BB3] border-b border-white/[0.08] sticky top-0 bg-[#0F1624]">
              <tr>
                <th className="py-2.5 pr-3">Timestamp</th>
                <th className="py-2.5 pr-3">Agent</th>
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {agentsTrace.step_logs.map((log, idx) => (
                <tr
                  key={idx}
                  className="text-[#CBD5E1] hover:bg-white/[0.03]"
                >
                  <td className="py-2 pr-3 font-mono text-[#8A9BB3] whitespace-nowrap">
                    {log.timestamp.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="py-2 pr-3 font-mono font-semibold text-[#F1F5F9]">
                    {log.agent}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#22D3EE]">
                    {log.action}
                  </td>
                  <td className="py-2 pr-3 font-mono">{log.status}</td>
                  <td className="py-2 font-mono text-[11px] text-[#8A9BB3] truncate max-w-md">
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
