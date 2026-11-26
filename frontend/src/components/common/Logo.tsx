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
      {/*
        Kautilya Logo — redrawn to match reference image.
        Geometry (100×100 canvas):
          Gauge arc: center (50,44), r=28, 200°→340°
          Shield: hexagonal, 6 vertices
          K: left vertical stroke + 2 diagonal arms + hexagonal hollow cutout
      */}

      {/* ── Speedometer arc: center(50,44) r=28, from 200° to 340° ── */}
      {/* 200°: (50+28·cos200°, 44+28·sin200°) = (23.7, 34.4) */}
      {/* 340°: (50+28·cos340°, 44+28·sin340°) = (76.3, 34.4) */}
      <path
        d="M 23.7 34.4 A 28 28 0 0 1 76.3 34.4"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-arc" : undefined}
      />

      {/* Tick marks at 200°, 235°, 270°, 305°, 340° — outer r=28, inner r=22 */}
      {/* 200°: outer(23.7,34.4) → inner(26.1,37.2) */}
      <line x1="23.7" y1="34.4" x2="26.1" y2="37.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={isAnimated ? "k-logo-tick" : undefined}/>
      {/* 235°: outer(33.9,21.1) → inner(36.8,25.0) */}
      <line x1="33.9" y1="21.1" x2="36.8" y2="25.0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={isAnimated ? "k-logo-tick" : undefined}/>
      {/* 270° (top): outer(50,16) → inner(50,22) */}
      <line x1="50" y1="16" x2="50" y2="22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className={isAnimated ? "k-logo-tick" : undefined}/>
      {/* 305°: outer(66.1,21.1) → inner(63.2,25.0) */}
      <line x1="66.1" y1="21.1" x2="63.2" y2="25.0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={isAnimated ? "k-logo-tick" : undefined}/>
      {/* 340°: outer(76.3,34.4) → inner(73.9,37.2) */}
      <line x1="76.3" y1="34.4" x2="73.9" y2="37.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={isAnimated ? "k-logo-tick" : undefined}/>

      {/* Needle pivot */}
      <circle cx="50" cy="44" r="2.4" fill="currentColor" className={isAnimated ? "k-logo-needle" : undefined}/>
      {/* Needle pointing at ~220° (between 200° and 235° ticks, upper-left)
          tip: (50+26·cos220°, 44+26·sin220°) ≈ (30.1, 27.3) */}
      <path
        d="M 50 44 L 30.1 27.3 L 51 43 Z"
        fill="currentColor"
        className={isAnimated ? "k-logo-needle" : undefined}
      />

      {/* ── Shield: hexagonal body, 6 vertices ── */}
      {/* TL(31,38) TR(69,38) MR(81,57) BR(69,80) B(50,93) BL(31,80) ML(19,57) */}
      <path
        d="M 31 38 L 69 38 L 81 57 L 69 80 L 50 93 L 31 80 L 19 57 Z"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinejoin="round"
        className={isAnimated ? "k-logo-stroke-shield" : undefined}
      />

      {/* ── K letterform ── */}
      {/* Left vertical bar */}
      <path
        d="M 31 38 V 80"
        stroke="currentColor"
        strokeWidth="6.0"
        strokeLinecap="butt"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />
      {/* Upper arm: from mid-left up to top-right of shield */}
      <path
        d="M 33 59 L 76 38"
        stroke="currentColor"
        strokeWidth="6.0"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />
      {/* Lower arm: from mid-left down to bottom-right of shield */}
      <path
        d="M 42 64 L 74 83"
        stroke="currentColor"
        strokeWidth="6.0"
        strokeLinecap="round"
        className={isAnimated ? "k-logo-stroke-k" : undefined}
      />

      {/* Hollow hexagonal cutout — the negative space that is the
          distinctive open shape in the right half of the K */}
      <path
        d="M 47 51 L 67 42 L 76 55 L 68 72 L 50 76 L 39 63 Z"
        fill="currentColor"
        fillOpacity="0"
        stroke="none"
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
