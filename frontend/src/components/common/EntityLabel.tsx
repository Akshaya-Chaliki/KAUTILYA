import React from "react";
import type { Role } from "../../api/types";
import { getEntityDisplay } from "../../utils/entityDirectory";

interface EntityLabelProps {
  accountId: string;
  role: Role;
  prefix?: string;
  showSecondary?: boolean;
  highlightName?: boolean;
  nameClassName?: string;
}

export const EntityLabel: React.FC<EntityLabelProps> = ({
  accountId,
  role,
  prefix,
  showSecondary = true,
  highlightName = false,
  nameClassName = "",
}) => {
  const info = getEntityDisplay(accountId, role);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`text-sm font-semibold ${
            highlightName ? "text-[var(--link)]" : "text-[var(--text)]"
          } ${nameClassName}`}
        >
          {prefix ? `${prefix} ` : ""}
          {info.displayName}
        </span>
        {info.displayName !== info.idTag && (
          <code className="text-xs font-mono px-1.5 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]">
            {info.idTag}
          </code>
        )}
      </div>
      {showSecondary && info.secondaryLine && (
        <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
          {info.secondaryLine}
        </div>
      )}
    </div>
  );
};
