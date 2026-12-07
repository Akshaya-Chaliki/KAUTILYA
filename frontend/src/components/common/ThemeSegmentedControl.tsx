import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "../../lib/theme";

interface ThemeSegmentedControlProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

export const ThemeSegmentedControl: React.FC<ThemeSegmentedControlProps> = ({
  compact = false,
  className = "",
}) => {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme selection"
      className={`grid grid-cols-3 gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-0.5 ${className}`}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`theme-option-${opt.id}`}
            aria-pressed={active}
            onClick={() => setPreference(opt.id)}
            className={`${
              compact ? "h-7 px-2.5" : "h-7 px-2"
            } rounded-[6px] inline-flex items-center justify-center gap-1 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
              active
                ? "bg-[var(--selected)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
