import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/cn";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral:
          "bg-[var(--raised)] text-[var(--text-secondary)] border-[var(--border)]",
        critical:
          "bg-[var(--critical-subtle)] text-[var(--critical)] border-[var(--critical-border)]",
        high:
          "bg-[var(--high-subtle)] text-[var(--high)] border-[var(--high-border)]",
        medium:
          "bg-[var(--medium-subtle)] text-[var(--medium)] border-[var(--medium-border)]",
        success:
          "bg-[var(--success-subtle)] text-[var(--success)] border-[var(--success-border)]",
        info:
          "bg-[var(--info-subtle)] text-[var(--info)] border-[var(--info-border)]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant,
  children,
  ...props
}) => (
  <span className={cn(badgeVariants({ variant }), className)} {...props}>
    {children}
  </span>
);
