import React from "react";

export const SkeletonLoader: React.FC = () => (
  <div data-testid="loading-state" className="space-y-6">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="glass p-5 space-y-3">
          <div className="h-3.5 w-28 glass-skeleton" />
          <div className="h-8 w-36 glass-skeleton" />
          <div className="h-3.5 w-44 glass-skeleton" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 glass p-5 space-y-3">
            <div className="h-4 w-48 glass-skeleton" />
            <div className="h-3.5 w-full glass-skeleton" />
            <div className="h-3.5 w-2/3 glass-skeleton" />
          </div>
        ))}
      </div>
      <div className="lg:col-span-6 h-[416px] glass p-6 space-y-4">
        <div className="h-5 w-44 glass-skeleton" />
        <div className="h-64 w-full glass-skeleton" />
      </div>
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
  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-1">
    <div className="space-y-1 min-w-0">
      {eyebrow && (
        <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--link)]">
          {eyebrow}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[20px] sm:text-[22px] font-semibold text-[var(--text)]">
          {title}
        </h1>
        {badge}
      </div>
      <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed max-w-3xl">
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
