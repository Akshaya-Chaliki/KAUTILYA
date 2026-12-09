import React, { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import type { ReplayResponse, Role } from "../../api/types";
import {
  formatIstTimestamp,
  formatUtrRef,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { getVisibleSteps } from "../../utils/replay";
import { EntityLabel } from "../common/EntityLabel";
import { PageHeader } from "../common/SkeletonLoader";
import { Party, TABLE_HEAD, TransferTable } from "./TransferTable.tsx";
import { TransportBar } from "./TransportBar.tsx";
import { useReplayPlayback } from "./useReplayPlayback";
import "./replay.css";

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

const PANEL = "rounded-md border border-[var(--border)] bg-[var(--surface)]";

export const FundTrailReplay: React.FC<FundTrailReplayProps> = ({
  replay,
  accountTypes,
  role,
}) => {
  const playback = useReplayPlayback(replay.case_id, replay.total_steps);
  const { currentStep, totalSteps } = playback;

  const visibleSteps = useMemo(
    () => getVisibleSteps(replay.steps, currentStep),
    [replay.steps, currentStep]
  );
  const current = visibleSteps[visibleSteps.length - 1] ?? null;

  const balanceRows = useMemo(() => {
    if (!current) return [];
    return Object.keys(current.cumulative_balances)
      .sort()
      .map((accountId) => ({
        accountId,
        balance: current.cumulative_balances[accountId],
        type: accountTypes[accountId] ?? "unknown",
        change:
          accountId === current.to_account
            ? "Credited"
            : accountId === current.from_account
              ? "Debited"
              : null,
      }));
  }, [current, accountTypes]);

  const nodeCoords = useMemo(() => {
    const accounts = new Set<string>();
    for (const s of replay.steps) {
      accounts.add(s.from_account);
      accounts.add(s.to_account);
    }
    const lanes = new Map<number, string[]>();
    for (const id of Array.from(accounts).sort()) {
      const x = TIER_X[accountTypes[id] ?? "company"] ?? 420;
      lanes.set(x, [...(lanes.get(x) ?? []), id]);
    }
    const coords: Record<string, { x: number; y: number }> = {};
    lanes.forEach((ids, x) => {
      const startY = 120 - ((ids.length - 1) * 42) / 2;
      ids.forEach((id, i) => {
        coords[id] = { x, y: startY + i * 42 };
      });
    });
    return coords;
  }, [replay.steps, accountTypes]);

  return (
    <section aria-label="Fund trail replay" className="space-y-3">
      <PageHeader
        title="Fund-trail replay"
        description="Step through each transfer in order to see where the money was at any moment."
      />

      <TransportBar
        playback={playback}
        clock={current ? formatIstTimestamp(current.timestamp) : "No transfers"}
        sliderLabel="Transaction replay step slider"
        counterTestId="replay-step-counter"
        counter={
          <>
            Step {currentStep} / {totalSteps}
          </>
        }
      />

      <div className={PANEL}>
        <svg
          viewBox="0 0 840 240"
          className="h-60 w-full"
          aria-label="Live step-by-step transaction map"
        >
          {visibleSteps.map((s) => {
            const from = nodeCoords[s.from_account];
            const to = nodeCoords[s.to_account];
            if (!from || !to) return null;
            const isCurrent = s.step === currentStep;
            return (
              <line
                key={s.txn_id}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={isCurrent ? "var(--primary)" : "var(--text-secondary)"}
                strokeWidth={isCurrent ? 3 : 1}
                opacity={isCurrent ? 1 : 0.45}
              />
            );
          })}
          {Object.entries(nodeCoords).map(([id, pos]) => {
            const active = current?.active_accounts.includes(id) ?? false;
            const isReceiver = current?.to_account === id;
            const isSender = current?.from_account === id;
            const involved = isReceiver || isSender;
            return (
              <g key={id}>
                <title>{getEntityDisplay(id, role).displayName}</title>
                {/* Opaque base so edges never show through a tinted node. */}
                <rect x={pos.x - 44} y={pos.y - 13} width={88} height={26} rx={4} fill="var(--surface)" />
                <rect
                  x={pos.x - 44}
                  y={pos.y - 13}
                  width={88}
                  height={26}
                  rx={4}
                  fill={isReceiver ? "var(--selected)" : "var(--surface)"}
                  stroke={
                    involved
                      ? "var(--primary)"
                      : active
                        ? "var(--text-secondary)"
                        : "var(--border)"
                  }
                  strokeWidth={involved ? 2 : 1}
                />
                <text
                  x={pos.x}
                  y={pos.y + 4}
                  textAnchor="middle"
                  fill={active ? "var(--text)" : "var(--text-secondary)"}
                  fontSize={11}
                  fontWeight={involved ? 600 : 500}
                  className="font-mono"
                >
                  {maskAccountId(id, role).slice(0, 10)}
                </text>
              </g>
            );
          })}
        </svg>

        {current && (
          <div
            data-testid="replay-active-txn"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border)] bg-[var(--selected)] px-3 py-2 text-[13px] tabular-nums"
          >
            <Party accountId={current.from_account} role={role} />
            <ArrowRight className="h-4 w-4 text-[var(--link)]" aria-label="to" />
            <Party accountId={current.to_account} role={role} />
            <span className="text-[15px] font-semibold text-[var(--text)]">
              {formatINR(current.amount)}
            </span>
            <span className="text-[var(--text)]">{current.channel}</span>
            <span className="ml-auto font-mono text-[12px] text-[var(--text-secondary)]">
              {formatUtrRef(
                current.txn_id,
                current.channel,
                current.timestamp,
                current.from_account,
                role
              )}
            </span>
            <span className="sr-only">
              {formatIstTimestamp(current.timestamp)}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
        <div className={`${PANEL} min-w-0 xl:col-span-3`}>
          <h3 className="border-b border-[var(--border)] px-3 py-2 text-[15px] font-semibold text-[var(--text)]">
            Transfers so far ({visibleSteps.length} of {totalSteps})
          </h3>
          <TransferTable
            label="Transfers so far"
            steps={visibleSteps}
            currentStep={currentStep}
            role={role}
          />
        </div>

        <div className={`${PANEL} min-w-0 xl:col-span-2`}>
          <h3 className="border-b border-[var(--border)] px-3 py-2 text-[15px] font-semibold text-[var(--text)]">
            Balances at step {currentStep}
          </h3>
          <div
            tabIndex={0}
            role="region"
            aria-label="Account balances"
            className="max-h-[280px] overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className={TABLE_HEAD}>
                <tr className="h-8">
                  <th scope="col" className="px-3 font-medium">Account</th>
                  <th scope="col" className="px-3 font-medium">Role</th>
                  <th scope="col" className="px-3 text-right font-medium">Net balance</th>
                  <th scope="col" className="px-3 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {balanceRows.map((row) => (
                  <tr
                    // A new key on change restarts the highlight for that row only.
                    key={`${row.accountId}:${row.change ? currentStep : "idle"}`}
                    className={`h-8 ${row.change ? "k-row-changed" : ""}`}
                  >
                    <td className="px-3 py-1">
                      <EntityLabel accountId={row.accountId} role={role} />
                    </td>
                    <td className="px-3 capitalize text-[var(--text-secondary)]">
                      {row.type}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 text-right font-semibold ${row.balance > 0
                        ? "text-[var(--text)]"
                        : "text-[var(--text-secondary)]"
                        }`}
                    >
                      {formatINR(row.balance)}
                    </td>
                    <td className="px-3 text-right text-[12px] font-medium text-[var(--text)]">
                      {row.change ?? (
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