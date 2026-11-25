/**
 * Deterministic Indian-rupee and metric formatting utilities.
 * Money is ALWAYS integer rupees (never floats).
 */

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new RangeError(
      `Money must be an integer rupee amount; received ${String(amount)}`
    );
  }
  if (amount < 0) {
    return `-₹${INR_FORMATTER.format(Math.abs(amount))}`;
  }
  return `₹${INR_FORMATTER.format(amount)}`;
}

export function formatSharePercent(share: number, decimals = 1): string {
  return `${(share * 100).toFixed(decimals)}%`;
}

export function formatScore(score: number): string {
  return score.toFixed(1);
}

export function formatPtr(ptr: number): string {
  return ptr.toFixed(3);
}
