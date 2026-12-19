import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ScoreBreakdown } from "../components/common/ScoreBreakdown";

it("distinguishes weighted points from XGBoost SHAP and a degraded score", () => {
  const { rerender } = render(<ScoreBreakdown data={{
    scoring_mode: "hybrid",
    score_breakdown: {
      version: "hybrid-v1", base_margin: -1,
      weights: { rules: .2, xgboost: .65, isolation: .15 },
      components: { rules: 50, xgboost: 90, isolation: 20 },
    },
  }} />);
  expect(screen.getByText("58.50 pts")).toBeInTheDocument();
  expect(screen.getByText(/SHAP explains XGBoost only/)).toBeInTheDocument();
  rerender(<ScoreBreakdown data={{ scoring_mode: "degraded" }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("fallback logistic");
  expect(screen.queryByText("58.50 pts")).toBeNull();
});
