import React, { useMemo } from "react";
import { Check, Lock } from "lucide-react";

interface SealEmblemProps {
  nonce: string;
  outerFilled: boolean;
  innerFilled: boolean;
  sealed: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const SealEmblem: React.FC<SealEmblemProps> = ({
  nonce,
  outerFilled,
  innerFilled,
  sealed,
}) => {
  const seed = useMemo(() => {
    const parsed = parseInt(nonce.slice(0, 6), 16);
    return Number.isFinite(parsed) ? parsed : 0x7f3ab2;
  }, [nonce]);

  const outerOffset = (seed % 30) - 15;
  const innerOffset = ((seed >> 4) % 40) - 20;

  const outerSegments = useMemo(() => {
    const count = 12;
    const step = 360 / count;
    const gap = 8;
    return Array.from({ length: count }, (_, i) => {
      const start = i * step + outerOffset + gap / 2;
      const end = (i + 1) * step + outerOffset - gap / 2;
      return describeArc(150, 150, 120, start, end);
    });
  }, [outerOffset]);

  const innerSegments = useMemo(() => {
    const count = 6;
    const step = 360 / count;
    const gap = 12;
    return Array.from({ length: count }, (_, i) => {
      const start = i * step + innerOffset + gap / 2;
      const end = (i + 1) * step + innerOffset - gap / 2;
      return describeArc(150, 150, 84, start, end);
    });
  }, [innerOffset]);

  const ticks = useMemo(() => {
    return Array.from({ length: 24 }, (_, i) => {
      const angle = i * 15 + (seed % 15);
      const major = (i + (seed % 3)) % 4 === 0;
      const p1 = polarToCartesian(150, 150, 102, angle);
      const p2 = polarToCartesian(150, 150, major ? 95 : 98, angle);
      return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, major };
    });
  }, [seed]);

  return (
    <div className="relative w-[288px] h-[288px] flex items-center justify-center select-none">
      <svg
        viewBox="0 0 300 300"
        className="w-full h-full"
        role="img"
        aria-label="Session seal emblem"
      >
        {/* Subtle calibration ticks seeded from page-load nonce */}
        <g stroke="var(--seal-empty)" strokeLinecap="round">
          {ticks.map((t, idx) => (
            <line
              key={idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              strokeWidth={t.major ? 1.5 : 1}
            />
          ))}
        </g>

        {/* Outer ring: 12 segments — fills clockwise (600ms) after password verification */}
        <g fill="none" strokeWidth="12" strokeLinecap="round">
          {outerSegments.map((d, i) => (
            <path
              key={i}
              d={d}
              stroke={outerFilled ? "var(--primary)" : "var(--seal-empty)"}
              style={{
                transition: "stroke 160ms ease-out",
                transitionDelay: outerFilled ? `${i * 45}ms` : "0ms",
              }}
            />
          ))}
        </g>

        {/* Inner ring: 6 segments — fills clockwise when 2FA is verified */}
        <g fill="none" strokeWidth="10" strokeLinecap="round">
          {innerSegments.map((d, i) => (
            <path
              key={i}
              d={d}
              stroke={innerFilled ? "var(--primary)" : "var(--seal-empty)"}
              style={{
                transition: "stroke 160ms ease-out",
                transitionDelay: innerFilled ? `${i * 55}ms` : "0ms",
              }}
            />
          ))}
        </g>

        {/* Center seal ring */}
        <circle
          cx="150"
          cy="150"
          r="52"
          fill="var(--surface)"
          stroke={sealed ? "var(--primary)" : "var(--border)"}
          strokeWidth="1.5"
          style={{ transition: "stroke 250ms ease-out" }}
        />
      </svg>

      {/* Center Lock -> Check icon */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-colors duration-200 ${
          sealed
            ? "text-[var(--primary)]"
            : outerFilled
            ? "text-[var(--link)]"
            : "text-[var(--text-secondary)]"
        }`}
      >
        {sealed ? (
          <Check className="w-8 h-8" strokeWidth={2.2} />
        ) : (
          <Lock className="w-7 h-7" strokeWidth={1.75} />
        )}
      </div>
    </div>
  );
};
