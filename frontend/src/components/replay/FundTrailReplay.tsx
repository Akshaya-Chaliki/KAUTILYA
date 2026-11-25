import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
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

  return (
    <section aria-label="Fund trail replay" className="space-y-5">
      {/* Controls */}
      <div className="rounded-xl bg-navy-900/80 border border-navy-700/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              Chronological Fund-Trail Replay
            </h2>
            <p className="text-xs text-slate-400">
              Step through transactions in time order; cumulative balances are
              precomputed in integer rupees by the backend API.
            </p>
          </div>

          {/* Speed Control */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Replay speed">
            <span className="text-xs text-slate-400 mr-1">Speed:</span>
            {REPLAY_SPEEDS.map((spd: ReplaySpeed) => (
              <button
                key={spd}
                type="button"
                onClick={() => setState((s) => ({ ...s, speed: spd }))}
                aria-pressed={state.speed === spd}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                  state.speed === spd
                    ? "bg-teal-500/20 border-teal-500 text-teal-300 font-semibold"
                    : "bg-navy-950 border-navy-700 text-slate-300 hover:bg-navy-800"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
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
            className="p-2 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setState((s) => stepBackward(s, replay.total_steps))}
            aria-label="Previous step"
            disabled={state.currentStep <= 1}
            className="p-2 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setState((s) => togglePlay(s, replay.total_steps))}
            aria-label={state.isPlaying ? "Pause replay" : "Play replay"}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-500 hover:bg-teal-400 text-navy-950 font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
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
            className="p-2 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-500"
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
                  currentStep: clampStep(Number(e.target.value), replay.total_steps),
                }))
              }
              className="w-full accent-teal-500 cursor-pointer"
            />
            <span
              data-testid="replay-step-counter"
              className="text-xs font-mono text-teal-400 shrink-0"
            >
              Step {state.currentStep} / {replay.total_steps}
            </span>
          </div>
        </div>

        {/* Current Active Transaction Callout */}
        {currentStepData && (
          <div
            data-testid="replay-active-txn"
            className="rounded-lg bg-teal-500/10 border border-teal-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-teal-400">
                {currentStepData.txn_id}
              </span>
              <span className="font-mono text-white font-semibold">
                {maskAccountId(currentStepData.from_account, role)}
              </span>
              <span className="text-slate-400">→</span>
              <span className="font-mono text-gold-400 font-semibold">
                {maskAccountId(currentStepData.to_account, role)}
              </span>
              <span className="font-mono font-bold text-white ml-2">
                {formatINR(currentStepData.amount)}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-navy-950 border border-navy-700 text-slate-300 font-mono">
                {currentStepData.channel}
              </span>
            </div>
            <span className="font-mono text-xs text-slate-300">
              {currentStepData.timestamp}
            </span>
          </div>
        )}
      </div>

      {/* Split View: Appearing Edges vs Cumulative Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Appearing Edges */}
        <div className="rounded-xl bg-navy-900/80 border border-navy-700/80 p-5">
          <h3 className="text-sm font-bold text-white mb-3">
            Visible Transaction Edges ({visibleSteps.length} / {replay.total_steps})
          </h3>
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-navy-700 sticky top-0 bg-navy-900">
                <tr>
                  <th className="py-2 pr-2">Txn</th>
                  <th className="py-2 pr-2">From → To</th>
                  <th className="py-2 pr-2">Amount</th>
                  <th className="py-2 pr-2">Channel</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800">
                {visibleSteps.map((s) => {
                  const isCurrent = s.step === state.currentStep;
                  return (
                    <tr
                      key={s.txn_id}
                      className={isCurrent ? "bg-teal-500/15 text-white" : "text-slate-300"}
                    >
                      <td className="py-2 pr-2 font-mono font-semibold">
                        {s.txn_id}
                      </td>
                      <td className="py-2 pr-2 font-mono">
                        {maskAccountId(s.from_account, role)} →{" "}
                        {maskAccountId(s.to_account, role)}
                      </td>
                      <td className="py-2 pr-2 font-mono text-gold-400">
                        {formatINR(s.amount)}
                      </td>
                      <td className="py-2 pr-2 font-mono">{s.channel}</td>
                      <td className="py-2 font-mono text-slate-400">
                        {s.timestamp.slice(11, 19)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cumulative Balances */}
        <div className="rounded-xl bg-navy-900/80 border border-navy-700/80 p-5">
          <h3 className="text-sm font-bold text-white mb-3">
            Cumulative Account Balances at Step {state.currentStep}
          </h3>
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-navy-700 sticky top-0 bg-navy-900">
                <tr>
                  <th className="py-2 pr-2">Account</th>
                  <th className="py-2 pr-2">Role</th>
                  <th className="py-2 pr-2 text-right">Net Balance</th>
                  <th className="py-2 text-right">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800">
                {balanceRows.map((row) => (
                  <tr
                    key={row.accountId}
                    className={
                      row.isReceiver
                        ? "bg-teal-500/10"
                        : row.isSender
                          ? "bg-amber-500/10"
                          : ""
                    }
                  >
                    <td className="py-2 pr-2 font-mono font-semibold text-white">
                      {maskAccountId(row.accountId, role)}
                    </td>
                    <td className="py-2 pr-2 capitalize text-slate-400">
                      {row.type}
                    </td>
                    <td
                      className={`py-2 pr-2 font-mono text-right font-semibold ${
                        row.balance > 0
                          ? "text-gold-400"
                          : row.balance < 0
                            ? "text-sky-300"
                            : "text-slate-400"
                      }`}
                    >
                      {formatINR(row.balance)}
                    </td>
                    <td className="py-2 text-right font-mono text-[11px]">
                      {row.isReceiver ? (
                        <span className="text-teal-400">CREDITED</span>
                      ) : row.isSender ? (
                        <span className="text-amber-300">DEBITED</span>
                      ) : (
                        <span className="text-slate-500">—</span>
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
