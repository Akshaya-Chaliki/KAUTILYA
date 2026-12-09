import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/cn";

/**
 * Borderless tinted label. Meaning always comes from the words (and an icon where used),
 * never from colour alone. Use size="sm" (11px) for tags beside a name, e.g. FIR / PDF.
 */
export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-[var(--r-input)] font-medium leading-none whitespace-nowrap [&>svg]:h-3 [&>svg]:w-3 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-[var(--surface-subtle)] text-[var(--ink-muted)]",
        critical: "bg-[var(--critical-tint)] text-[var(--critical-text)]",
        high: "bg-[var(--high-tint)] text-[var(--high-text)]",
        medium: "bg-[var(--gate-tint)] text-[var(--gate-text)]",
        success: "bg-[var(--verified-tint)] text-[var(--verified-text)]",
        info: "bg-[var(--info-tint)] text-[var(--info-text)]",
        violet: "bg-[var(--violet-tint)] text-[var(--violet)]",
      },
      size: {
        sm: "h-[18px] px-1.5 text-[11px]",
        md: "h-5 px-2 text-[12px]",
      },
    },
    defaultVariants: {
      variant: "neutral",
      size: "md",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
  VariantProps<typeof badgeVariants> { }

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant,
  size,
  children,
  ...props
}) => (
  <span className={cn(badgeVariants({ variant, size }), className)} {...props}>
    {children}
  </span>
);