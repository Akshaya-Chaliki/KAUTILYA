import { useEffect, useState } from "react";

export const PERF_MODE_STORAGE_KEY = "kautilya_perf_mode";

export function isInitialPerfMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const demoParam = params.get("DEMO_MODE") ?? params.get("perf");
  if (demoParam === "perf" || demoParam === "1") return true;

  const globalDemo = (window as unknown as { DEMO_MODE?: string | boolean })
    .DEMO_MODE;
  if (globalDemo === "perf") return true;

  try {
    return window.localStorage?.getItem(PERF_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function applyPerformanceClass(enabled: boolean): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("k-perf-mode", enabled);
}

/**
 * Manages persisted Glassmorphism Performance Mode and automatically drops
 * backdrop-filter + orb animation if frame rate stays below ~30fps.
 */
export function usePerformanceMode(): {
  performanceMode: boolean;
  autoTriggered: boolean;
  setPerformanceMode: (next: boolean) => void;
  togglePerformanceMode: () => void;
} {
  const [performanceMode, setPerformanceModeState] =
    useState<boolean>(isInitialPerfMode);
  const [autoTriggered, setAutoTriggered] = useState(false);

  const setPerformanceMode = (next: boolean) => {
    setPerformanceModeState(next);
    setAutoTriggered(false);
    applyPerformanceClass(next);
    try {
      window.localStorage?.setItem(PERF_MODE_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage failures in restricted browsers
    }
  };

  useEffect(() => {
    applyPerformanceClass(performanceMode);
  }, [performanceMode]);

  useEffect(() => {
    const isTest =
      (import.meta as unknown as { env?: Record<string, string> }).env?.MODE ===
        "test" ||
      (typeof navigator !== "undefined" && navigator.webdriver === true);
    if (isTest || performanceMode || typeof window === "undefined") return;

    let frames = 0;
    let lastCheck = performance.now();
    let lowFpsStreak = 0;
    let rafId = 0;
    let active = true;

    const sample = (now: number) => {
      if (!active) return;
      if (!document.hidden) {
        frames += 1;
        const elapsed = now - lastCheck;
        if (elapsed >= 1500) {
          const fps = (frames * 1000) / elapsed;
          frames = 0;
          lastCheck = now;
          // Ignore single sync spikes (elapsed > 2600ms) so initial canvas/graph mounts don't false-trigger
          if (elapsed < 2600 && fps < 24) {
            lowFpsStreak += 1;
            if (lowFpsStreak >= 3) {
              setPerformanceModeState(true);
              setAutoTriggered(true);
              applyPerformanceClass(true);
              return;
            }
          } else {
            lowFpsStreak = 0;
          }
        }
      } else {
        frames = 0;
        lastCheck = now;
      }
      rafId = window.requestAnimationFrame(sample);
    };

    rafId = window.requestAnimationFrame(sample);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [performanceMode]);

  return {
    performanceMode,
    autoTriggered,
    setPerformanceMode,
    togglePerformanceMode: () => setPerformanceMode(!performanceMode),
  };
}
