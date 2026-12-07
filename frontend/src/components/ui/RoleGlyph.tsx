import React from "react";
import { cn } from "../../lib/cn";

export type NodeRoleType =
  | "victim"
  | "mule"
  | "shell"
  | "collector"
  | "offramp";

export interface RoleGlyphProps {
  role: NodeRoleType | string;
  className?: string;
  color?: string;
}

export const RoleGlyph: React.FC<RoleGlyphProps> = ({
  role,
  className,
  color = "currentColor",
}) => {
  const normalized = role.toLowerCase();

  if (normalized === "victim") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className={cn("h-4 w-4 shrink-0", className)}
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="5.5" stroke={color} strokeWidth="1.5" />
      </svg>
    );
  }

  if (normalized === "mule") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className={cn("h-4 w-4 shrink-0", className)}
        aria-hidden="true"
      >
        <path
          d="M8 2L14 8L8 14L2 8L8 2Z"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (normalized === "shell" || normalized === "shell_company") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className={cn("h-4 w-4 shrink-0", className)}
        aria-hidden="true"
      >
        <path
          d="M8 1.75L13.5 4.9V11.1L8 14.25L2.5 11.1V4.9L8 1.75Z"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (normalized === "collector") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className={cn("h-4 w-4 shrink-0", className)}
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="12"
          height="12"
          rx="2.5"
          stroke={color}
          strokeWidth="1.5"
        />
        <rect
          x="4.5"
          y="4.5"
          width="7"
          height="7"
          rx="1.2"
          stroke={color}
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  // off-ramp: open-ended arrow node
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      className={cn("h-4 w-4 shrink-0", className)}
      aria-hidden="true"
    >
      <path
        d="M2.5 8H13M9.5 4L13.5 8L9.5 12"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
