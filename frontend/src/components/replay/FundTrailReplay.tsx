import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import type { ReplayResponse, Role } from "../../api/types";
import {
  formatIstTimestamp,
  formatUtrRef,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import {
  advanceReplayStep,
  clampStep,
  createInitialReplayState,
  getReplayIntervalMs,
  getVisibleSteps,
  REPLAY_SPEEDS,
  stepBackward,
  togglePlay,
  type ReplaySpeed,
  type ReplayState,
} from "../../utils/replay";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";

interface FundTrailReplayProps {
  replay: ReplayResponse;
  accountTypes: Record<string, string>;
  role: Role;
}

const TIER_X: Record<string, number> = {
  victim: 70,
  mule: 245,
  company: 420,
  control: 595,
  offramp: 770,
};

export const FundTrailReplay: React.FC<FundTrailReplayProps> = ({
  replay,
  accountTypes,
  role,
}) => {
  const [state, setState] = useState<ReplayState>(() =>
    createInitialReplayState(replay.total_steps)
  );

  useEffect(() => {
    setState(createInitialReplayState(replay.total_steps));
  }, [replay.case_id, replay.total_steps]);

  useEffect(() => {
    if (!state.isPlaying) return;
    const ms = getReplayIntervalMs(state.speed);
    const id = window.setInterval(() => {
      setState((prev) => advanceReplayStep(prev, replay.total_steps));
    }, ms);
    return () => window.clearInterval(id);
  }, [state.isPlaying, state.speed, replay.total_steps]);

  const visibleSteps = useMemo(
    () => getVisibleSteps(replay.steps, state.currentStep),
    [replay.steps, state.currentStep]
  );

  const currentStepData =
    visibleSteps.length > 0 ? visibleSteps[visibleSteps.length - 1] : null;

  const balanceRows = useMemo(() => {
    if (!currentStepData) return [];
    return Object.keys(currentStepData.cumulative_balances)
      .sort()
      .map((aid) => ({
        accountId: aid,
        balance: currentStepData.cumulative_balances[aid],
        type: accountTypes[aid] ?? "unknown",
        isReceiver: aid === currentStepData.to_account,
        isSender: aid === currentStepData.from_account,
      }));
  }, [currentStepData, accountTypes]);

  const replayNodeCoords = useMemo(() => {
    const accounts = new Set<string>();
    for (const s of replay.steps) {
      accounts.add(s.from_account);
      accounts.add(s.to_account);
    }
    const buckets = new Map<number, string[]>();
    for (const aid of Array.from(accounts).sort()) {
      const t = accountTypes[aid] ?? "company";
      const x = TIER_X[t] ?? 420;
      const list = buckets.get(x) ?? [];
      list.push(aid);
      buckets.set(x, list);
    }
    const coords: Record<string, { x: number; y: number }> = {};
    for (const [x, list] of buckets.entries()) {
      const spacing = 42;
      const startY = 120 - ((list.length - 1) * spacing) / 2;
      list.forEach((aid, idx) => {
        coords[aid] = { x, y: startY + idx * spacing };
      });
    }
    return coords;
  }, [replay.steps, accountTypes]);

  const progressPct =
    replay.total_steps > 0
      ? Math.round((state.currentStep / replay.total_steps) * 100)
      : 0;

  return (
    <section aria-label="Fund trail replay" className="space-y-6">
      <PageHeader
        eyebrow="Step 2 · Chronological Ledger Playback"
        title="Fund-Trail Replay"
        description="Step chronologically through every ledger transfer to observe balances and links accumulating over time."
      />

      {/* Controls + Visual Live Trail Map */}
      <div className="k-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-base font-bold text-[var(--text)]">
            Chronological Replay Map
          </div>

          <div
            className="flex items-center gap-2"
            role="group"
            aria-label="Replay speed"
          >
            <span className="text-xs text-[var(--text-secondary)] mr-1">Speed:</span>
            {REPLAY_SPEEDS.map((spd: ReplaySpeed) => (
              <button
                key={spd}
                type="button"
                onClick={() => setState((s) => ({ ...s, speed: spd }))}
                aria-pressed={state.speed === spd}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
                  state.speed === spd
                    ? "bg-[var(--selected)] border-[var(--primary)] text-[var(--link)] font-semibold"
                    : "bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)]"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Live SVG Step Topology Preview */}
        <div className="rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] p-3">
          <svg
            viewBox="0 0 840 240"
            className="w-full h-44 sm:h-48"
            aria-label="Live step-by-step transaction map"
          >
            {visibleSteps.map((s) => {
              const p1 = replayNodeCoords[s.from_account];
              const p2 = replayNodeCoords[s.to_account];
              if (!p1 || !p2) return null;
              const isCurrent = s.step === state.currentStep;
              return (
                <line
                  key={s.txn_id}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isCurrent ? "var(--primary)" : "#475569"}
                  strokeWidth={isCurrent ? 3 : 1.5}
                  strokeDasharray={isCurrent ? "6 4" : undefined}
                  opacity={isCurrent ? 1 : 0.65}
                />
              );
            })}
            {Object.entries(replayNodeCoords).map(([aid, pos]) => {
              const active =
                currentStepData?.active_accounts.includes(aid) ?? false;
              const isCurrentReceiver = currentStepData?.to_account === aid;
              const isCurrentSender = currentStepData?.from_account === aid;
              return (
                <g key={aid}>
                  <rect
                    x={pos.x - 40}
                    y={pos.y - 13}
                    width={80}
                    height={26}
                    rx={7}
                    fill={
                      isCurrentReceiver
                        ? "#0C2432"
                        : active
                          ? "#111827"
                          : "var(--canvas)"
                    }
                    stroke={
                      isCurrentReceiver
                        ? "var(--primary)"
                        : isCurrentSender
                          ? "#E2E8F0"
                          : active
                            ? "#64748B"
                            : "#1E293B"
                    }
                    strokeWidth={isCurrentReceiver ? 2 : 1}
                  />
                  <text
                    x={pos.x}
                    y={pos.y + 4}
                    textAnchor="middle"
                    fill={active ? "#F1F5F9" : "#64748B"}
                    fontSize={10}
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                  >
                    {maskAccountId(aid, role).slice(0, 10)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Cyan Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-[var(--surface-muted)] border border-[var(--border)] overflow-hidden">
          <div
            className="h-full from-[var(--primary)] to-[var(--primary)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Transport & Step Slider */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() =>
              setState((s) => ({
                ...s,
                currentStep: replay.total_steps > 0 ? 1 : 0,
                isPlaying: false,
              }))
            }
            aria-label="Reset replay to step 1"
            className="k-btn-secondary !w-10 !px-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setState((s) => stepBackward(s, replay.total_steps))}
            aria-label="Previous step"
            disabled={state.currentStep <= 1}
            className="k-btn-secondary !w-10 !px-0"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setState((s) => togglePlay(s, replay.total_steps))}
            aria-label={state.isPlaying ? "Pause replay" : "Play replay"}
            className="k-btn-primary px-4"
          >
            {state.isPlaying ? (
              <>
                <Pause className="w-4 h-4" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setState((s) => ({
                ...s,
                isPlaying: false,
                currentStep: clampStep(s.currentStep + 1, replay.total_steps),
              }))
            }
            aria-label="Next step"
            disabled={state.currentStep >= replay.total_steps}
            className="k-btn-secondary !w-10 !px-0"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="flex-1 min-w-[200px] flex items-center gap-3 pl-1">
            <input
              type="range"
              aria-label="Transaction replay step slider"
              min={replay.total_steps > 0 ? 1 : 0}
              max={replay.total_steps}
              value={state.currentStep}
              onChange={(e) =>
                setState((s) => ({
                  ...s,
                  isPlaying: false,
                  currentStep: clampStep(
                    Number(e.target.value),
                    replay.total_steps
                  ),
                }))
              }
              className="kautilya-slider flex-1"
            />
            <span
              data-testid="replay-step-counter"
              className="text-xs font-mono font-semibold text-[var(--link)] shrink-0 tabular-nums"
            >
              Step {state.currentStep} / {replay.total_steps}
            </span>
          </div>
        </div>

        {/* Visual Active Hop Diagram */}
        {currentStepData &&
          (() => {
            const fromInfo = getEntityDisplay(
              currentStepData.from_account,
              role
            );
            const toInfo = getEntityDisplay(currentStepData.to_account, role);
            return (
              <div
                data-testid="replay-active-txn"
                className="rounded-xl bg-[var(--surface-muted)] border border-[var(--primary)] px-4 py-3 flex flex-wrap items-center justify-between gap-4 tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-[var(--surface-muted)] text-[var(--link)]">
                    {formatUtrRef(
                      currentStepData.txn_id,
                      currentStepData.channel,
                      currentStepData.timestamp,
                      currentStepData.from_account,
                      role
                    )}
                  </span>

                  <div className="px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm">
                    <span className="font-semibold text-[var(--text)]">
                      {fromInfo.displayName}
                    </span>{" "}
                    <code className="font-mono text-xs text-[var(--text-secondary)]">
                      {fromInfo.idTag}
                    </code>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="hidden sm:inline-block w-6 border-t-2 border-dashed border-[var(--primary)]" />
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--selected)] text-[var(--link)] font-bold">
                      {formatINR(currentStepData.amount)} ·{" "}
                      {currentStepData.channel}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[var(--link)]" />
                  </div>

                  <div className="px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--primary)] text-sm">
                    <span className="font-semibold text-[var(--text)]">
                      {toInfo.displayName}
                    </span>{" "}
                    <code className="font-mono text-xs text-[var(--text-secondary)]">
                      {toInfo.idTag}
                    </code>
                  </div>
                </div>

                <span className="font-mono text-xs text-[var(--text)]">
                  {formatIstTimestamp(currentStepData.timestamp)}
                </span>
              </div>
            );
          })()}
      </div>

      {/* Split View: Appearing Edges vs Cumulative Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="k-glass-solid p-5 sm:p-6">
          <h3 className="text-base font-bold text-[var(--text)] mb-3">
            Visible Transfers ({visibleSteps.length} / {replay.total_steps})
          </h3>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)] sticky top-0 bg-[var(--surface-muted)]">
                <tr>
                  <th className="py-2.5 pr-2">UTR / Ref</th>
                  <th className="py-2.5 pr-2">From → To</th>
                  <th className="py-2.5 pr-2 text-right">Amount</th>
                  <th className="py-2.5 pr-2">Time (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visibleSteps.map((s) => {
                  const isCurrent = s.step === state.currentStep;
                  const fInfo = getEntityDisplay(s.from_account, role);
                  const tInfo = getEntityDisplay(s.to_account, role);
                  return (
                    <tr
                      key={s.txn_id}
                      className={
                        isCurrent
                          ? "bg-[var(--selected)] text-[var(--text)]"
                          : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                      }
                    >
                      <td className="py-2.5 pr-2 font-mono text-xs text-[var(--text-secondary)]">
                        <div>{s.txn_id}</div>
                        <div>{s.channel}</div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-[var(--text)]">
                          {fInfo.displayName} → {tInfo.displayName}
                        </div>
                        <div className="font-mono text-xs text-[var(--text-secondary)]">
                          {fInfo.idTag} → {tInfo.idTag}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 font-mono text-right font-semibold text-[var(--text)]">
                        {formatINR(s.amount)}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {formatIstTimestamp(s.timestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="k-glass-solid p-5 sm:p-6">
          <h3 className="text-base font-bold text-[var(--text)] mb-3">
            Cumulative Account Balances at Step {state.currentStep}
          </h3>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)] sticky top-0 bg-[var(--surface-muted)]">
                <tr>
                  <th className="py-2.5 pr-2">Account</th>
                  <th className="py-2.5 pr-2">Role</th>
                  <th className="py-2.5 pr-2 text-right">Net Balance</th>
                  <th className="py-2.5 text-right">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {balanceRows.map((row) => (
                  <tr
                    key={row.accountId}
                    className={
                      row.isReceiver
                        ? "bg-[var(--primary)]/[0.08]"
                        : row.isSender
                          ? "bg-[var(--surface-muted)]"
                          : "hover:bg-[var(--surface-muted)]"
                    }
                  >
                    <td className="py-2.5 pr-2">
                      <EntityLabel accountId={row.accountId} role={role} />
                    </td>
                    <td className="py-2.5 pr-2 capitalize text-[var(--text-secondary)]">
                      {row.type}
                    </td>
                    <td
                      className={`py-2.5 pr-2 font-mono text-right font-semibold ${
                        row.balance > 0
                          ? "text-[var(--text)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {formatINR(row.balance)}
                    </td>
                    <td className="py-2.5 text-right text-xs font-medium">
                      {row.isReceiver ? (
                        <span className="text-[var(--link)]">Credited</span>
                      ) : row.isSender ? (
                        <span className="text-[var(--text)]">Debited</span>
                      ) : (
                        <span className="text-[var(--text-secondary)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
