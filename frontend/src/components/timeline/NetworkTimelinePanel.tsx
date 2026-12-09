import React, { useMemo } from "react";
import type { ReplayResponse, Role } from "../../api/types";
import { formatIstTimestamp } from "../../utils/entityDirectory";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";
import { TransferTable } from "../replay/TransferTable.tsx";
import { TransportBar } from "../replay/TransportBar.tsx";
import { useReplayPlayback } from "../replay/useReplayPlayback";

interface NetworkTimelinePanelProps {
  replay: ReplayResponse;
  accountTypes: Record<string, string>;
  role: Role;
}

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)]";

export const NetworkTimelinePanel: React.FC<NetworkTimelinePanelProps> = ({
  replay,
  accountTypes,
  role,
}) => {
  const playback = useReplayPlayback(replay.case_id, replay.total_steps, "last");
  const { currentStep, totalSteps } = playback;

  const visibleSteps = useMemo(
    () => replay.steps.slice(0, currentStep),
    [replay.steps, currentStep]
  );
  const first = visibleSteps[0] ?? null;
  const latest = visibleSteps[visibleSteps.length - 1] ?? null;
  const activeAccounts = latest?.active_accounts ?? [];

  return (
    <section aria-label="Network growth timeline" className="space-y-3">
      <PageHeader
        title="Network timeline"
        description="See when each account and link joined the network."
      />

      <TransportBar
        playback={playback}
        clock={latest ? formatIstTimestamp(latest.timestamp) : "No transfers"}
        sliderLabel="Network timeline slider"
        counterTestId="timeline-counter"
        counter={
          <>
            {currentStep} / {totalSteps} txns
          </>
        }
      />

      <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-1 text-[12px] tabular-nums text-[var(--text-secondary)]">
        <div className="flex gap-1.5">
          <dt>Active accounts</dt>
          <dd
            data-testid="timeline-active-accounts"
            className="font-semibold text-[var(--text)]"
          >
            {activeAccounts.length}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Visible links</dt>
          <dd className="font-semibold text-[var(--text)]">{visibleSteps.length}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Latest channel</dt>
          <dd className="font-semibold text-[var(--text)]">{latest?.channel ?? "—"}</dd>
        </div>
        {first && (
          <div className="flex gap-1.5">
            <dt>First transfer</dt>
            <dd className="font-semibold text-[var(--text)]">
              {formatIstTimestamp(first.timestamp)}
            </dd>
          </div>
        )}
      </dl>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className={`${PANEL} min-w-0 lg:col-span-3`}>
          <h3 className="border-b border-[var(--border)] px-3 py-2 text-[15px] font-semibold text-[var(--text)]">
            Active accounts
          </h3>
          {activeAccounts.length === 0 ? (
            <p className="px-3 py-6 text-[12px] text-[var(--text-secondary)]">
              This case has no transfers to show.
            </p>
          ) : (
            <ul className="max-h-[420px] divide-y divide-[var(--border)] overflow-auto">
              {activeAccounts.map((id) => (
                <li
                  key={id}
                  className="flex min-h-8 items-center justify-between gap-2 px-3 py-1 text-[13px]"
                >
                  <EntityLabel accountId={id} role={role} showSecondary={false} />
                  <span className="shrink-0 text-[12px] capitalize text-[var(--text-secondary)]">
                    {accountTypes[id] ?? "unknown"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`${PANEL} min-w-0 lg:col-span-9`}>
          <h3 className="border-b border-[var(--border)] px-3 py-2 text-[15px] font-semibold text-[var(--text)]">
            Links up to step {currentStep}
          </h3>
          <TransferTable
            label="Links in the network"
            steps={visibleSteps}
            currentStep={currentStep}
            role={role}
          />
        </div>
      </div>
    </section>
  );
};