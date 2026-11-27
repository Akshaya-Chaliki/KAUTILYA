import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  GitFork,
  Lock,
  RotateCcw,
  ShieldBan,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "../common/Logo";

interface HeroPageProps {
  onEnterLogin: () => void;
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

const CAPABILITY_PILLARS = [
  {
    icon: GitFork,
    title: "Multi-Hop Fund Tracing",
    desc: "Map victim inflows across mule layers, shell entities, and VASP off-ramps with deterministic SHAP risk explanations.",
  },
  {
    icon: ShieldBan,
    title: "Golden-Hour Freeze Gate",
    desc: "Prioritize accounts by recoverable impact, model delay leakage, and require supervisor approval before any freeze.",
  },
  {
    icon: ShieldCheck,
    title: "Tamper-Evident Custody",
    desc: "Verify SHA-256 hash chains, Merkle evidence packs, exact fraction refunds, and offline PKCS#7 signed A4 PDFs.",
  },
];

export const HeroPage: React.FC<HeroPageProps> = ({ onEnterLogin }) => {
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
    void vid.play().catch(() => {});
  };

  return (
    <div
      data-testid="hero-page"
      className="relative min-h-screen w-full overflow-x-hidden bg-[#060A12] text-[#F1F5F9] flex flex-col justify-between"
    >
      {/* Tactical grid + radial spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(58% 50% at 50% 40%, rgba(34, 211, 238, 0.11) 0%, rgba(15, 23, 42, 0.08) 45%, rgba(6, 10, 18, 0) 78%)",
            "linear-gradient(rgba(148, 163, 184, 0.035) 1px, transparent 1px)",
            "linear-gradient(90deg, rgba(148, 163, 184, 0.035) 1px, transparent 1px)",
          ].join(", "),
          backgroundSize: "100% 100%, 44px 44px, 44px 44px",
        }}
      />

      <header className="relative z-20 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4">
        <Logo variant="lockup" size="sm" />

        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#0F1624]/90 border border-white/[0.1] px-3.5 py-1.5 text-xs text-[#B6C4D8] backdrop-blur-md">
            <Lock className="w-3.5 h-3.5 text-[#10B981]" />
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

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-4 gap-5 max-w-[1160px] w-full mx-auto">
        {/* Immediate Brand Value Proposition above Showcase */}
        <div className="text-center space-y-2 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#22D3EE]">
            Offline Cyber-Financial Forensics Workbench
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F1F5F9]">
            Follow the Money in the Golden Hour
          </h1>
          <p className="text-sm text-[#B6C4D8] leading-relaxed">
            Trace mule layering networks, rank bank freezes, compute exact victim refunds, and sign tamper-evident PDFs offline.
          </p>
        </div>

        {/* Seamless Video / Static Emblem Showcase */}
        <div className="relative w-full max-w-[740px] aspect-[16/9] flex items-center justify-center rounded-2xl overflow-hidden bg-[#060A12]">
          {reducedMotion || videoFailed ? (
            <div
              data-testid="hero-static-fallback"
              className="flex flex-col items-center justify-center text-center space-y-4 p-6 sm:p-10 k-page-enter"
            >
              <div className="p-5 rounded-3xl bg-[#0F1624]/80 border border-[#22D3EE]/25 shadow-[0_0_50px_-14px_rgba(34,211,238,0.45)]">
                <Logo variant="animated" size="xl" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9]">
                Kautilya War Room
              </div>
            </div>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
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
                    "radial-gradient(ellipse 76% 74% at 50% 48%, #000 54%, transparent 94%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 76% 74% at 50% 48%, #000 54%, transparent 94%)",
                }}
              />
            </div>
          )}

          {!reducedMotion && !videoFailed && videoEnded && (
            <button
              type="button"
              onClick={handleReplay}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-[#0F1624]/90 border border-white/[0.12] px-3.5 py-1.5 text-xs text-[#CBD5E1] hover:text-[#22D3EE] hover:border-[#22D3EE]/50 backdrop-blur-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Replay intro</span>
            </button>
          )}
        </div>

        {/* Primary CTA + Trust Chips */}
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#B6C4D8]">
            <span className="rounded-full bg-[#0F1624]/90 border border-white/[0.08] px-3.5 py-1">
              Golden-Hour Fund Freeze
            </span>
            <span className="rounded-full bg-[#0F1624]/90 border border-white/[0.08] px-3.5 py-1">
              Tamper-Evident SHA-256 Chain
            </span>
            <span className="rounded-full bg-[#0F1624]/90 border border-white/[0.08] px-3.5 py-1">
              Offline TOTP Authentication
            </span>
          </div>

          <button
            type="button"
            data-testid="hero-enter-btn"
            onClick={onEnterLogin}
            className="k-btn-primary !h-12 px-7 text-sm"
          >
            <span>Enter War Room</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Real Capability Pillars */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full pt-2">
          {CAPABILITY_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="k-glass-2 p-4 sm:p-5 text-left space-y-2 hover:border-[#22D3EE]/35 transition-colors"
              >
                <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#22D3EE]/12 border border-[#22D3EE]/30 text-[#22D3EE]">
                  <Icon className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-[#F1F5F9]">
                  {pillar.title}
                </h2>
                <p className="text-xs text-[#8A9BB3] leading-relaxed">
                  {pillar.desc}
                </p>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="relative z-20 w-full max-w-[1360px] mx-auto px-4 sm:px-6 pb-6 pt-3 text-center">
        <p className="text-xs text-[#8A9BB3]">
          Offline · Air-gapped · Synthetic demo data
        </p>
      </footer>
    </div>
  );
};
