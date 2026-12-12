import React, { useCallback, useEffect, useRef } from "react";
import {
  ArrowRight,
  FolderUp,
  GitFork,
  Lock,
  ShieldBan,
  ShieldCheck,
} from "lucide-react";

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

const NS = "http://www.w3.org/2000/svg";
const DUR = 6;
const NODES: [number, number][] = [
  [590, 342],
  [712, 529],
  [863, 435],
  [955, 619],
  [1112, 529],
  [1287, 806],
];
const LOCK_D =
  "M1140 720 L1185 695 L1185 600 Q1195 535 1287 532 Q1380 535 1392 600 L1392 695 L1440 722 L1440 895 L1287 975 L1140 895 Z";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Intake",
    detail: "Parse CSVs, PDFs & FIRs with flagged review for missing fields.",
    icon: FolderUp,
  },
  {
    step: "02",
    title: "Trace",
    detail: "Map multi-hop mule layers and explainable risk scores.",
    icon: GitFork,
  },
  {
    step: "03",
    title: "Freeze & approve",
    detail: "Dual-control Maker–Checker freeze holds & victim refund shares.",
    icon: ShieldBan,
  },
  {
    step: "04",
    title: "Evidence",
    detail: "SHA-256 custody ledger & PKCS#7 signed dossier export.",
    icon: ShieldCheck,
  },
] as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
const setOp = (el: SVGElement | null, v: number) => {
  if (el) el.setAttribute("opacity", String(clamp01(v)));
};

export const HeroPage: React.FC<HeroPageProps> = ({ onEnterLogin }) => {
  const mgRef = useRef<SVGGElement | null>(null);
  const pulseRef = useRef<SVGCircleElement | null>(null);
  const sparkRef = useRef<SVGCircleElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const renderFnRef = useRef<((t: number) => void) | null>(null);
  const frozenRef = useRef(false);
  const startRef = useRef<number | null>(null);

  const cancelAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const play = useCallback(() => {
    cancelAnim();
    startRef.current = null;
    frozenRef.current = false;

    const loop = (now: number) => {
      if (frozenRef.current) return;
      if (startRef.current === null) startRef.current = now;
      const t = Math.min(DUR, (now - startRef.current) / 1000);
      renderFnRef.current?.(t);
      if (t < DUR) rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }, [cancelAnim]);

  useEffect(() => {
    const mg = mgRef.current;
    if (!mg) return;

    mg.replaceChildren();

    const makeEl = (
      tag: string,
      attrs: Record<string, string | number>,
      parent: SVGElement = mg
    ) => {
      const e = document.createElementNS(NS, tag);
      for (const k of Object.keys(attrs)) {
        e.setAttribute(k, String(attrs[k]));
      }
      parent.appendChild(e);
      return e;
    };

    const map = makeEl("g", {});
    makeEl(
      "rect",
      { x: 380, y: 180, width: 1160, height: 880, fill: "#fff", filter: "url(#soft)" },
      map
    );
    makeEl(
      "polyline",
      {
        points: NODES.map((p) => p.join(",")).join(" "),
        fill: "none",
        stroke: "#000",
        "stroke-width": 22,
      },
      map
    );
    NODES.slice(0, 5).forEach(([x, y]) =>
      makeEl("circle", { cx: x, cy: y, r: 42, fill: "#000" }, map)
    );
    makeEl("path", { d: LOCK_D, fill: "#000" }, map);
    [
      [660, 90],
      [822, 86],
      [1022, 86],
      [1170, 92],
    ].forEach(([x, w]) =>
      makeEl("rect", { x, y: 938, width: w, height: 215, fill: "#000" }, map)
    );

    const flag = makeEl("rect", { x: 960, y: 60, width: 0, height: 310, fill: "#fff" });
    const lines = NODES.slice(1).map((q, i) => {
      const p = NODES[i];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return {
        p,
        q,
        len,
        e: makeEl("line", {
          x1: p[0],
          y1: p[1],
          x2: q[0],
          y2: q[1],
          stroke: "#fff",
          "stroke-width": 46,
          "stroke-dasharray": len,
          "stroke-dashoffset": len,
        }),
      };
    });
    const dots = NODES.slice(0, 5).map(([x, y]) =>
      makeEl("circle", { cx: x, cy: y, r: 0, fill: "#fff" })
    );
    const lock = makeEl("path", {
      d: LOCK_D,
      fill: "#fff",
      stroke: "#fff",
      "stroke-width": 14,
    });
    const pill = makeEl("rect", { x: 500, y: 1170, width: 920, height: 0, fill: "#fff" });
    const word = makeEl("rect", { x: 640, y: 1172, width: 0, height: 90, fill: "#fff" });

    const all = makeEl("g", {});
    makeEl("rect", { width: 1920, height: 1280, fill: "#fff" }, all);
    makeEl("rect", { x: 0, y: 0, width: 340, height: 95, fill: "#000" }, all);
    makeEl("rect", { x: 1520, y: 0, width: 400, height: 95, fill: "#000" }, all);

    const render = (t: number) => {
      setOp(map, ease(t / 1.2));
      const f = ease((t - 0.5) / 1.1) * 540;
      flag.setAttribute("x", String(960 - f));
      flag.setAttribute("width", String(2 * f));

      let spark: [number, number] | null = null;
      lines.forEach((l, i) => {
        const k = clamp01((t - 1.5 - i * 0.35) / 0.35);
        l.e.setAttribute("stroke-dashoffset", String(l.len * (1 - k)));
        setOp(l.e, k > 0 ? 1 : 0);
        if (k > 0 && k < 1) {
          spark = [
            l.p[0] + (l.q[0] - l.p[0]) * k,
            l.p[1] + (l.q[1] - l.p[1]) * k,
          ];
        }
      });

      dots.forEach((d, i) =>
        d.setAttribute("r", String(44 * ease((t - 1.35 - i * 0.35) / 0.25)))
      );

      setOp(sparkRef.current, spark ? 1 : 0);
      if (spark && sparkRef.current) {
        sparkRef.current.setAttribute("cx", String(spark[0]));
        sparkRef.current.setAttribute("cy", String(spark[1]));
      }

      setOp(lock, ease((t - 3.2) / 0.6));
      const u = clamp01((t - 3.7) / 0.8);
      if (pulseRef.current) {
        pulseRef.current.setAttribute("r", String(20 + 130 * u));
        setOp(pulseRef.current, u > 0 && u < 1 ? 1 - u : 0);
      }

      const h = ease((t - 3.9) / 0.7) * 230;
      pill.setAttribute("y", String(1170 - h));
      pill.setAttribute("height", String(h));
      word.setAttribute("width", String(ease((t - 4.5) / 0.9) * 640));
      setOp(all, ease((t - 5.3) / 0.7));
    };

    renderFnRef.current = render;
    (window as unknown as { __seek?: (v: number) => void }).__seek = (v: number) => {
      frozenRef.current = true;
      cancelAnim();
      render(v);
    };

    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      render(DUR);
    } else {
      render(0);
      play();
    }

    return () => {
      cancelAnim();
      mg.replaceChildren();
    };
  }, [cancelAnim, play]);

  return (
    <div
      data-testid="hero-page"
      className="relative min-h-screen w-full overflow-hidden bg-[#080b14] text-[#eef2fa] flex flex-col justify-between box-border"
      style={{
        backgroundImage:
          "radial-gradient(820px 440px at 78% 24%, rgba(34, 230, 242, 0.10), transparent 68%), radial-gradient(760px 440px at 14% 12%, rgba(139, 120, 255, 0.14), transparent 70%)",
      }}
    >
      {/* Subtle coordinate grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148, 163, 184, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.14) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Top status bar */}
      <header className="relative z-10 w-full max-w-[1240px] mx-auto px-5 sm:px-8 pt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[#4ce0a5] shadow-[0_0_10px_rgba(76,224,165,0.8)]"
          />
          <span className="font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-[#eef2fa]">
            Kautilya War Room
          </span>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#101526]/80 px-3 py-1 text-[11px] font-mono text-[#a9b6d3]">
          <Lock className="h-3 w-3 text-[#4ce0a5]" aria-hidden="true" />
          <span>100% Air-Gapped · Local Forensic Engine</span>
        </div>
      </header>

      {/* Main Two-Column Hero Stage */}
      <main className="relative z-10 w-full max-w-[1240px] mx-auto px-5 sm:px-8 py-8 flex-1 flex flex-col justify-center gap-8">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] items-center gap-8 lg:gap-12">
          {/* Left: Problem, Outcome & Primary CTA */}
          <div className="space-y-5 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#8b78ff]/35 bg-[#8b78ff]/12 px-3 py-1 text-[12px] font-medium text-[#c5bcff]">
              <span>Cyber-Financial Forensics &amp; Asset Recovery</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.12] tracking-[-0.02em] text-white">
                From a fraud complaint to a reviewable recovery plan.
              </h1>

              <p className="m-0 font-mono text-[clamp(14px,1.5vw,16px)] font-medium tracking-[0.04em] text-[#7fe6f0]">
                Follow the money. Prove every step.
              </p>

              <p className="max-w-[54ch] mx-auto lg:mx-0 text-[15px] leading-relaxed text-[#b2bfd8]">
                Trace victim funds, explain each risk decision, obtain
                independent approval, and preserve the evidence. Built for
                offline investigation.
              </p>
            </div>

            <div
              id="cta"
              className="flex flex-wrap items-center justify-center lg:justify-start gap-4 pt-1"
            >
              <button
                type="button"
                data-testid="hero-enter-btn"
                onClick={onEnterLogin}
                className="k-btn-primary k-btn-lg inline-flex items-center gap-2 px-6 shadow-[0_0_0_1px_rgba(139,120,255,0.4),0_10px_28px_rgba(91,63,224,0.38)]"
              >
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <span className="text-[12px] text-[#8f9dbb]">
                Local password + TOTP 2FA · Synthetic demo data
              </span>
            </div>
          </div>

          {/* Right: Animated Forensic Seal Showcase */}
          <div className="relative rounded-2xl border border-white/10 bg-[#0d1220]/90 p-3 sm:p-4 shadow-[0_24px_64px_rgba(2,6,18,0.72),inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className="flex items-center justify-between gap-2 px-2 pb-2.5 text-[11px] font-mono text-[#8f9dbb] border-b border-white/10">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#22e6f2]" />
                <span>TRAIL &amp; CUSTODY SEAL</span>
              </span>
              <span className="text-[#4ce0a5]">SHA-256 · PKCS#7</span>
            </div>

            <div className="mt-2 overflow-hidden rounded-xl bg-[#0b1016]">
              <svg
                id="s"
                viewBox="0 0 1920 1280"
                role="img"
                aria-label="Kautilya logo"
                className="w-full h-auto max-h-[44vh] block"
              >
                <defs>
                  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="6" />
                  </filter>
                  <mask
                    id="m"
                    maskUnits="userSpaceOnUse"
                    x="0"
                    y="0"
                    width="1920"
                    height="1280"
                  >
                    <g id="mg" ref={mgRef} />
                  </mask>
                </defs>
                <image
                  href="/kautilya-logo-bg.jpg"
                  width="1920"
                  height="1280"
                  mask="url(#m)"
                />
                <circle
                  id="pulse"
                  ref={pulseRef}
                  cx="1287"
                  cy="806"
                  r="20"
                  fill="none"
                  stroke="#22e6f2"
                  strokeWidth="6"
                  opacity="0"
                />
                <circle
                  id="spark"
                  ref={sparkRef}
                  r="11"
                  fill="#e6feff"
                  opacity="0"
                  filter="url(#soft)"
                />
              </svg>
            </div>
          </div>
        </div>

        {/* 4-Stage Investigator Workflow Strip */}
        <section
          aria-label="Investigation workflow overview"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {WORKFLOW_STEPS.map(({ step, title, detail, icon: Icon }) => (
            <div
              key={step}
              className="rounded-xl border border-white/10 bg-[#101526]/80 px-4 py-3.5 space-y-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white">
                  <Icon
                    className="h-4 w-4 text-[#8b78ff] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{title}</span>
                </span>
                <span className="font-mono text-[11px] text-[#7f8dad] tabular-nums">
                  {step}
                </span>
              </div>
              <p className="text-[12px] leading-relaxed text-[#9ca9c6]">
                {detail}
              </p>
            </div>
          ))}
        </section>
      </main>

      {/* Bottom compliance footnote */}
      <footer className="relative z-10 w-full max-w-[1240px] mx-auto px-5 sm:px-8 pb-5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7c89a6]">
        <span>Built for Section 94 BNSS / Section 102 CrPC recovery workflows.</span>
        <span>Offline demonstration environment · Synthetic datasets only.</span>
      </footer>
    </div>
  );
};