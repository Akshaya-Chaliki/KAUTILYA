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
import { EntityLabel } from "../common/EntityLabel";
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

  // Compute coordinates for the live SVG replay stage map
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
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
          Fund-Trail Replay
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Step chronologically through every ledger transfer to observe balances and links accumulating over time.
        </p>
      </div>

      {/* Controls + Visual Live Trail Map */}
      <div className="k-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-base font-bold text-[#F1F5F9]">
            Chronological Replay Map
          </div>

          <div
            className="flex items-center gap-2"
            role="group"
            aria-label="Replay speed"
          >
            <span className="text-xs text-[#94A3B8] mr-1">Speed:</span>
            {REPLAY_SPEEDS.map((spd: ReplaySpeed) => (
              <button
                key={spd}
                type="button"
                onClick={() => setState((s) => ({ ...s, speed: spd }))}
                aria-pressed={state.speed === spd}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono border transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE] ${
                  state.speed === spd
                    ? "bg-[#22D3EE]/15 border-[#22D3EE] text-[#22D3EE] font-semibold"
                    : "bg-[#0B0F17] border-[#263045] text-[#CBD5E1] hover:border-[#22D3EE]/40"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Live SVG Step Topology Preview */}
        <div className="rounded-xl bg-obsidian-950 border border-chrome-600/35 p-3">
          <svg
            viewBox="0 0 840 240"
            className="w-full h-44"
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
                  stroke={isCurrent ? "#FF1E42" : "#64748B"}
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
                    x={pos.x - 38}
                    y={pos.y - 13}
                    width={76}
                    height={26}
                    rx={6}
                    fill={
                      isCurrentReceiver
                        ? "#2A0B14"
                        : active
                          ? "#131720"
                          : "#090B10"
                    }
                    stroke={
                      isCurrentReceiver
                        ? "#FF1E42"
                        : isCurrentSender
                          ? "#E2E8F0"
                          : active
                            ? "#64748B"
                            : "#1E2430"
                    }
                    strokeWidth={isCurrentReceiver ? 2 : 1}
                  />
                  <text
                    x={pos.x}
                    y={pos.y + 4}
                    textAnchor="middle"
                    fill={active ? "#F8FAFC" : "#475569"}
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

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-obsidian-950 border border-chrome-600/30 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-crimson-600 to-crimson-400 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Transport & Step Slider */}
        <div className="flex flex-wrap items-center gap-3">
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
            className="p-2 rounded-lg bg-obsidian-950 border border-chrome-600/45 text-chrome-200 hover:bg-obsidian-800 focus:outline-none focus:ring-2 focus:ring-crimson-500"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setState((s) => stepBackward(s, replay.total_steps))}
            aria-label="Previous step"
            disabled={state.currentStep <= 1}
            className="p-2 rounded-lg bg-obsidian-950 border border-chrome-600/45 text-chrome-200 hover:bg-obsidian-800 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-crimson-500"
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

          <div className="flex-1 min-w-[220px] flex items-center gap-3 pl-2">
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
              className="text-xs font-mono text-[#22D3EE] shrink-0 tabular-nums"
            >
              Step {state.currentStep} / {replay.total_steps}
            </span>
          </div>
        </div>

        {/* Visual Active Hop Diagram */}
        {currentStepData && (() => {
          const fromInfo = getEntityDisplay(currentStepData.from_account, role);
          const toInfo = getEntityDisplay(currentStepData.to_account, role);
          return (
            <div
              data-testid="replay-active-txn"
              className="rounded-xl bg-[#0B0F17] border border-[#22D3EE]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-4 tabular-nums"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-[#1A2233] text-[#22D3EE]">
                  {formatUtrRef(
                    currentStepData.txn_id,
                    currentStepData.channel,
                    currentStepData.timestamp,
                    currentStepData.from_account,
                    role
                  )}
                </span>

                <div className="px-3 py-1.5 rounded-xl bg-[#121826] border border-white/[0.08] text-sm">
                  <span className="font-semibold text-[#F1F5F9]">
                    {fromInfo.displayName}
                  </span>{" "}
                  <code className="font-mono text-xs text-[#94A3B8]">
                    {fromInfo.idTag}
                  </code>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="w-6 border-t-2 border-dashed border-[#22D3EE]" />
                  <span className="px-2.5 py-1 rounded-lg bg-[#22D3EE]/15 text-[#22D3EE] font-bold">
                    {formatINR(currentStepData.amount)} ·{" "}
                    {currentStepData.channel}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#22D3EE]" />
                </div>

                <div className="px-3 py-1.5 rounded-xl bg-[#121826] border border-[#22D3EE]/40 text-sm">
                  <span className="font-semibold text-[#F1F5F9]">
                    {toInfo.displayName}
                  </span>{" "}
                  <code className="font-mono text-xs text-[#94A3B8]">
                    {toInfo.idTag}
                  </code>
                </div>
              </div>

              <span className="font-mono text-xs text-[#CBD5E1]">
                {formatIstTimestamp(currentStepData.timestamp)}
              </span>
            </div>
          );
        })()}
      </div>

      {/* Split View: Appearing Edges vs Cumulative Balances (glass-solid for dense readability) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="k-glass-solid p-6">
          <h3 className="text-base font-bold text-[#F1F5F9] mb-3">
            Visible Transfers ({visibleSteps.length} / {replay.total_steps})
          </h3>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[#94A3B8] border-b border-white/[0.06] sticky top-0 bg-[#121826]">
                <tr>
                  <th className="py-2.5 pr-2">UTR / Ref</th>
                  <th className="py-2.5 pr-2">From → To</th>
                  <th className="py-2.5 pr-2 text-right">Amount</th>
                  <th className="py-2.5 pr-2">Time (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {visibleSteps.map((s) => {
                  const isCurrent = s.step === state.currentStep;
                  const fInfo = getEntityDisplay(s.from_account, role);
                  const tInfo = getEntityDisplay(s.to_account, role);
                  return (
                    <tr
                      key={s.txn_id}
                      className={
                        isCurrent
                          ? "bg-[#22D3EE]/12 text-[#F1F5F9]"
                          : "text-[#CBD5E1]"
                      }
                    >
                      <td className="py-2.5 pr-2 font-mono text-xs text-[#94A3B8]">
                        <div>{s.txn_id}</div>
                        <div>{s.channel}</div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-[#F1F5F9]">
                          {fInfo.displayName} → {tInfo.displayName}
                        </div>
                        <div className="font-mono text-xs text-[#94A3B8]">
                          {fInfo.idTag} → {tInfo.idTag}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 font-mono text-right font-semibold text-[#F1F5F9]">
                        {formatINR(s.amount)}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-[#94A3B8] whitespace-nowrap">
                        {formatIstTimestamp(s.timestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="k-glass-solid p-6">
          <h3 className="text-base font-bold text-[#E8EEF7] mb-3">
            Cumulative Account Balances at Step {state.currentStep}
          </h3>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-[13px] text-left tabular-nums">
              <thead className="text-xs font-semibold text-[#94A3B8] border-b border-white/[0.06] sticky top-0 bg-[#121826]">
                <tr>
                  <th className="py-2.5 pr-2">Account</th>
                  <th className="py-2.5 pr-2">Role</th>
                  <th className="py-2.5 pr-2 text-right">Net Balance</th>
                  <th className="py-2.5 text-right">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {balanceRows.map((row) => (
                  <tr
                    key={row.accountId}
                    className={
                      row.isReceiver
                        ? "bg-[#22D3EE]/[0.08]"
                        : row.isSender
                          ? "bg-[#1A2233]/60"
                          : ""
                    }
                  >
                    <td className="py-2.5 pr-2">
                      <EntityLabel accountId={row.accountId} role={role} />
                    </td>
                    <td className="py-2.5 pr-2 capitalize text-[#94A3B8]">
                      {row.type}
                    </td>
                    <td
                      className={`py-2.5 pr-2 font-mono text-right font-semibold ${
                        row.balance > 0
                          ? "text-[#F1F5F9]"
                          : "text-[#94A3B8]"
                      }`}
                    >
                      {formatINR(row.balance)}
                    </td>
                    <td className="py-2.5 text-right text-xs font-medium">
                      {row.isReceiver ? (
                        <span className="text-[#22D3EE]">Credited</span>
                      ) : row.isSender ? (
                        <span className="text-[#CBD5E1]">Debited</span>
                      ) : (
                        <span className="text-[#64748B]">—</span>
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
