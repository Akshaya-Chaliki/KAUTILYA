import React from "react";

export type LogoVariant = "mark" | "lockup" | "animated";
export type LogoSize = "xs" | "sm" | "md" | "lg" | "xl";

interface LogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  className?: string;
  showCaption?: boolean;
  tone?: "accent" | "inherit";
}

const ICON_SIZE: Record<LogoSize, string> = {
  xs: "w-5 h-5",
  sm: "w-7 h-7",
  md: "w-9 h-9",
  lg: "w-12 h-12",
  xl: "w-20 h-20",
};

const WORDMARK_SIZE: Record<LogoSize, string> = {
  xs: "text-xs",
  sm: "text-sm",
  md: "text-base",
  lg: "text-xl",
  xl: "text-3xl",
};

export const Logo: React.FC<LogoProps> = ({
  variant = "mark",
  size = "md",
  className = "",
  showCaption = true,
  tone = "accent",
}) => {
  const isAnimated = variant === "animated";
  const isLockup = variant === "lockup" || variant === "animated";
  const iconColor = tone === "accent" ? "text-[#22D3EE]" : "text-current";

  const svgMark = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`${ICON_SIZE[size]} shrink-0 ${iconColor}`}
    >
      <path
        d="M 22 29 A 29 29 0 0 1 78 29"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-arc" : undefined}
      />
      <line
        x1="29.5"
        y1="21"
        x2="32.5"
        y2="24"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-tick" : undefined}
      />
      <line
        x1="38.5"
        y1="14.5"
        x2="40"
        y2="18.2"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-tick" : undefined}
      />
      <line
        x1="50"
        y1="11.5"
        x2="50"
        y2="16"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-tick" : undefined}
      />
      <line
        x1="61.5"
        y1="14.5"
        x2="60"
        y2="18.2"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-tick" : undefined}
      />
      <line
        x1="70.5"
        y1="21"
        x2="67.5"
        y2="24"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-tick" : undefined}
      />
      <circle
        cx="50"
        cy="27.5"
        r="3"
        fill="currentColor"
        className={isAnimated ? "k-logo-needle" : undefined}
      />
      <path
        d="M 49.2 26.5 L 61.5 18.5 L 51 28.6 Z"
        fill="currentColor"
        className={isAnimated ? "k-logo-needle" : undefined}
      />
      <path
        d="M 35 32 L 18 39 V 59 C 18 74.5 32 86 50 92.5 C 68 86 82 74.5 82 59 V 39 L 65.5 32"
        stroke="currentColor"
        strokeWidth="6.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-shield" : undefined}
      />
      <path
        d="M 35 32 V 71"
        stroke="currentColor"
        strokeWidth="6.8"
        strokeLinecap="butt"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />
      <path
        d="M 36.5 55 L 66 32.5"
        stroke="currentColor"
        strokeWidth="6.8"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />
      <path
        d="M 49.5 55.5 L 68 74.5"
        stroke="currentColor"
        strokeWidth="6.8"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />
    </svg>
  );

  if (!isLockup) {
    return (
      <span
        data-testid="kautilya-logo"
        data-variant={variant}
        className={`inline-flex items-center justify-center ${className}`}
      >
        {svgMark}
      </span>
    );
  }

  return (
    <span
      data-testid="kautilya-logo"
      data-variant={variant}
      className={`inline-flex items-center gap-2.5 ${className}`}
    >
      {svgMark}
      <span className="flex flex-col leading-none">
        <span
          className={`font-bold tracking-[0.14em] text-current ${WORDMARK_SIZE[size]} ${
            isAnimated ? "k-wordmark-enter" : ""
          }`}
        >
          KAUTILYA
        </span>
        {showCaption && (
          <span
            className={`text-[11px] font-medium tracking-[0.18em] opacity-75 mt-1 ${
              isAnimated ? "k-tagline-enter" : ""
            }`}
          >
            WAR ROOM
          </span>
        )}
      </span>
    </span>
  );
};
