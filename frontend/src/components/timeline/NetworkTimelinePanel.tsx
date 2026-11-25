import React, { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import type { ReplayResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";

interface NetworkTimelinePanelProps {
  replay: ReplayResponse;
  accountTypes: Record<string, string>;
  role: Role;
}

export const NetworkTimelinePanel: React.FC<NetworkTimelinePanelProps> = ({
  replay,
  accountTypes,
  role,
}) => {
  const [sliderIdx, setSliderIdx] = useState<number>(replay.total_steps);

  const clampedIdx = Math.max(
    replay.total_steps > 0 ? 1 : 0,
    Math.min(replay.total_steps, sliderIdx)
  );

  const visibleSteps = useMemo(
    () => replay.steps.slice(0, clampedIdx),
    [replay.steps, clampedIdx]
  );

  const currentStep =
    visibleSteps.length > 0 ? visibleSteps[visibleSteps.length - 1] : null;
  const firstStep = visibleSteps.length > 0 ? visibleSteps[0] : null;
  const activeAccounts = currentStep?.active_accounts ?? [];

  return (
    <section aria-label="Network growth timeline" className="space-y-5">
      <div className="rounded-2xl chrome-card border border-chrome-600/45 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-crimson-400">
              <Clock className="w-4 h-4" />
              <span>Network Timeline — Accounts & Edges Over Time</span>
            </div>
            <p className="text-xs text-chrome-400 mt-1">
              Scrub through transaction timestamps to inspect which accounts and
              links entered the network up to that point.
            </p>
          </div>
          {firstStep && currentStep && (
            <div className="font-mono text-xs bg-obsidian-950 border border-chrome-600/45 rounded-lg px-3 py-1.5 text-chrome-200 tabular-nums">
              {firstStep.timestamp} → {currentStep.timestamp}
            </div>
          )}
        </div>

        <div className="flex items-center gap-4">
          <input
            type="range"
            aria-label="Network timeline slider"
            min={replay.total_steps > 0 ? 1 : 0}
            max={replay.total_steps}
            value={clampedIdx}
            onChange={(e) => setSliderIdx(Number(e.target.value))}
            className="flex-1 accent-crimson-500 cursor-pointer"
          />
          <span
            data-testid="timeline-counter"
            className="font-mono text-xs text-crimson-300 font-bold tabular-nums"
          >
            {clampedIdx} / {replay.total_steps} txns
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3">
            <div className="text-chrome-400">Active Accounts</div>
            <div
              data-testid="timeline-active-accounts"
              className="text-xl font-black font-mono text-white mt-0.5"
            >
              {activeAccounts.length}
            </div>
          </div>
          <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3">
            <div className="text-chrome-400">Visible Edges</div>
            <div className="text-xl font-black font-mono text-crimson-400 mt-0.5">
              {visibleSteps.length}
            </div>
          </div>
          <div className="rounded-xl bg-obsidian-950 border border-chrome-600/40 p-3">
            <div className="text-chrome-400">Latest Channel</div>
            <div className="text-xl font-black font-mono text-chrome-100 mt-0.5">
              {currentStep?.channel ?? "—"}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
          <h3 className="text-sm font-bold text-chrome-100">
            Active Entities ({activeAccounts.length})
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {activeAccounts.map((aid) => (
              <div
                key={aid}
                className="rounded-lg bg-obsidian-950 border border-chrome-600/40 px-3 py-2 flex items-center justify-between text-xs"
              >
                <span className="font-mono font-bold text-chrome-100">
                  {maskAccountId(aid, role)}
                </span>
                <span className="text-[10px] uppercase text-chrome-400">
                  {accountTypes[aid] ?? "unknown"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl obsidian-glass border border-chrome-600/45 p-5 space-y-3">
          <h3 className="text-sm font-bold text-chrome-100">
            Edges Appearing Up To Step {clampedIdx}
          </h3>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-chrome-400 border-b border-chrome-600/40 sticky top-0 bg-obsidian-900">
                <tr>
                  <th className="py-2 pr-2">Txn</th>
                  <th className="py-2 pr-2">From → To</th>
                  <th className="py-2 pr-2">Amount</th>
                  <th className="py-2 pr-2">Channel</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {visibleSteps.map((s) => (
                  <tr key={s.txn_id} className="text-chrome-300">
                    <td className="py-2 pr-2 font-mono font-semibold text-crimson-300">
                      {s.txn_id}
                    </td>
                    <td className="py-2 pr-2 font-mono text-chrome-100">
                      {maskAccountId(s.from_account, role)} →{" "}
                      {maskAccountId(s.to_account, role)}
                    </td>
                    <td className="py-2 pr-2 font-mono text-white">
                      {formatINR(s.amount)}
                    </td>
                    <td className="py-2 pr-2 font-mono">{s.channel}</td>
                    <td className="py-2 font-mono text-chrome-400">
                      {s.timestamp}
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
