import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Play, RotateCcw, ShieldCheck } from "lucide-react";
import type { OperatorSession } from "./LoginPage";
import { Logo } from "../common/Logo";

interface HeroPageProps {
  onEnterLogin: () => void;
  onQuickDemo: (session: OperatorSession) => void;
}

export function shouldSkipHero(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("nosplash") === "1" || params.get("view") === "login") {
    return true;
  }
  if ((window as unknown as { DEMO_MODE?: boolean }).DEMO_MODE) return true;
  return false;
}

export const HeroPage: React.FC<HeroPageProps> = ({
  onEnterLogin,
  onQuickDemo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoEnded, setVideoEnded] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function"
    ) {
      setReducedMotion(
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }
  }, []);

  const handleReplay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setVideoEnded(false);
    vid.currentTime = 0;
    void vid.play().catch(() => {
      // Ignore autoplay promise rejections in restricted contexts
    });
  };

  const handleLaunchSupervisorDemo = () => {
    onQuickDemo({
      operatorName: "SP. Arjun Verma",
      badgeId: "SUP-IN-01",
      role: "supervisor",
      loggedInAt: new Date().toISOString(),
    });
  };

  return (
    <div
      data-testid="hero-page"
      className="relative min-h-screen w-full overflow-hidden bg-[#0A111D] text-[#F1F5F9] flex flex-col justify-between"
    >
      {/* Architectural Blueprint Background & Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(60% 55% at 50% 44%, rgba(34, 211, 238, 0.12) 0%, rgba(14, 80, 255, 0.05) 42%, rgba(10, 17, 29, 0) 76%)",
            "linear-gradient(rgba(34, 211, 238, 0.03) 1px, transparent 1px)",
            "linear-gradient(90deg, rgba(34, 211, 238, 0.03) 1px, transparent 1px)",
          ].join(", "),
          backgroundSize: "100% 100%, 48px 48px, 48px 48px",
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-20 w-full max-w-[1440px] mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <Logo variant="lockup" size="sm" />

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#121826]/85 border border-white/[0.08] px-3 py-1.5 text-xs text-[#94A3B8] backdrop-blur-md">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Air-Gapped · Offline Cyber-Fraud Desk</span>
          </span>
          <button
            type="button"
            onClick={onEnterLogin}
            className="k-btn-secondary !h-9 px-4 text-xs"
          >
            Sign in
          </button>
        </div>
      </header>

      {/* Centerpiece Video Hero Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-2">
        <div className="relative w-full max-w-[960px] aspect-video flex items-center justify-center">
          {reducedMotion || videoFailed ? (
            <div
              data-testid="hero-static-fallback"
              className="flex flex-col items-center justify-center text-center space-y-5 p-8"
            >
              <Logo variant="animated" size="xl" />
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-[0.26em] text-[#94A3B8]">
                  The AI Investigator Copilot
                </p>
                <h1 className="text-5xl sm:text-6xl font-serif tracking-tight text-[#F1F5F9]">
                  Kautilya
                </h1>
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              data-testid="hero-video"
              src="/hero-kautilya.mp4"
              poster="/og-image.png"
              autoPlay
              muted
              playsInline
              onEnded={() => setVideoEnded(true)}
              onError={() => setVideoFailed(true)}
              className="w-full h-full object-contain select-none"
              style={{
                maskImage:
                  "radial-gradient(ellipse 84% 82% at 50% 48%, #000 62%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 84% 82% at 50% 48%, #000 62%, transparent 100%)",
              }}
            />
          )}

          {!reducedMotion && !videoFailed && videoEnded && (
            <button
              type="button"
              onClick={handleReplay}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-[#121826]/80 border border-white/[0.1] px-3 py-1.5 text-xs text-[#CBD5E1] hover:text-[#22D3EE] hover:border-[#22D3EE]/50 backdrop-blur-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Replay intro</span>
            </button>
          )}
        </div>
      </main>

      {/* Bottom Action Dock */}
      <footer className="relative z-20 w-full max-w-[1440px] mx-auto px-6 pb-8 pt-2 flex flex-col items-center gap-4 text-center">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#94A3B8]">
          <span className="rounded-full bg-[#121826]/80 border border-white/[0.06] px-3 py-1">
            Golden-Hour Fund Freeze
          </span>
          <span className="rounded-full bg-[#121826]/80 border border-white/[0.06] px-3 py-1">
            Tamper-Evident SHA-256 Chain
          </span>
          <span className="rounded-full bg-[#121826]/80 border border-white/[0.06] px-3 py-1">
            Deterministic Graph Copilot
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-testid="hero-enter-btn"
            onClick={onEnterLogin}
            className="k-btn-primary h-11 px-6 text-sm"
          >
            <span>Enter War Room</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="hero-quick-demo-btn"
            onClick={handleLaunchSupervisorDemo}
            className="k-btn-secondary h-11 px-5 text-sm"
          >
            <Play className="w-4 h-4 text-[#22D3EE]" />
            <span>Quick Demo (Supervisor)</span>
          </button>
        </div>

        <p className="text-xs text-[#64748B]">
          Offline · Air-gapped · Synthetic demo data
        </p>
      </footer>
    </div>
  );
};
