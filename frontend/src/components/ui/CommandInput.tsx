import React from "react";
import { Terminal } from "lucide-react";
import { cn } from "../../lib/cn";
import { Badge } from "./Badge";

export interface CommandInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  agentLabel?: string;
  action?: React.ReactNode;
  containerClassName?: string;
}

export const CommandInput = React.forwardRef<HTMLInputElement, CommandInputProps>(
  ({ agentLabel, action, containerClassName, className, ...props }, ref) => (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-subtle)] transition-colors",
        containerClassName
      )}
    >
      <Terminal className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
      {agentLabel && (
        <Badge variant="info" className="shrink-0">
          {agentLabel}
        </Badge>
      )}
      <input
        ref={ref}
        className={cn(
          "!border-0 !bg-transparent !shadow-none !ring-0 flex-1 min-w-0 py-1 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none",
          className
        )}
        {...props}
      />
      {action}
    </div>
  )
);
CommandInput.displayName = "CommandInput";
