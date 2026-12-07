import React, { useCallback, useEffect, useRef, useState } from "react";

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

  const [ctaVisible, setCtaVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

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
    setCtaVisible(false);

    const loop = (now: number) => {
      if (frozenRef.current) return;
      if (startRef.current === null) startRef.current = now;
      const cycle = DUR + 1.5;
      const elapsed = ((now - startRef.current) / 1000) % cycle;
      const t = Math.min(DUR, elapsed);
      renderFnRef.current?.(t);
      rafRef.current = requestAnimationFrame(loop);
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

    // shield and map, with the nodes, route and lock cut out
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

    // whole artwork at the end, minus the two corner labels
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
      if (t >= DUR) setCtaVisible(true);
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
    setReducedMotion(prefersReduced);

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
      className="min-h-screen w-full bg-[#0f151a] text-[#e6f2f5] flex flex-col items-center justify-center gap-3.5 px-4 py-6 box-border"
    >
      <svg
        id="s"
        viewBox="0 0 1920 1280"
        role="img"
        aria-label="Kautilya logo"
        className="w-full max-w-[960px] h-auto max-h-[calc(100vh-200px)] block shrink-0"
      >
        <defs>
          <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1280">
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

      <p className="m-0 text-center font-medium text-[clamp(14px,1.6vw,18px)] leading-[1.4] tracking-[0.02em] text-[#b7d2dc] max-w-[600px]">
        The AI Investigator Copilot for Financial Crime
      </p>

      <div
        id="cta"
        aria-hidden={!ctaVisible}
        className={[
          "flex flex-wrap justify-center gap-3",
          reducedMotion ? "" : "transition-all duration-500 ease-out",
          ctaVisible
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 translate-y-1.5 pointer-events-none",
        ].join(" ")}
      >
        <button
          type="button"
          data-testid="hero-enter-btn"
          onClick={onEnterLogin}
          className="inline-flex items-center justify-center font-semibold text-[15px] leading-none text-[#091318] bg-[#22e6f2] hover:bg-[#4df0fa] border border-[#6bf0f8] rounded-full px-6 py-3 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#22e6f2] focus-visible:outline-offset-2"
        >
          Dashboard
        </button>
      </div>
    </div>
  );
};
