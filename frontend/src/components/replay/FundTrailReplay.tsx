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
    <section aria-label="Fund trail replay" className="space-y-5">
      {/* Controls + Visual Live Trail Map */}
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-chrome-100">
              Chronological Fund-Trail Replay
            </h2>
            <p className="text-xs text-chrome-400">
              Watch each transaction hop illuminate sequentially with
              server-verified integer-rupee balances.
            </p>
          </div>

          <div
            className="flex items-center gap-1.5"
            role="group"
            aria-label="Replay speed"
          >
            <span className="text-xs text-chrome-400 mr-1">Speed:</span>
            {REPLAY_SPEEDS.map((spd: ReplaySpeed) => (
              <button
                key={spd}
                type="button"
                onClick={() => setState((s) => ({ ...s, speed: spd }))}
                aria-pressed={state.speed === spd}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                  state.speed === spd
                    ? "bg-crimson-500/20 border-crimson-500 text-crimson-300 font-semibold"
                    : "bg-obsidian-950 border-chrome-600/45 text-chrome-300 hover:bg-obsidian-800"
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
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-crimson-500 hover:bg-crimson-400 text-white font-semibold text-sm shadow-laser focus:outline-none focus:ring-2 focus:ring-crimson-400"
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
            className="p-2 rounded-lg bg-obsidian-950 border border-chrome-600/45 text-chrome-200 hover:bg-obsidian-800 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-crimson-500"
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
              className="w-full accent-crimson-500 cursor-pointer"
            />
            <span
              data-testid="replay-step-counter"
              className="text-xs font-mono text-crimson-300 shrink-0 tabular-nums"
            >
              Step {state.currentStep} / {replay.total_steps}
            </span>
          </div>
        </div>

        {/* Visual Active Hop Diagram */}
        {currentStepData && (
          <div
            data-testid="replay-active-txn"
            className="rounded-xl bg-obsidian-950 border border-crimson-500/50 px-4 py-3 flex flex-wrap items-center justify-between gap-4 shadow-laser tabular-nums"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-mono font-bold px-2 py-1 rounded bg-crimson-500/20 text-crimson-300 border border-crimson-500/50">
                {currentStepData.txn_id}
              </span>

              <div className="px-3 py-1 rounded-lg bg-obsidian-900 border border-chrome-600/50 font-mono text-sm font-bold text-chrome-100">
                {maskAccountId(currentStepData.from_account, role)}
              </div>

              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="w-8 border-t-2 border-dashed border-crimson-500" />
                <span className="px-2 py-0.5 rounded bg-crimson-500/15 border border-crimson-500/45 text-white font-bold">
                  {formatINR(currentStepData.amount)} · {currentStepData.channel}
                </span>
                <ArrowRight className="w-4 h-4 text-crimson-400" />
              </div>

              <div className="px-3 py-1 rounded-lg bg-obsidian-900 border border-crimson-500/60 font-mono text-sm font-bold text-white">
                {maskAccountId(currentStepData.to_account, role)}
              </div>
            </div>

            <span className="font-mono text-xs text-chrome-300">
              {currentStepData.timestamp}
            </span>
          </div>
        )}
      </div>

      {/* Split View: Appearing Edges vs Cumulative Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5">
          <h3 className="text-sm font-bold text-chrome-100 mb-3">
            Visible Transaction Edges ({visibleSteps.length} / {replay.total_steps})
          </h3>
          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-chrome-400 border-b border-chrome-600/40 sticky top-0 bg-obsidian-900">
                <tr>
                  <th className="py-2 pr-2">Txn</th>
                  <th className="py-2 pr-2">From → To</th>
                  <th className="py-2 pr-2">Amount</th>
                  <th className="py-2 pr-2">Channel</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {visibleSteps.map((s) => {
                  const isCurrent = s.step === state.currentStep;
                  return (
                    <tr
                      key={s.txn_id}
                      className={
                        isCurrent
                          ? "bg-crimson-500/15 text-white"
                          : "text-chrome-300"
                      }
                    >
                      <td className="py-2 pr-2 font-mono font-semibold">
                        {s.txn_id}
                      </td>
                      <td className="py-2 pr-2 font-mono">
                        {maskAccountId(s.from_account, role)} →{" "}
                        {maskAccountId(s.to_account, role)}
                      </td>
                      <td className="py-2 pr-2 font-mono text-chrome-100">
                        {formatINR(s.amount)}
                      </td>
                      <td className="py-2 pr-2 font-mono">{s.channel}</td>
                      <td className="py-2 font-mono text-chrome-400">
                        {s.timestamp.slice(11, 19)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl obsidian-glass border border-chrome-600/45 p-5">
          <h3 className="text-sm font-bold text-chrome-100 mb-3">
            Cumulative Account Balances at Step {state.currentStep}
          </h3>
          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-chrome-400 border-b border-chrome-600/40 sticky top-0 bg-obsidian-900">
                <tr>
                  <th className="py-2 pr-2">Account</th>
                  <th className="py-2 pr-2">Role</th>
                  <th className="py-2 pr-2 text-right">Net Balance</th>
                  <th className="py-2 text-right">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {balanceRows.map((row) => (
                  <tr
                    key={row.accountId}
                    className={
                      row.isReceiver
                        ? "bg-crimson-500/10"
                        : row.isSender
                          ? "bg-chrome-500/10"
                          : ""
                    }
                  >
                    <td className="py-2 pr-2 font-mono font-semibold text-chrome-100">
                      {maskAccountId(row.accountId, role)}
                    </td>
                    <td className="py-2 pr-2 capitalize text-chrome-400">
                      {row.type}
                    </td>
                    <td
                      className={`py-2 pr-2 font-mono text-right font-semibold ${
                        row.balance > 0
                          ? "text-chrome-100"
                          : row.balance < 0
                            ? "text-chrome-400"
                            : "text-chrome-500"
                      }`}
                    >
                      {formatINR(row.balance)}
                    </td>
                    <td className="py-2 text-right font-mono text-[11px]">
                      {row.isReceiver ? (
                        <span className="text-crimson-400 font-semibold">
                          CREDITED
                        </span>
                      ) : row.isSender ? (
                        <span className="text-chrome-200">DEBITED</span>
                      ) : (
                        <span className="text-chrome-500">—</span>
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
