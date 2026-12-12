import React, { useState } from "react";
import { Archive, FileDown, RefreshCw } from "lucide-react";
import {
  downloadSourceDocument,
  extractApiError,
  getSourceDocuments,
  type SourceDocument,
} from "../../api/client";
import type { Role } from "../../api/types";
import { HashChip } from "../forensic/primitives";

interface SourceDocumentsProps {
  caseId: string;
  role: Role;
}

export const SourceDocuments: React.FC<SourceDocumentsProps> = ({
  caseId,
  role,
}) => {
  const [sources, setSources] = useState<SourceDocument[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try {
      setSources(await getSourceDocuments(caseId));
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function download(filename: string) {
    setDownloadingFile(filename);
    setError("");
    try {
      const blob = await downloadSourceDocument(caseId, filename);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setDownloadingFile(null);
    }
  }

  return (
    <section
      aria-label="Original source documents"
      data-testid="source-documents-panel"
      className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Archive
            className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
            aria-hidden="true"
          />
          <h3 className="text-section font-semibold text-[var(--text)]">
            Original source documents
          </h3>
          {sources !== null && (
            <span className="text-meta text-[var(--text-secondary)] tabular-nums">
              ({sources.length})
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="load-sources-btn"
          className="k-btn-secondary px-3"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
          <span>
            {busy
              ? "Loading..."
              : sources === null
                ? "Load source manifest"
                : "Refresh manifest"}
          </span>
        </button>
      </div>

      <p className="text-label text-[var(--text-secondary)]">
        Retained upload bytes and bank acknowledgments. A SHA-256 digest
        verifies file integrity, not whether a document&apos;s claims are true.
      </p>

      {error && (
        <div
          role="alert"
          className="rounded border border-[var(--critical-border)] bg-[var(--critical-soft)] px-3 py-2 text-label text-[var(--critical)]"
        >
          {error}
        </div>
      )}

      {sources?.length === 0 && (
        <p className="text-label text-[var(--text-secondary)] border-t border-[var(--border)] pt-3">
          No original uploads are archived for this case. Preset and historical
          cases may have no source archive.
        </p>
      )}

      {sources && sources.length > 0 && (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {sources.map((source) => {
            const isDownloading = downloadingFile === source.filename;
            return (
              <li
                key={source.filename}
                data-testid={`source-doc-${source.filename}`}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-label"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-medium text-[var(--text)] truncate">
                      {source.filename}
                    </span>
                    <span className="text-meta text-[var(--text-secondary)] tabular-nums">
                      {source.size_bytes.toLocaleString()} bytes
                    </span>
                  </div>
                  <HashChip
                    hash={source.sha256}
                    label="SHA-256"
                    prefixChars={10}
                    suffixChars={8}
                  />
                </div>
                {role !== "viewer" && (
                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => void download(source.filename)}
                    className="k-btn-secondary px-2.5 shrink-0"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[var(--link)]" />
                    <span>
                      {isDownloading ? "Downloading..." : "Download original"}
                    </span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};