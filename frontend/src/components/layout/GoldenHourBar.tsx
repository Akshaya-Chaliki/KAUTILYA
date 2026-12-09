import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import type {
  CaseLoadResponse,
  FreezeListResponse,
  GraphResponse,
  ReplayResponse,
  Role,
} from "../../api/types";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatSharePercent } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { getEntityDisplay } from "../../utils/entityDirectory";
import { HashChip, Money } from "../forensic/primitives";

const SESSION_DRAW_KEY = "kautilya_gh_bar_drawn";

function extractClockHm(isoOrRaw?: string | null): string | null {
  if (!isoOrRaw) return null;
  const match = isoOrRaw.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  const plain = isoOrRaw.match(/\b(\d{2}:\d{2})\b/);
  return plain ? plain[1] : null;
}

export interface MiniMoneyLineProps {
  recoverableAmount: number;
  exitedAmount: number;
  shareFraction: number;
  animateOnce?: boolean;
  compact?: boolean;
  labelsPosition?: "above" | "below";
}

export const MiniMoneyLine: React.FC<MiniMoneyLineProps> = ({
  recoverableAmount,
  exitedAmount,
  shareFraction,
  animateOnce = false,
  compact = false,
  labelsPosition = "below",
}) => {
  const pct = Math.max(0, Math.min(100, shareFraction * 100));
  const [drawn, setDrawn] = useState<boolean>(() => {
    if (!animateOnce || typeof window === "undefined") return true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return true;
    }
    return window.sessionStorage?.getItem(SESSION_DRAW_KEY) === "1";
  });

  useEffect(() => {
    if (drawn) return;
    const raf = window.requestAnimationFrame(() => {
      setDrawn(true);
      try {
        window.sessionStorage?.setItem(SESSION_DRAW_KEY, "1");
      } catch {
        // Ignore storage restrictions
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [drawn]);

  const labelsRow = !compact ? (
    <div
      className={`flex flex-wrap items-baseline justify-between gap-2 font-sans text-[12px] tabular-nums ${labelsPosition === "above" ? "mb-1.5" : "mt-1.5"
        }`}
    >
      <span className="text-[var(--ink)]">
        <Money amount={recoverableAmount} className="font-medium" /> still in
        bank accounts ({formatSharePercent(shareFraction)})
      </span>
      <span className="text-[var(--ink-muted)]">
        <Money amount={exitedAmount} /> exited
      </span>
    </div>
  ) : null;

  return (
    <div className="w-full min-w-0">
      {labelsPosition === "above" && labelsRow}

      <div
        role="img"
        aria-label={`${formatSharePercent(shareFraction)} still in bank accounts, remainder exited`}
        className="relative flex h-[6px] w-full overflow-hidden rounded-[2px] bg-[var(--surface-subtle)]"
      >
        <div
          style={{
            width: drawn ? `${pct}%` : "0%",
            transition: animateOnce ? "width 420ms var(--ease-out)" : "none",
          }}
          className="h-full shrink-0 bg-[var(--violet)]"
        />
        <div
          style={{
            width: `${Math.max(0, 100 - pct)}%`,
            backgroundImage:
              "repeating-linear-gradient(-45deg, var(--hatch-grey) 0px, var(--hatch-grey) 1.5px, transparent 1.5px, transparent 5px)",
          }}
          className="h-full shrink-0"
        />
      </div>

      {labelsPosition === "below" && labelsRow}
    </div>
  );
};

export interface GoldenHourBarProps {
  caseMeta: CaseLoadResponse;
  caseTitle: string;
  activeTab: ScreenTab;
  freezeList: FreezeListResponse | null;
  graph: GraphResponse | null;
  replay: ReplayResponse | null;
  highRiskCount: number;
  pendingApprovalsCount: number;
  role: Role;
  isScrolled: boolean;
  onOpenFreeze: () => void;
}

export const GoldenHourBar: React.FC<GoldenHourBarProps> = ({
  caseMeta,
  caseTitle,
  activeTab,
  freezeList,
  graph,
  replay,
  highRiskCount,
  pendingApprovalsCount,
  role,
  isScrolled,
  onOpenFreeze,
}) => {
  const [hovered, setHovered] = useState(false);
  const [focusedWithin, setFocusedWithin] = useState(false);

  const collapsed = isScrolled && !hovered && !focusedWithin;
  const sectionRef = useRef<HTMLElement>(null);
  const reducedMotion =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  // Expanding on focus unmounts the focused collapsed button; keep focus in the bar.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || collapsed || !focusedWithin) return;
    if (!el.contains(document.activeElement)) {
      el.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, [collapsed, focusedWithin]);

  const recoverable = freezeList?.total_recoverable ?? 0;
  const share = freezeList?.recovery_share ?? 0;

  const totalVictimOutflow = useMemo(() => {
    if (graph && graph.nodes.length > 0) {
      const victimSum = graph.nodes
        .filter((n) => n.data.type === "victim")
        .reduce((sum, n) => sum + (n.data.outflow ?? 0), 0);
      if (victimSum >= recoverable && victimSum > 0) {
        return Math.round(victimSum);
      }
    }
    if (share > 0) {
      return Math.max(recoverable, Math.round(recoverable / share));
    }
    return recoverable;
  }, [graph, recoverable, share]);

  const exitedAmount = Math.max(0, totalVictimOutflow - recoverable);
  const pct = Math.max(0, Math.min(100, share * 100));

  // Derive stage clock times from replay / graph edges
  const stageMarkers = useMemo(() => {
    const timestamps = (
      replay?.steps.map((s) => s.timestamp) ??
      graph?.edges.map((e) => e.data.timestamp) ??
      []
    )
      .filter(Boolean)
      .sort();

    // No timestamps means no markers; never show another case's clock times.
    if (timestamps.length === 0) return [];

    const firstHm = extractClockHm(timestamps[0]) ?? "10:05";
    const secondHm =
      extractClockHm(timestamps[Math.min(5, Math.floor(timestamps.length * 0.35))]) ??
      "10:40";
    const thirdHm =
      extractClockHm(timestamps[Math.max(0, timestamps.length - 2)]) ?? "14:00";
    const lastHm =
      extractClockHm(timestamps[timestamps.length - 1]) ?? "16:30";

    return [
      { label: "Victim theft", time: firstHm, pos: "0%" },
      { label: "Mule hop", time: secondHm, pos: "28%" },
      { label: "Shell consolidation", time: thirdHm, pos: "68%" },
      { label: "Off-ramp", time: lastHm, pos: "100%" },
    ];
  }, [replay, graph]);

  const collectorInfo = graph?.top_collector
    ? getEntityDisplay(graph.top_collector, role)
    : null;
  const topCollectorId = graph?.top_collector
    ? maskAccountId(graph.top_collector, role)
    : "—";

  // Constraint 7: preserve Playwright selectors without colliding with AlertQueue's own kpi-row or Evidence's hidden check
  const emitCompatTestIds =
    activeTab !== "alerts" && activeTab !== "evidence";
  const outerCompatTestId =
    activeTab === "freeze" || activeTab === "ingest"
      ? "kpi-row"
      : emitCompatTestIds
        ? "slim-summary-bar"
        : undefined;

  const [drawn, setDrawn] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return true;
    }
    return window.sessionStorage?.getItem(SESSION_DRAW_KEY) === "1";
  });

  useEffect(() => {
    if (drawn) return;
    const raf = window.requestAnimationFrame(() => {
      setDrawn(true);
      try {
        window.sessionStorage?.setItem(SESSION_DRAW_KEY, "1");
      } catch {
        // Ignore storage restrictions
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [drawn]);

  return (
    <section
      ref={sectionRef}
      aria-label="Golden Hour case recovery bar"
      data-testid="golden-hour-bar"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocusedWithin(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusedWithin(false);
        }
      }}
      className="sticky top-0 z-20 border-b border-[var(--hairline)] bg-[var(--surface)] transition-colors duration-150 ease-out"
    >
      <div
        data-testid={outerCompatTestId}
        className="w-full px-6"
      >
        {collapsed ? (
          /* 28px single-line collapsed bar on scroll */
          <div className="flex h-7 items-center justify-between gap-4 text-[12px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-semibold text-[var(--ink)]">
                {caseTitle}
              </span>
              <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] sm:inline">
                {caseMeta.case_id.slice(0, 8)}
              </span>
            </div>

            <div className="flex flex-1 max-w-md items-center gap-3">
              <div className="flex h-1.5 flex-1 overflow-hidden rounded-[2px] border border-[var(--hairline)] bg-[var(--surface-subtle)]">
                <div
                  style={{ width: `${pct}%` }}
                  className="h-full bg-[var(--violet)]"
                />
                <div
                  style={{
                    width: `${Math.max(0, 100 - pct)}%`,
                    backgroundImage:
                      "repeating-linear-gradient(-45deg, var(--hairline-strong) 0px, var(--hairline-strong) 1.5px, transparent 1.5px, transparent 5px)",
                  }}
                  className="h-full opacity-75"
                />
              </div>
              <span className="whitespace-nowrap text-[12px] font-semibold tabular-nums text-[var(--ink)]">
                <span
                  data-testid={emitCompatTestIds ? "kpi-recoverable" : undefined}
                >
                  {freezeList ? <Money amount={recoverable} /> : "—"}
                </span>{" "}
                (
                <span data-testid={emitCompatTestIds ? "kpi-share" : undefined}>
                  {freezeList ? formatSharePercent(share) : "—"}
                </span>
                )
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {emitCompatTestIds && (
                <span className="sr-only">
                  <span data-testid="kpi-top-collector">{topCollectorId}</span>
                  <span data-testid="kpi-topology">
                    {graph
                      ? `${graph.nodes.length} accounts · ${graph.edges.length} transactions`
                      : ""}
                  </span>
                  <span data-testid="kpi-high-risk">{highRiskCount}</span>
                </span>
              )}
              {pendingApprovalsCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenFreeze}
                  className="inline-flex h-5 items-center gap-1 rounded-[var(--r-input)] bg-[var(--violet)] px-2 text-[11px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)]"
                >
                  <span>{pendingApprovalsCount} pending</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Expanded Golden Hour Money-Line Instrument */
          <div className="grid grid-cols-1 items-center gap-3 py-2.5 lg:grid-cols-[minmax(220px,280px)_minmax(0,1fr)_auto]">
            {/* Left: Case Name + Copyable ID + Collector */}
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] font-semibold text-[var(--ink)]">
                  {caseTitle}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                <HashChip
                  hash={caseMeta.case_id}
                  prefixChars={6}
                  suffixChars={4}
                  label="ID"
                />
                {graph?.top_collector && (
                  <span className="inline-flex items-center gap-1">
                    <span>Collector:</span>
                    {collectorInfo &&
                      collectorInfo.displayName !== collectorInfo.idTag ? (
                      <span className="font-medium text-[var(--ink)]">
                        {collectorInfo.displayName}
                      </span>
                    ) : null}
                    <code
                      data-testid={
                        emitCompatTestIds ? "kpi-top-collector" : undefined
                      }
                      className="rounded-[2px] bg-[var(--surface-subtle)] px-1 font-mono text-[11px] font-semibold text-[var(--ink)]"
                    >
                      {topCollectorId}
                    </code>
                  </span>
                )}
                <span
                  data-testid={emitCompatTestIds ? "kpi-topology" : undefined}
                  className="sr-only"
                >
                  {graph
                    ? `${graph.nodes.length} accounts · ${graph.edges.length} transactions`
                    : `${caseMeta.num_accounts} accounts · ${caseMeta.num_transactions} transactions`}
                </span>
                {emitCompatTestIds && (
                  <span data-testid="kpi-high-risk" className="sr-only">
                    {highRiskCount}
                  </span>
                )}
              </div>
            </div>

            {/* Centre: Horizontal Money Line (10:05 theft -> 16:30 off-ramp) */}
            <div className="min-w-0 lg:px-3">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
                <span className="text-[var(--ink)]">
                  <strong
                    data-testid={
                      emitCompatTestIds ? "kpi-recoverable" : undefined
                    }
                    className="font-semibold tabular-nums text-[var(--violet)]"
                  >
                    {freezeList ? <Money amount={recoverable} /> : "—"}
                  </strong>{" "}
                  still in bank accounts (
                  <span
                    data-testid={emitCompatTestIds ? "kpi-share" : undefined}
                    className="font-medium tabular-nums"
                  >
                    {freezeList ? formatSharePercent(share) : "—"}
                  </span>
                  )
                </span>
                <span className="text-[var(--ink-muted)]">
                  <Money
                    amount={exitedAmount}
                    className="font-medium text-[var(--ink)]"
                  />{" "}
                  already exited
                </span>
              </div>

              {/* Money Line Track */}
              <div className="relative">
                <div className="flex h-2.5 w-full overflow-hidden rounded-[2px] border border-[var(--hairline)] bg-[var(--surface-subtle)]">
                  <div
                    style={{
                      width: drawn ? `${pct}%` : "0%",
                      transition: reducedMotion
                        ? "none"
                        : "width 420ms var(--ease-out)",
                    }}
                    className="h-full bg-[var(--violet)] shrink-0"
                  />
                  <div
                    style={{
                      width: `${Math.max(0, 100 - pct)}%`,
                      backgroundImage:
                        "repeating-linear-gradient(-45deg, var(--hairline-strong) 0px, var(--hairline-strong) 1.5px, transparent 1.5px, transparent 6px)",
                    }}
                    className="h-full shrink-0 opacity-75"
                  />
                </div>

                {/* Stage Ticks & Plain Timestamps */}
                <div className="mt-1 grid grid-cols-4 text-[11px] text-[var(--ink-muted)]">
                  {stageMarkers.map((m, i) => (
                    <div
                      key={m.label}
                      className={
                        i === 0
                          ? "text-left"
                          : i === stageMarkers.length - 1
                            ? "text-right"
                            : "text-center"
                      }
                    >
                      <span className="tabular-nums text-[var(--ink)]">
                        {m.time}
                      </span>{" "}
                      <span className="hidden sm:inline">{m.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Pending Approvals & Primary Freeze CTA */}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onOpenFreeze}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 text-[12px] font-medium transition-colors ${pendingApprovalsCount > 0
                  ? "border-[var(--gate-rule)] bg-[var(--gate-tint)] text-[var(--gate-text)] hover:border-[var(--gate-text)]"
                  : "border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold tabular-nums">
                  {pendingApprovalsCount}
                </span>
                <span>
                  {pendingApprovalsCount === 1
                    ? "account unapproved"
                    : "accounts unapproved"}
                </span>
              </button>

              {pendingApprovalsCount > 0 && activeTab !== "freeze" && (
                <button
                  type="button"
                  onClick={onOpenFreeze}
                  className="inline-flex h-9 items-center justify-center rounded-[var(--r-input)] bg-[var(--violet)] px-3.5 text-[13px] font-medium text-[var(--on-violet)] transition-colors hover:bg-[var(--violet-hover)]"
                >
                  Open freeze requests
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};