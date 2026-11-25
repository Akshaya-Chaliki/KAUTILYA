import React from "react";

export const SkeletonLoader: React.FC = () => (
  <div data-testid="loading-state" className="space-y-6">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl bg-[#121826] border border-white/[0.06] p-5 space-y-3"
        >
          <div className="h-3.5 w-28 rounded bg-[#1A2233] k-shimmer" />
          <div className="h-8 w-36 rounded bg-[#1A2233] k-shimmer" />
          <div className="h-3 w-44 rounded bg-[#1A2233] k-shimmer" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-32 rounded-2xl bg-[#121826] border border-white/[0.06] k-shimmer"
          />
        ))}
      </div>
      <div className="lg:col-span-6 h-[408px] rounded-2xl bg-[#121826] border border-white/[0.06] k-shimmer" />
    </div>
  </div>
);

interface PageHeaderProps {
  title: string;
  description: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  badge,
  actions,
}) => (
  <div className="flex flex-wrap items-start justify-between gap-4">
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
          {title}
        </h1>
        {badge}
      </div>
      <p className="text-sm text-[#94A3B8]">{description}</p>
    </div>
    {actions && <div className="flex items-center gap-3">{actions}</div>}
  </div>
);
