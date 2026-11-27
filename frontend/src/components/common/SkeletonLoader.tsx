import React from "react";

export const SkeletonLoader: React.FC = () => (
  <div data-testid="loading-state" className="space-y-6">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl bg-[#0F1624] border border-white/[0.08] p-5 space-y-3"
        >
          <div className="h-3.5 w-28 rounded bg-[#162033] k-shimmer" />
          <div className="h-8 w-36 rounded bg-[#162033] k-shimmer" />
          <div className="h-3 w-44 rounded bg-[#162033] k-shimmer" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-32 rounded-2xl bg-[#0F1624] border border-white/[0.08] k-shimmer"
          />
        ))}
      </div>
      <div className="lg:col-span-6 h-[408px] rounded-2xl bg-[#0F1624] border border-white/[0.08] k-shimmer" />
    </div>
  </div>
);

interface PageHeaderProps {
  title: string;
  description: string;
  eyebrow?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  eyebrow,
  badge,
  actions,
}) => (
  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
    <div className="space-y-1 min-w-0">
      {eyebrow && (
        <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[#22D3EE]">
          {eyebrow}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        <h1 className="text-xl sm:text-[22px] font-bold text-[#F1F5F9] tracking-tight">
          {title}
        </h1>
        {badge}
      </div>
      <p className="text-sm text-[#8A9BB3] leading-relaxed max-w-3xl">
        {description}
      </p>
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {actions}
      </div>
    )}
  </div>
);
