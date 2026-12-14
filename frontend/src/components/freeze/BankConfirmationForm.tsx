import React, { useState } from "react";
import {
  Building2,
  CheckCircle2,
  FileUp,
  Loader2,
  Sparkles,
} from "lucide-react";
import { apiHttp, confirmBankHold, extractApiError } from "../../api/client";
import type { FreezeRequestItem } from "../../api/types";
import { formatINR } from "../../utils/format";
import { emitToast } from "../common/Toast";

export function BankConfirmationForm({
  request,
  onConfirmed,
}: {
  request: FreezeRequestItem;
  onConfirmed: (updated: FreezeRequestItem) => Promise<void>;
}) {
  const [reference, setReference] = useState("");
  const [confirmedOn, setConfirmedOn] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [file, setFile] = useState<File | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>(
    Object.fromEntries(
      request.target_accounts.map((target) => [target.account_id, "0"])
    )
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const numericAmounts = Object.fromEntries(
    request.target_accounts.map((target) => [
      target.account_id,
      Math.max(0, Math.round(Number(amounts[target.account_id] || 0))),
    ])
  );
  const totalConfirmed = Object.values(numericAmounts).reduce(
    (sum, v) => sum + v,
    0
  );
  const hasPositiveAmount = totalConfirmed > 0;
  const trimmedRef = reference.trim();
  const demo = ["smtp", "mixed"].includes(request.dispatch_channel ?? "");
  async function importReplies() {
    setBusy(true);
    setError("");
    try {
      const {data} = await apiHttp.post("/freeze-requests/" + encodeURIComponent(request.id) + "/bank-review");
      setReference(data.reference);
      setConfirmedOn(data.date);
      setAmounts(Object.fromEntries(request.target_accounts.map(t =>
        [t.account_id, String(data.amounts[t.account_id] ?? 0)])));
      const bytes = Uint8Array.from(atob(data.pdf), c => c.charCodeAt(0));
      setFile(new File([bytes], "Bank-responses.pdf", {type: "application/pdf"}));
    } catch(e) { setError(extractApiError(e)); }
    finally { setBusy(false); }
  }

  const handleAutoFillRequested = () => {
    setAmounts(
      Object.fromEntries(
        request.target_accounts.map((target) => [
          target.account_id,
          String(Math.max(0, Math.round(target.held_amount))),
        ])
      )
    );
    setError("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmedOn) {
      setError("Select the bank confirmation date.");
      return;
    }
    if (!hasPositiveAmount) {
      setError(
        "Enter a positive confirmed rupee amount for at least one account."
      );
      return;
    }
    const outOfRange = request.target_accounts.find((t) => {
      const val = numericAmounts[t.account_id] ?? 0;
      return !Number.isInteger(val) || val < 0 || val > t.held_amount;
    });
    if (outOfRange) {
      setError(
        `Confirmed amount for ${outOfRange.account_id} must be between ₹0 and ${formatINR(outOfRange.held_amount)}.`
      );
      return;
    }
    if (!file) {
      setError("Attach the bank acknowledgment PDF before recording the hold.");
      return;
    }
    if (trimmedRef.length < 3) {
      setError("Enter a bank confirmation reference of at least 3 characters.");
      return;
    }
    setError("");
    if (file.size > 5_000_000) {
      setError("Choose an acknowledgment PDF under 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result);
          resolve(raw.includes(",") ? raw.split(",")[1] : raw);
        };
        reader.onerror = () =>
          reject(new Error("Could not read the selected PDF"));
        reader.readAsDataURL(file);
      });
      const updated = await confirmBankHold(request.id, {
        reference: trimmedRef,
        confirmed_on: confirmedOn,
        amounts: numericAmounts,
        evidence_pdf_base64: base64,
      });
      emitToast({
        title: "Bank confirmation recorded",
        detail: `${updated.id} → HOLD_ACTIVE · Ref ${trimmedRef}`,
        tone: "success",
      });
      await onConfirmed(updated);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      data-testid="bank-confirmation-form"
      noValidate
      onSubmit={(event) => void submit(event)}
      className="space-y-3.5 rounded-[var(--r-panel)] border border-[var(--violet-border-30)] bg-[var(--surface-subtle)]/55 p-4 text-[12px] tabular-nums"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--violet)] text-[10px] font-bold text-[var(--on-violet)]">
              4
            </span>
            <Building2
              className="w-4 h-4 text-[var(--violet)]"
              aria-hidden="true"
            />
            <span>Record bank confirmation</span>
          </h3>
          <p className="text-[12px] text-[var(--ink-muted)] leading-relaxed">
            Review each bank response before recording a hold. Enter
            confirmed amounts per account (including zero where nothing was
            held) and attach the bank acknowledgment PDF to activate holds.
          </p>
        </div>

        <span className="rounded-full border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--ink)]">
          Confirmed total: {formatINR(totalConfirmed)}
        </span>
      </div>

      {demo && <div className="space-y-2">
        <button type="button" className="k-btn-primary" disabled={busy} onClick={importReplies}>Load bank amounts and PDF</button>
        <p>Review the imported responses. Local outbox accounts start at zero and need separate evidence for any positive hold.</p>
        {file && <strong>Attached · {file.name}</strong>}
      </div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">
            Bank reference
          </span>
          <input
            data-testid="bank-confirm-reference-input"
            required
            minLength={3}
            maxLength={240}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. HDFC-NODAL-ACK-2026-0041"
            className="w-full h-9 px-3 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] text-[12px] text-[var(--ink)]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">
            Confirmation date
          </span>
          <input
            data-testid="bank-confirm-date-input"
            required
            type="date"
            value={confirmedOn}
            onChange={(e) => setConfirmedOn(e.target.value)}
            className="w-full h-9 px-3 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] text-[12px] text-[var(--ink)]"
          />
        </label>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">
            Confirmed amount held per account (₹ integer)
          </span>
          <button
            type="button"
            onClick={handleAutoFillRequested}
            className="inline-flex items-center gap-1 rounded-[var(--r-input)] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--violet)] hover:border-[var(--violet)] transition-colors"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>Auto-fill requested</span>
          </button>
        </div>

        <div className="max-h-44 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)]">
          {request.target_accounts.map((target) => (
            <label
              key={target.account_id}
              className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-[var(--surface-subtle)]/40"
            >
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--ink)] truncate">
                  {target.display_name}{" "}
                  <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                    ({target.account_id})
                  </code>
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Requested max: {formatINR(target.held_amount)}
                </div>
              </div>
              <input
                data-testid={`bank-confirm-amount-${target.account_id}`}
                aria-label={`Confirmed rupees for ${target.account_id}`}
                type="number"
                required
                min={0}
                max={target.held_amount}
                step={1}
                value={amounts[target.account_id] ?? "0"}
                onChange={(e) =>
                  setAmounts({
                    ...amounts,
                    [target.account_id]: e.target.value,
                  })
                }
                className="w-36 h-8 px-2.5 text-right font-mono tabular-nums rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--paper)] text-[12px] text-[var(--ink)]"
              />
            </label>
          ))}
        </div>
      </div>

      <label className="block space-y-1.5">
        <span className="text-[11px] font-medium text-[var(--ink-muted)] inline-flex items-center gap-1.5">
          <FileUp
            className="w-3.5 h-3.5 text-[var(--violet)]"
            aria-hidden="true"
          />
          <span>Bank acknowledgment PDF (&lt; 5 MB)</span>
        </span>
        <input
          data-testid="bank-confirm-pdf-input"
          required
          type="file"
          accept="application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full rounded-[var(--r-input)] border border-dashed border-[var(--hairline-strong)] bg-[var(--surface)] p-1.5 text-[12px] text-[var(--ink)] file:mr-3 file:h-7 file:rounded-[4px] file:border file:border-[var(--hairline-strong)] file:bg-[var(--surface-subtle)] file:px-3 file:text-[11px] file:font-medium file:text-[var(--ink)] hover:file:border-[var(--violet)]"
        />
      </label>

      {error && (
        <div
          role="alert"
          data-testid="bank-confirm-error"
          className="rounded-[var(--r-input)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-3 py-2 text-[12px] text-[var(--critical-text)]"
        >
          {error}
        </div>
      )}

      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          data-testid="bank-confirm-submit-btn"
          disabled={busy || !file || !hasPositiveAmount || trimmedRef.length < 3}
          className="btn-glass-primary inline-flex h-9 items-center gap-1.5 px-4 text-[12px] font-semibold disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5" />
          )}
          <span>{busy ? "Recording…" : "Record bank confirmation"}</span>
        </button>
      </div>
    </form>
  );
}
