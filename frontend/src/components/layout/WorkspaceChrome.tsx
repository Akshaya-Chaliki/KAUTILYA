import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { FreezeListResponse, GraphResponse, Role } from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { getEntityDisplay } from "../../utils/entityDirectory";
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
      tabs: ["freeze", "refunds", "crypto", "copilot"],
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
      className="h-12 k-glass-1 border-b px-6 flex items-center sticky top-16 z-30 shrink-0"
    >
      <div className="max-w-[1440px] w-full mx-auto flex items-center justify-between gap-2">
        {STEPPER_STEPS.map((step, idx) => {
          const isCurrent = step.num === activeStepNum;
          const isDone = step.num < activeStepNum;
          return (
            <React.Fragment key={step.num}>
              <button
                type="button"
                onClick={() => onTabChange(step.targetTab)}
                className={`flex items-center gap-2 px-3 py-1 rounded-xl text-sm font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE] ${isCurrent
                  ? "bg-[#22D3EE]/12 border border-[#22D3EE]/45 text-[#22D3EE]"
                  : isDone
                    ? "text-[#6EE7B7] hover:bg-white/[0.06]"
                    : "text-[#9FB0C8] hover:text-[#E8EEF7] hover:bg-white/[0.06]"
                  }`}
              >
                <span
                  className={`h-6 w-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${isCurrent
                    ? "bg-[#22D3EE] text-[#0B0F17]"
                    : isDone
                      ? "bg-[#10B981]/20 text-[#6EE7B7]"
                      : "bg-white/[0.08] text-[#9FB0C8]"
                    }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : step.num}
                </span>
                <span>
                  {step.num} {step.label}
                </span>
              </button>
              {idx < STEPPER_STEPS.length - 1 && (
                <div className="hidden sm:block flex-1 h-px bg-white/[0.08] mx-2" />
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

function useCountUpOnce(target: number, durationMs = 600): number {
  const isTestOrReduced =
    (import.meta as unknown as { env?: Record<string, string> }).env?.MODE ===
    "test" ||
    (typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  const [value, setValue] = useState<number>(() =>
    isTestOrReduced ? target : 0
  );

  useEffect(() => {
    if (isTestOrReduced) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setValue(target);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [target, durationMs, isTestOrReduced]);

  return value;
}

export const KpiRow: React.FC<KpiRowProps> = ({
  freezeList,
  graph,
  highRiskCount,
  role,
}) => {
  const collectorInfo = graph?.top_collector
    ? getEntityDisplay(graph.top_collector, role)
    : null;
  const topCollectorId = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  const animRecoverable = useCountUpOnce(freezeList?.total_recoverable ?? 0);
  const animShareTenths = useCountUpOnce(
    Math.round((freezeList?.recovery_share ?? 0) * 1000)
  );
  const animHighRisk = useCountUpOnce(highRiskCount);

  return (
    <div
      data-testid="kpi-row"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums"
    >
      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 0 } as React.CSSProperties}
      >
        <div className="text-[13px] font-medium text-[#9FB0C8]">
          Traced Remaining
        </div>
        <div
          data-testid="kpi-recoverable"
          className="text-[28px] leading-tight font-bold font-mono text-[#E8EEF7]"
        >
          {freezeList ? formatINR(animRecoverable) : "—"}
        </div>
        <p className="text-xs text-[#8395AE]">
          Funds currently remaining in intermediary accounts
        </p>
      </div>

      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 1 } as React.CSSProperties}
      >
        <div className="text-[13px] font-medium text-[#9FB0C8]">
          <Tooltip term="Golden Hour">Golden-Hour Share (if frozen now)</Tooltip>
        </div>
        <div
          data-testid="kpi-share"
          className="text-[28px] leading-tight font-bold font-mono text-[#22D3EE]"
        >
          {freezeList ? formatSharePercent(animShareTenths / 1000) : "—"}
        </div>
        <p className="text-xs text-[#8395AE]">
          Share of total victim loss recoverable before exit
        </p>
      </div>

      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 2 } as React.CSSProperties}
      >
        <div className="text-[13px] font-medium text-[#9FB0C8]">
          Suspected Collector
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {collectorInfo && collectorInfo.displayName !== collectorInfo.idTag ? (
            <>
              <span className="text-lg font-bold text-[#E8EEF7] truncate">
                {collectorInfo.displayName}
              </span>
              <code
                data-testid="kpi-top-collector"
                className="text-sm font-bold font-mono px-2 py-0.5 rounded-md bg-[rgba(14,19,30,0.85)] border border-white/[0.08] text-[#E8EEF7]"
              >
                {topCollectorId}
              </code>
            </>
          ) : (
            <>
              <span
                data-testid="kpi-top-collector"
                className="text-[28px] leading-tight font-bold font-mono text-[#E8EEF7] truncate"
              >
                {topCollectorId}
              </span>
              {graph?.top_collector && (
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.08] text-[#9FB0C8]">
                  Suspected collector hub
                </span>
              )}
            </>
          )}
        </div>
        <p className="text-xs text-[#8395AE]" data-testid="kpi-topology">
          {collectorInfo?.secondaryLine
            ? `${collectorInfo.secondaryLine} · ${graph?.nodes.length ?? 0} accounts · ${graph?.edges.length ?? 0} transactions`
            : graph
              ? `${graph.nodes.length} accounts · ${graph.edges.length} transactions`
              : "Open a case to trace network"}
        </p>
      </div>

      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 3 } as React.CSSProperties}
      >
        <div className="text-[13px] font-medium text-[#9FB0C8]">
          High-Risk Accounts
        </div>
        <div
          data-testid="kpi-high-risk"
          className="text-[28px] leading-tight font-bold font-mono text-[#E8EEF7]"
        >
          {graph ? animHighRisk : "—"}
        </div>
        <p className="text-xs text-[#8395AE]">
          Accounts exceeding high-risk threshold
        </p>
      </div>
    </div>
  );
};


interface SlimSummaryBarProps {
  freezeList: FreezeListResponse | null;
  graph: GraphResponse | null;
  highRiskCount: number;
  role: Role;
}

export const SlimSummaryBar: React.FC<SlimSummaryBarProps> = ({
  freezeList,
  graph,
  highRiskCount,
  role,
}) => {
  if (!freezeList && !graph) return null;
  const collectorInfo = graph?.top_collector
    ? getEntityDisplay(graph.top_collector, role)
    : null;
  const topCollector = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  return (
    <div
      data-testid="slim-summary-bar"
      className="h-10 k-glass-solid px-4 flex flex-wrap items-center gap-4 text-[13px] text-[#9FB0C8] tabular-nums"
    >
      <span>
        Traced Remaining{" "}
        <strong data-testid="kpi-recoverable" className="font-mono text-[#E8EEF7]">
          {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
        </strong>
      </span>
      <span className="text-[#8395AE]">·</span>
      <span>
        <strong data-testid="kpi-share" className="font-mono text-[#22D3EE]">
          {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
        </strong>{" "}
        Golden-Hour Share (if frozen now)
      </span>
      <span className="text-[#8395AE]">·</span>
      <span>
        <strong data-testid="kpi-high-risk" className="font-mono text-[#E8EEF7]">
          {highRiskCount}
        </strong>{" "}
        high-risk
      </span>
      <span className="text-[#8395AE]">·</span>
      <span className="inline-flex items-center gap-1.5">
        <span>Suspected collector</span>
        {collectorInfo && collectorInfo.displayName !== collectorInfo.idTag && (
          <span className="font-medium text-[#E8EEF7]">
            {collectorInfo.displayName}
          </span>
        )}
        <span
          data-testid="kpi-top-collector"
          className="font-mono font-semibold text-[#E8EEF7] px-2 py-0.5 rounded-md bg-white/[0.07]"
        >
          {topCollector}
        </span>
      </span>
      {graph && (
        <span
          data-testid="kpi-topology"
          className="ml-auto text-xs font-mono text-[#8395AE]"
        >
          {graph.nodes.length} accounts · {graph.edges.length} transactions
        </span>
      )}
    </div>
  );
};
