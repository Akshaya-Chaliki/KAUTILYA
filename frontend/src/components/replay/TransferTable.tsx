import React, { useEffect, useRef } from "react";
import type { ReplayResponse, Role } from "../../api/types";
import { formatIstTimestamp, getEntityDisplay } from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";

type Step = ReplayResponse["steps"][number];

export const Party: React.FC<{ accountId: string; role: Role }> = ({
    accountId,
    role,
}) => {
    const { displayName, idTag } = getEntityDisplay(accountId, role);
    return (
        <span className="whitespace-nowrap">
            <span className="font-medium text-[var(--text)]">{displayName}</span>{" "}
            <code className="font-mono text-[11px] text-[var(--text-secondary)]">
                {idTag}
            </code>
        </span>
    );
};

export const TABLE_HEAD =
    "sticky top-0 bg-[var(--surface)] text-[12px] text-[var(--text-secondary)] shadow-[0_1px_0_var(--border)]";

interface TransferTableProps {
    label: string;
    steps: Step[];
    currentStep: number;
    role: Role;
}

export const TransferTable: React.FC<TransferTableProps> = ({
    label,
    steps,
    currentStep,
    role,
}) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    // The newest transfer is the last row, so keep it in view.
    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [steps.length]);

    return (
        <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label={label}
            className="max-h-[280px] overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
            <table className="w-full text-left text-[13px] tabular-nums">
                <thead className={TABLE_HEAD}>
                    <tr className="h-8">
                        <th scope="col" className="px-3 font-medium">Txn</th>
                        <th scope="col" className="px-3 font-medium">From → to</th>
                        <th scope="col" className="px-3 text-right font-medium">Amount</th>
                        <th scope="col" className="px-3 font-medium">Channel</th>
                        <th scope="col" className="px-3 font-medium">Incident time</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                    {steps.map((s) => {
                        const isCurrent = s.step === currentStep;
                        return (
                            <tr
                                key={s.txn_id}
                                aria-current={isCurrent ? "step" : undefined}
                                className={`h-8 ${isCurrent ? "bg-[var(--selected)]" : ""}`}
                            >
                                <td className="px-3 font-mono text-[12px] text-[var(--text-secondary)]">
                                    {s.txn_id}
                                </td>
                                <td className="px-3 py-1">
                                    <Party accountId={s.from_account} role={role} />
                                    <span className="text-[var(--text-secondary)]"> → </span>
                                    <Party accountId={s.to_account} role={role} />
                                </td>
                                <td className="whitespace-nowrap px-3 text-right font-semibold text-[var(--text)]">
                                    {formatINR(s.amount)}
                                </td>
                                <td className="px-3 text-[var(--text)]">{s.channel}</td>
                                <td className="whitespace-nowrap px-3 text-[var(--text-secondary)]">
                                    {formatIstTimestamp(s.timestamp)}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};