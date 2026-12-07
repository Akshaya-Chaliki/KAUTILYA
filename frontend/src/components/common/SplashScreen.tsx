import React, { useEffect, useRef } from "react";
import { Logo } from "./Logo";

export const SPLASH_SESSION_KEY = "kautilya_splash_seen";

export function shouldSkipSplash(): boolean {
  if (typeof window === "undefined") return true;
  const params = new URLSearchParams(window.location.search);
  if (params.get("nosplash") === "1") return true;
  if ((window as unknown as { DEMO_MODE?: boolean }).DEMO_MODE) return true;
  const envDemo = (import.meta as unknown as { env?: Record<string, string> })
    .env?.VITE_DEMO_MODE;
  if (envDemo === "1" || envDemo === "true") return true;
  if (window.sessionStorage?.getItem(SPLASH_SESSION_KEY) === "1") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  return false;
}

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const dismissedRef = useRef(false);

  const dismiss = React.useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    try {
      window.sessionStorage?.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // Ignore storage errors in locked-down privacy contexts
    }
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const timer = window.setTimeout(dismiss, 1700);
    const onKey = () => dismiss();
    window.addEventListener("keydown", onKey, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [dismiss]);

  return (
    <div
      data-testid="splash-screen"
      onClick={dismiss}
      role="button"
      tabIndex={0}
      aria-label="Kautilya loading splash screen, click or press any key to skip"
      className="fixed inset-0 z-50 bg-[var(--canvas)] text-[var(--text)] flex flex-col items-center justify-center p-6 cursor-pointer select-none"
    >
      <div className="flex flex-col items-center gap-6">
        <Logo variant="animated" size="xl" />

        <div className="w-60 h-0.5 rounded-full bg-[var(--border)] overflow-hidden">
          <div className="h-full w-full bg-[var(--primary)] k-splash-bar" />
        </div>

        <p className="text-xs text-[var(--text-secondary)] k-tagline-enter">
          Follow the money · Click or press any key to continue
        </p>
      </div>
    </div>
  );
};
