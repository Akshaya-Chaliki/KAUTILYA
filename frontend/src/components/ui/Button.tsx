import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";

/**
 * Sizes follow the density tokens: sm 28px, md 32px (default), lg 36px (page-level primary action),
 * icon 32px square. Radius is the input radius (4px), not a pill.
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap rounded-[var(--r-input)] border transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--surface)] disabled:pointer-events-none disabled:opacity-45 select-none",
  {
    variants: {
      variant: {
        primary: "btn-glass-primary",
        secondary:
          "bg-[var(--surface)] text-[var(--text)] border-[var(--border-control)] hover:bg-[var(--surface-muted)]",
        ghost:
          "bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
        danger:
          "bg-[var(--critical-soft)] text-[var(--critical-text)] border-[var(--critical-border)] hover:bg-[var(--critical-text)] hover:text-[var(--on-primary)] hover:border-[var(--critical-text)]",
      },
      size: {
        sm: "h-7 px-2.5 text-[12px] leading-none",
        md: "h-8 px-3 text-[13px] leading-none",
        lg: "h-9 px-4 text-[13px] leading-none",
        icon: "h-8 w-8 p-0 text-[13px] leading-none",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading = false, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading && (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.5} aria-hidden="true" />
      )}
      {children}
    </button>
  )
);

Button.displayName = "Button";