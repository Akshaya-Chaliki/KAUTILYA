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
    tabs: ["alerts", "graph", "geomap", "nexus", "replay", "timeline"],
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
  hasCaseLoaded?: boolean;
}

export const WorkflowStepper: React.FC<WorkflowStepperProps> = ({
  activeTab,
  onTabChange,
  hasCaseLoaded = true,
}) => {
  const activeStepNum = hasCaseLoaded
    ? STEPPER_STEPS.find((s) => s.tabs.includes(activeTab))?.num ?? 1
    : 1;

  return (
    <div
      aria-label="Investigation progress stepper"
      className="sticky top-0 z-20 h-9 border-b border-[var(--border)] px-4 sm:px-6 flex items-center bg-[var(--canvas)] shrink-0"
    >
      <div className="w-full flex items-center gap-4 text-[12px]">
        {STEPPER_STEPS.map((step, idx) => {
          const isCurrent = step.num === activeStepNum;
          const isDone = hasCaseLoaded && step.num < activeStepNum;
          return (
            <React.Fragment key={step.num}>
              <button
                type="button"
                onClick={() => onTabChange(step.targetTab)}
                className={`inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  isCurrent
                    ? "text-[var(--text-primary)]"
                    : isDone
                      ? "text-[var(--safe)] hover:text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full text-[12px] font-medium flex items-center justify-center shrink-0 ${
                    isCurrent
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : isDone
                        ? "text-[var(--safe)]"
                        : "text-[var(--text-secondary)]"
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={1.5} /> : step.num}
                </span>
                <span className="whitespace-nowrap">{step.label}</span>
              </button>
              {idx < STEPPER_STEPS.length - 1 && (
                <div className="hidden sm:block w-6 h-px bg-[var(--border)]" />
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
        <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          Traced Remaining
        </div>
        <div
          data-testid="kpi-recoverable"
          className="text-[26px] sm:text-[28px] leading-tight font-bold font-mono text-[var(--text)]"
        >
          {freezeList ? formatINR(animRecoverable) : "—"}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Funds currently remaining in intermediary accounts
        </p>
      </div>

      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 1 } as React.CSSProperties}
      >
        <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          <Tooltip term="Golden Hour">Golden-Hour Share (if frozen now)</Tooltip>
        </div>
        <div
          data-testid="kpi-share"
          className="text-[26px] sm:text-[28px] leading-tight font-bold font-mono text-[var(--info-text)]"
        >
          {freezeList ? formatSharePercent(animShareTenths / 1000) : "—"}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Share of total victim loss recoverable before exit
        </p>
      </div>

      <div
        className="k-kpi-card space-y-1.5 k-stagger-item"
        style={{ "--k-stagger": 2 } as React.CSSProperties}
      >
        <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          Suspected Collector
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {collectorInfo && collectorInfo.displayName !== collectorInfo.idTag ? (
            <>
              <span className="text-lg font-bold text-[var(--text)] truncate">
                {collectorInfo.displayName}
              </span>
              <code
                data-testid="kpi-top-collector"
                className="text-sm font-bold font-mono px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text)]"
              >
                {topCollectorId}
              </code>
            </>
          ) : (
            <>
              <span
                data-testid="kpi-top-collector"
                className="text-[24px] sm:text-[26px] leading-tight font-bold font-mono text-[var(--text)] truncate"
              >
                {topCollectorId}
              </span>
              {graph?.top_collector && (
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
                  Suspected collector hub
                </span>
              )}
            </>
          )}
        </div>
        <p className="text-xs text-[var(--text-secondary)]" data-testid="kpi-topology">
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
        <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          High-Risk Accounts
        </div>
        <div
          data-testid="kpi-high-risk"
          className="text-[26px] sm:text-[28px] leading-tight font-bold font-mono text-[var(--text)]"
        >
          {graph ? animHighRisk : "—"}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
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
      className="min-h-10 py-2 k-glass-solid px-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] sm:text-[13px] text-[var(--text-secondary)] tabular-nums"
    >
      <span>
        Traced Remaining{" "}
        <strong
          data-testid="kpi-recoverable"
          className="font-mono text-[var(--text)]"
        >
          {freezeList ? formatINR(freezeList.total_recoverable) : "—"}
        </strong>
      </span>
      <span className="text-[var(--text-secondary)]">·</span>
      <span>
        <strong data-testid="kpi-share" className="font-mono text-[var(--info-text)]">
          {freezeList ? formatSharePercent(freezeList.recovery_share) : "—"}
        </strong>{" "}
        Golden-Hour Share (if frozen now)
      </span>
      <span className="text-[var(--text-secondary)]">·</span>
      <span>
        <strong
          data-testid="kpi-high-risk"
          className="font-mono text-[var(--text)]"
        >
          {highRiskCount}
        </strong>{" "}
        high-risk
      </span>
      <span className="text-[var(--text-secondary)]">·</span>
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span>Suspected collector</span>
        {collectorInfo && collectorInfo.displayName !== collectorInfo.idTag && (
          <span className="font-medium text-[var(--text)]">
            {collectorInfo.displayName}
          </span>
        )}
        <span
          data-testid="kpi-top-collector"
          className="font-mono font-semibold text-[var(--text)] px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border)]"
        >
          {topCollector}
        </span>
      </span>
      {graph && (
        <span
          data-testid="kpi-topology"
          className="sm:ml-auto text-xs font-mono text-[var(--text-secondary)]"
        >
          {graph.nodes.length} accounts · {graph.edges.length} transactions
        </span>
      )}
    </div>
  );
};
