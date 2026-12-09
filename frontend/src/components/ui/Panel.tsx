import React from "react";
import { cn } from "../../lib/cn";

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Slightly darker solid surface for a secondary region. Still flat: no shadow, no blur. */
  raised?: boolean;
  padded?: boolean;
}

/** Solid panel: 6px radius, hairline border, no shadow. Do not nest a Panel inside a Panel. */
export const Panel = React.forwardRef<HTMLDivElement, PanelProps>(
  ({ className, raised = false, padded = true, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-[var(--r-panel)] border border-[var(--hairline)]",
        raised ? "bg-[var(--surface-subtle)]" : "bg-[var(--surface)]",
        padded && "p-4",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
);
Panel.displayName = "Panel";

export const PanelHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    className={cn("mb-3 flex items-start justify-between gap-4", className)}
    {...props}
  />
);

export const PanelTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  className,
  ...props
}) => (
  <h3
    className={cn(
      "text-[15px] font-semibold leading-[22px] text-[var(--text-primary)]",
      className
    )}
    {...props}
  />
);

export const PanelDescription: React.FC<
  React.HTMLAttributes<HTMLParagraphElement>
> = ({ className, ...props }) => (
  <p
    className={cn("mt-0.5 text-[13px] leading-5 text-[var(--text-secondary)]", className)}
    {...props}
  />
);