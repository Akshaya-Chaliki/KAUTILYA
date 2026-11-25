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

interface AgentPipelinePanelProps {
  agentsTrace: AgentsTraceResponse;
  role: Role;
  onGoToFreezeGate: () => void;
}

function statusStyle(status: string): string {
  if (status === "COMPLETED") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/45";
  }
  if (status === "AWAITING_APPROVAL") {
    return "bg-crimson-500/20 text-crimson-300 border-crimson-500/65";
  }
  return "bg-obsidian-950 text-chrome-400 border-chrome-600/40";
}

export const AgentPipelinePanel: React.FC<AgentPipelinePanelProps> = ({
  agentsTrace,
  role,
  onGoToFreezeGate,
}) => {
  const isSupervisor = canApproveFreezes(role);

  return (
    <section aria-label="Multi-agent pipeline trace" className="space-y-5">
      {/* 7-Agent Sequence Banner */}
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
              <Bot className="w-4 h-4" />
              <span>Supervisor-Controlled 7-Agent Pipeline</span>
            </div>
            <h2 className="text-lg font-extrabold text-chrome-100 mt-0.5">
              Case State:{" "}
              <span className="font-mono text-crimson-300">
                {agentsTrace.case_status}
              </span>
            </h2>
          </div>

          {!agentsTrace.approval_granted ? (
            <button
              type="button"
              onClick={onGoToFreezeGate}
              className="inline-flex items-center gap-2 rounded-xl bg-crimson-500 hover:bg-crimson-400 text-white text-xs font-bold px-4 py-2.5 shadow-laser focus:outline-none focus:ring-2 focus:ring-crimson-400"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isSupervisor
                  ? "Review & Approve at Freeze Gate"
                  : "View Freeze Gate (Supervisor Only)"}
              </span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/45 px-3.5 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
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
              className={`rounded-xl border p-4 space-y-2 ${
                ag.status === "AWAITING_APPROVAL"
                  ? "bg-crimson-500/10 border-crimson-500/70 shadow-laser"
                  : ag.status === "COMPLETED"
                    ? "bg-obsidian-950 border-chrome-600/45"
                    : "bg-obsidian-950/60 border-chrome-600/30 opacity-80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-chrome-400">
                  AGENT 0{ag.order}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${statusStyle(
                    ag.status
                  )}`}
                >
                  {ag.status}
                </span>
              </div>
              <div className="font-mono font-bold text-sm text-white">
                {ag.name}
              </div>
              <div className="text-[11px] text-chrome-400">{ag.role}</div>
              <p className="text-xs text-chrome-200 pt-1 border-t border-chrome-600/25">
                {ag.summary}
              </p>
            </div>
          ))}

          {/* Human Gate Card */}
          <div
            data-testid="human-approval-gate-card"
            className={`rounded-xl border p-4 space-y-2 ${
              agentsTrace.approval_granted
                ? "bg-emerald-500/10 border-emerald-500/45"
                : "bg-crimson-500/15 border-crimson-500 shadow-laser"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-crimson-300 font-bold">
                MANDATORY GATE
              </span>
              {agentsTrace.approval_granted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <Lock className="w-4 h-4 text-crimson-400" />
              )}
            </div>
            <div className="font-bold text-sm text-white">
              Human Approval Gate
            </div>
            <p className="text-xs text-chrome-200">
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
          <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
              <FileText className="w-4 h-4" />
              <span>
                LegalAgent Drafted Notices ({agentsTrace.legal_notices.length})
              </span>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {agentsTrace.legal_notices.map((notice, i) => (
                <div
                  key={i}
                  className="rounded-lg bg-obsidian-950 border border-chrome-600/40 p-3 text-xs text-chrome-200 leading-relaxed"
                >
                  {notice}
                </div>
              ))}
            </div>
          </div>

          {agentsTrace.final_report && (
            <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3 tabular-nums">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>ReportAgent Sealed Dossier</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-obsidian-950 border border-chrome-600/35 p-3">
                  <div className="text-chrome-400">Total Victim Loss</div>
                  <div className="font-mono font-bold text-white text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_victim_loss ?? 0)
                    )}
                  </div>
                </div>
                <div className="rounded-lg bg-obsidian-950 border border-chrome-600/35 p-3">
                  <div className="text-chrome-400">Approved Freeze Sum</div>
                  <div className="font-mono font-bold text-crimson-400 text-sm mt-0.5">
                    {formatINR(
                      Number(agentsTrace.final_report.total_recovered ?? 0)
                    )}
                  </div>
                </div>
                <div className="rounded-lg bg-obsidian-950 border border-chrome-600/35 p-3">
                  <div className="text-chrome-400">Top Collector</div>
                  <div className="font-mono font-bold text-chrome-100 mt-0.5">
                    {maskAccountId(
                      String(agentsTrace.final_report.top_collector ?? "—"),
                      role
                    )}
                  </div>
                </div>
                <div className="rounded-lg bg-obsidian-950 border border-chrome-600/35 p-3">
                  <div className="text-chrome-400">Logged Trace Events</div>
                  <div className="font-mono font-bold text-chrome-100 mt-0.5">
                    {String(agentsTrace.final_report.audit_trail_events ?? 0)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Per-Step Execution Log */}
      <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
        <h3 className="text-sm font-bold text-chrome-100">
          Per-Step Agent & Tool Execution Log ({agentsTrace.step_logs.length})
        </h3>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="text-chrome-400 border-b border-chrome-600/40 sticky top-0 bg-obsidian-900">
              <tr>
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Agent</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-obsidian-800">
              {agentsTrace.step_logs.map((log, idx) => (
                <tr key={idx} className="text-chrome-300">
                  <td className="py-2 pr-3 font-mono text-chrome-400 whitespace-nowrap">
                    {log.timestamp.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="py-2 pr-3 font-mono font-semibold text-chrome-100">
                    {log.agent}
                  </td>
                  <td className="py-2 pr-3 font-mono text-crimson-300">
                    {log.action}
                  </td>
                  <td className="py-2 pr-3 font-mono">{log.status}</td>
                  <td className="py-2 font-mono text-[11px] text-chrome-400 truncate max-w-md">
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
