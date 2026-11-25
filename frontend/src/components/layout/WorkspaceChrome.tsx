import React from "react";
import { Check } from "lucide-react";
import type { FreezeListResponse, GraphResponse, Role } from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatINR, formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { Tooltip } from "../common/Tooltip";

const STEPPER_STEPS: {
  num: number;
  label: string;
  targetTab: ScreenTab;
  tabs: ScreenTab[];
}[] = [
  { num: 1, label: "Ingest", targetTab: "ingest", tabs: ["ingest"] },
  {
    num: 2,
    label: "Trace",
    targetTab: "graph",
    tabs: ["alerts", "graph", "replay", "timeline"],
  },
  {
    num: 3,
    label: "Freeze",
    targetTab: "freeze",
    tabs: ["freeze", "crypto", "copilot"],
  },
  {
    num: 4,
    label: "Audit",
    targetTab: "evidence",
    tabs: ["agents", "legal", "evidence"],
  },
];

interface WorkflowStepperProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
}

export const WorkflowStepper: React.FC<WorkflowStepperProps> = ({
  activeTab,
  onTabChange,
}) => {
  const activeStepNum =
    STEPPER_STEPS.find((s) => s.tabs.includes(activeTab))?.num ?? 1;

  return (
    <div
      aria-label="Investigation progress stepper"
      className="bg-[#121826]/70 border-b border-[#263045] px-6 py-3"
    >
      <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-2">
        {STEPPER_STEPS.map((step, idx) => {
          const isCurrent = step.num === activeStepNum;
          const isDone = step.num < activeStepNum;
          return (
            <React.Fragment key={step.num}>
              <button
                type="button"
                onClick={() => onTabChange(step.targetTab)}
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                  isCurrent
                    ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/45"
                    : isDone
                      ? "text-[#10B981] hover:bg-[#1A2233] border border-transparent"
                      : "text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1A2233] border border-transparent"
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                    isCurrent
                      ? "bg-[#22D3EE] text-[#0B0F17]"
                      : isDone
                        ? "bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/50"
                        : "bg-[#1A2233] text-[#94A3B8] border border-[#263045]"
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : step.num}
                </span>
                <span>
                  {step.num} {step.label}
                </span>
              </button>
              {idx < STEPPER_STEPS.length - 1 && (
                <div className="hidden sm:block flex-1 h-px bg-[#263045] mx-2" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

interface KpiRowProps {
  freezeList: FreezeListResponse | null;
  graph: GraphResponse | null;
  highRiskCount: number;
  role: Role;
}

export const KpiRow: React.FC<KpiRowProps> = ({
  freezeList,
  graph,
  highRiskCount,
  role,
}) => {
  const topCollector = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  return (
    <div
      data-testid="kpi-row"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums"
    >
      <div className="k-card !p-6 space-y-1.5">
        <div className="text-[13px] font-medium text-[#94A3B8]">
          Recoverable Held
        </div>
        <div
          data-testid="kpi-recoverable"
          className="text-[28px] leading-tight font-bold font-mono text-[#F1F5F9]"
        >
          {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
        </div>
        <p className="text-xs text-[#94A3B8]">
          Balance currently held in intermediary accounts
        </p>
      </div>

      <div className="k-card !p-6 space-y-1.5">
        <div className="text-[13px] font-medium text-[#94A3B8]">
          <Tooltip term="Golden Hour">Golden-Hour Share</Tooltip>
        </div>
        <div
          data-testid="kpi-share"
          className="text-[28px] leading-tight font-bold font-mono text-[#22D3EE]"
        >
          {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
        </div>
        <p className="text-xs text-[#94A3B8]">
          Share of victim losses recoverable if frozen now
        </p>
      </div>

      <div className="k-card !p-6 space-y-1.5">
        <div className="text-[13px] font-medium text-[#94A3B8]">
          Top Collector
        </div>
        <div
          data-testid="kpi-top-collector"
          className="text-[28px] leading-tight font-bold font-mono text-[#EF4444] truncate"
        >
          {topCollector}
        </div>
        <p className="text-xs text-[#94A3B8]" data-testid="kpi-topology">
          {graph
            ? `${graph.nodes.length} nodes · ${graph.edges.length} edges`
            : "Load a case to trace network"}
        </p>
      </div>

      <div className="k-card !p-6 space-y-1.5">
        <div className="text-[13px] font-medium text-[#94A3B8]">
          High-Risk Accounts
        </div>
        <div
          data-testid="kpi-high-risk"
          className="text-[28px] leading-tight font-bold font-mono text-[#F1F5F9]"
        >
          {graph ? highRiskCount : "—"}
        </div>
        <p className="text-xs text-[#94A3B8]">
          Accounts flagged above high-risk threshold
        </p>
      </div>
    </div>
  );
};
