import React, { useEffect, useState } from "react";

interface GlassBackdropProps {
  paused?: boolean;
}

/**
 * Single fixed background layer shared across all pages:
 * 3 slow-drifting blurred gradient orbs (cyan 18%, indigo 14%, teal 10%).
 * Pauses automatically when tab is hidden, and disables in Performance Mode.
 */
export const GlassBackdrop: React.FC<GlassBackdropProps> = ({ paused = false }) => {
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const isPaused = paused || tabHidden;

  return (
    <div
      aria-hidden="true"
      data-testid="glass-orb-backdrop"
      className="k-orb-backdrop pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      <div className={`k-orb k-orb-1 ${isPaused ? "k-paused" : ""}`} />
      <div className={`k-orb k-orb-2 ${isPaused ? "k-paused" : ""}`} />
      <div className={`k-orb k-orb-3 ${isPaused ? "k-paused" : ""}`} />
    </div>
  );
};
