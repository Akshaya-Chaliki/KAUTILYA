import React from "react";

interface GlassBackdropProps {
  paused?: boolean;
}

/**
 * Flat theme canvas driven by --bg token (Light or Dark).
 */
export const GlassBackdrop: React.FC<GlassBackdropProps> = () => (
  <div
    aria-hidden="true"
    data-testid="glass-orb-backdrop"
    className="pointer-events-none fixed inset-0 z-0 bg-[var(--bg)]"
  />
);
