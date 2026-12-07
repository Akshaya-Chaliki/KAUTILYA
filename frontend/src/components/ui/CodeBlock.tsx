import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy } from "lucide-react";
import { cn } from "../../lib/cn";

export interface CodeBlockProps {
  code: string;
  title?: string;
  className?: string;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  title,
  className,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--border)] bg-[var(--bg)] overflow-hidden",
        className
      )}
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--raised)] px-3.5 py-2">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">
          {title ?? "Draft / Record"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--overlay)] hover:text-[var(--text-primary)] transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.5} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
        {code}
      </pre>
    </div>
  );
};

export interface JsonViewerProps {
  data: unknown;
  title?: string;
  defaultOpen?: boolean;
  className?: string;
}

export const JsonViewer: React.FC<JsonViewerProps> = ({
  data,
  title = "Structured payload",
  defaultOpen = false,
  className,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const formatted = React.useMemo(() => {
    try {
      return JSON.stringify(data, null, 2);
    } catch {
      return String(data);
    }
  }, [data]);

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--raised)] transition-colors"
      >
        <span className="inline-flex items-center gap-2">
          {open ? (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
          )}
          <span>{title}</span>
        </span>
        <span className="font-mono text-[12px] text-[var(--text-tertiary)]">
          JSON
        </span>
      </button>
      {open && (
        <div className="border-t border-[var(--border)]">
          <CodeBlock code={formatted} title={title} className="border-0 rounded-none" />
        </div>
      )}
    </div>
  );
};
