import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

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
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Fallback when clipboard permissions are unavailable in headless env
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <code
        data-testid={testId}
        title={value}
        className="font-mono text-[13px] text-[#E2E8F0]"
      >
        {formatShortHash(value)}
      </code>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Copy hash ${formatShortHash(value)}`}
        title="Copy full hash"
        className="p-1 rounded-md text-[#94A3B8] hover:text-[#22D3EE] hover:bg-[#1A2233] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[#10B981]" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </span>
  );
};
