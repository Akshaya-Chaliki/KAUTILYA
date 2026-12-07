import React, { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import type { ReplayResponse, Role } from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";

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
    <section aria-label="Network growth timeline" className="space-y-6">
      <PageHeader
        eyebrow="Step 2 · Temporal Expansion"
        title="Network Timeline"
        description="Scrub chronologically through transaction timestamps to inspect when accounts and links entered the syndicate."
      />

      <div className="k-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <Clock className="w-4 h-4 text-[var(--link)]" />
            <span>Chronological Expansion Slider</span>
          </div>
          {firstStep && currentStep && (
            <div className="font-mono text-xs bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl px-3 py-1.5 text-[var(--text)] tabular-nums">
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
            className="kautilya-slider flex-1"
          />
          <span
            data-testid="timeline-counter"
            className="font-mono text-xs text-[var(--link)] font-bold tabular-nums shrink-0"
          >
            {clampedIdx} / {replay.total_steps} txns
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="k-tile p-3.5">
            <div className="text-[var(--text-secondary)]">Active Accounts</div>
            <div
              data-testid="timeline-active-accounts"
              className="text-xl font-bold font-mono text-[var(--text)] mt-0.5"
            >
              {activeAccounts.length}
            </div>
          </div>
          <div className="k-tile p-3.5">
            <div className="text-[var(--text-secondary)]">Visible Edges</div>
            <div className="text-xl font-bold font-mono text-[var(--link)] mt-0.5">
              {visibleSteps.length}
            </div>
          </div>
          <div className="k-tile p-3.5">
            <div className="text-[var(--text-secondary)]">Latest Channel</div>
            <div className="text-xl font-bold font-mono text-[var(--text)] mt-0.5">
              {currentStep?.channel ?? "—"}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 k-glass-solid p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)]">
            Active Entities ({activeAccounts.length})
          </h3>
          {activeAccounts.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              Move the slider above to inspect active syndicate accounts.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeAccounts.map((aid) => (
                <div
                  key={aid}
                  className="k-tile !p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <EntityLabel
                    accountId={aid}
                    role={role}
                    showSecondary={false}
                  />
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md bg-[var(--surface-muted)] text-[var(--text-secondary)] shrink-0">
                    {accountTypes[aid] ?? "unknown"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 k-glass-solid p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)]">
            Edges Appearing Up To Step {clampedIdx}
          </h3>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-[var(--text-secondary)] border-b border-[var(--border)] sticky top-0 bg-[var(--surface-muted)]">
                <tr>
                  <th className="py-2.5 pr-2">Txn</th>
                  <th className="py-2.5 pr-2">From → To</th>
                  <th className="py-2.5 pr-2 text-right">Amount</th>
                  <th className="py-2.5 pr-2">Channel</th>
                  <th className="py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visibleSteps.map((s) => (
                  <tr
                    key={s.txn_id}
                    className="text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  >
                    <td className="py-2 pr-2 font-mono font-semibold text-[var(--link)]">
                      {s.txn_id}
                    </td>
                    <td className="py-2 pr-2 font-mono text-[var(--text)]">
                      {maskAccountId(s.from_account, role)} →{" "}
                      {maskAccountId(s.to_account, role)}
                    </td>
                    <td className="py-2 pr-2 font-mono text-right font-semibold text-[var(--text)]">
                      {formatINR(s.amount)}
                    </td>
                    <td className="py-2 pr-2 font-mono">{s.channel}</td>
                    <td className="py-2 font-mono text-[var(--text-secondary)] whitespace-nowrap">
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
