import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { emitToast } from "./Toast";

export function formatShortHash(hash: string): string {
  if (!hash || hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
}

interface CopyHashProps {
  value: string;
  testId?: string;
  className?: string;
}

export const CopyHash: React.FC<CopyHashProps> = ({
  value,
  testId,
  className = "",
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      emitToast({
        title: "SHA-256 Digest Copied",
        detail: formatShortHash(value),
        tone: "info",
      });
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <code
        data-testid={testId}
        title={value}
        className="font-mono text-[13px] text-[var(--text)]"
      >
        {formatShortHash(value)}
      </code>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Copy hash ${formatShortHash(value)}`}
        title="Copy full hash"
        className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--link)] hover:bg-[var(--surface-muted)] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[var(--safe-text)]" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </span>
  );
};
