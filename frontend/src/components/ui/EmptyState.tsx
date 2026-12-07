import React from "react";
import { Inbox } from "lucide-react";
import { cn } from "../../lib/cn";
import { Panel } from "./Panel";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  icon,
  className,
}) => (
  <Panel className={cn("flex flex-col items-center text-center py-12 px-6", className)}>
    <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--raised)] text-[var(--text-secondary)]">
      {icon ?? <Inbox className="h-4 w-4" strokeWidth={1.5} />}
    </div>
    <h4 className="mt-4 text-[16px] font-semibold text-[var(--text-primary)]">
      {title}
    </h4>
    <p className="mt-1.5 max-w-md text-[13px] text-[var(--text-secondary)]">
      {description}
    </p>
    {action && <div className="mt-5">{action}</div>}
  </Panel>
);
