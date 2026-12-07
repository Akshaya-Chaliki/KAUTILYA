import React from "react";
import { cn } from "../../lib/cn";

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  raised?: boolean;
  padded?: boolean;
}

export const Panel = React.forwardRef<HTMLDivElement, PanelProps>(
  ({ className, raised = false, padded = true, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        raised ? "glass-strong rounded-[16px]" : "glass",
        padded && "p-5 md:p-6",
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
    className={cn("flex items-start justify-between gap-4 mb-4", className)}
    {...props}
  />
);

export const PanelTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  className,
  ...props
}) => (
  <h3
    className={cn(
      "text-[16px] font-semibold text-[var(--text-primary)] leading-snug",
      className
    )}
    {...props}
  />
);

export const PanelDescription: React.FC<
  React.HTMLAttributes<HTMLParagraphElement>
> = ({ className, ...props }) => (
  <p
    className={cn("text-[13px] text-[var(--text-secondary)] mt-0.5", className)}
    {...props}
  />
);
