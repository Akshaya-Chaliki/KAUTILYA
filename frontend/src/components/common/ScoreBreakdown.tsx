import type { ScoringInfo } from "../../api/types";

const components = [
  ["rules", "Rules"],
  ["xgboost", "XGBoost"],
  ["isolation", "Isolation Forest"],
] as const;

export function ScoreBreakdown({ data }: { data: ScoringInfo }) {
  if (data.scoring_mode === "degraded") {
    return <p role="alert" className="rounded border p-3 text-xs font-semibold">
      Hybrid scoring unavailable. This case uses the fallback logistic model.
    </p>;
  }
  const detail = data.score_breakdown;
  if (!detail) return null;
  return (
    <section aria-label="Score breakdown" className="space-y-2 rounded-lg border border-[var(--hairline)] p-3 text-xs">
      <div className="flex justify-between gap-2">
        <strong>Review priority</strong>
        <span className="text-[var(--ink-muted)]">{detail.version}</span>
      </div>
      {components.map(([key, label]) => {
        const score = detail.components[key];
        const weight = detail.weights[key];
        return (
          <div key={key} className="flex flex-wrap justify-between gap-1 tabular-nums">
            <span>{label}</span>
            <span>{score.toFixed(2)} × {Math.round(weight * 100)}% = <strong>{(score * weight).toFixed(2)} pts</strong></span>
          </div>
        );
      })}
      <p className="text-[var(--ink-muted)] leading-relaxed">
        SHAP explains XGBoost only. Signed values shift the starting log-odds
        ({detail.base_margin.toFixed(3)}). Percentages show each feature’s share of the absolute shifts.
      </p>
    </section>
  );
}
