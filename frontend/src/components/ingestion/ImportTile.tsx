import React, { useRef, useState } from "react";
import { Upload } from "lucide-react";

export interface ImportTileProps {
  onOpenImport: () => void;
  onFilesDropped: (files: FileList | File[]) => void;
}

const FORMAT_CHIPS = ["PDF", "FIR", "CSV"] as const;

export const ImportTile: React.FC<ImportTileProps> = ({
  onOpenImport,
  onFilesDropped,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesDropped(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesDropped(e.target.files);
      e.target.value = "";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpenImport();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="import-case-tile"
      aria-label="Import Case Data: drop a PDF, FIR or CSV here, or click to browse"
      onClick={onOpenImport}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group flex h-full min-h-[212px] cursor-pointer flex-col items-center justify-center rounded-[10px] border-2 border-dashed p-5 text-center transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${
        isDragging
          ? "border-[var(--primary)] bg-[var(--selected)]"
          : "border-[var(--border-control)] bg-[var(--surface-muted)] hover:-translate-y-0.5 hover:border-[var(--primary)] hover:bg-[var(--surface-hover)]"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".csv,.pdf,.txt,.log,.md"
        data-testid="import-tile-file-input"
        onChange={handleFileChange}
        onClick={(e) => e.stopPropagation()}
        className="sr-only"
      />

      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--icon-tile)] text-[var(--primary)] transition-transform duration-150 group-hover:scale-105">
        <Upload className="h-5 w-5" />
      </div>

      <h3 className="text-[15px] font-semibold text-[var(--text)]">
        Import Case Data
      </h3>
      <p className="mt-1 max-w-[230px] text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
        Drop a PDF, FIR or CSV here, or{" "}
        <span
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              fileInputRef.current?.click();
            }
          }}
          className="font-medium text-[var(--link)] underline-offset-2 hover:underline"
        >
          click to browse
        </span>
      </p>

      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
        {FORMAT_CHIPS.map((fmt) => (
          <span
            key={fmt}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
          >
            {fmt}
          </span>
        ))}
      </div>
    </div>
  );
};
