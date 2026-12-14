# Model Card: Kautilya Deployed Account Priority Scorer (`logistic-behaviour-v2`)

Last updated: 2026-12-11  
Document scope: Active API scoring path (`kautilya.pipeline.run_case` with default `use_ml=False`).  
Status: **Synthetic / prototype priority baseline — not calibrated as a fraud probability and not validated on live banking data.**

---

## 1. Model Details

| Field | Value |
|---|---|
| **Model ID** | `logistic-behaviour-v2` |
| **Model type** | Deterministic 4-feature hand-set logistic priority function |
| **Serving entry point** | `kautilya.pipeline.run_case(..., use_ml=False)` (default for API case registration) |
| **Implementation** | `backend/kautilya/scoring/logistic_core.py`, coefficients in `backend/kautilya/config.py` |
| **Feature schema** | `behaviour-v2-logistic-4f` (4 behavioral features) |
| **Risk policy version** | `2026-12-11-v1` (`HIGH >= 50.0`, `MEDIUM >= 30.0 and < 50.0`, `LOW < 30.0`, env-overridable via `FLAG_THRESHOLD` and `MEDIUM_RISK_THRESHOLD`) |
| **Score output** | `R` on `[0, 100]`, rounded to 2 decimal places (`round_risk_score`) before display and banding |
| **Probability calibration** | **No** — scores rank accounts for triage; they are **not** calibrated fraud probabilities |
| **Spec version hash (SHA-256)** | Computed dynamically from active weights, formula, feature list, and risk policy thresholds (see command below) |

Compute the live SHA-256 specification hash for the current configuration:

```powershell
cd backend
python -c "from kautilya.scoring.logistic_core import compute_model_version_hash; print(compute_model_version_hash())"
```

## Interpretation and limitations

The speed feature measures minutes from the most recent credit at or before cumulative debits reach half the observed inflow. It ignores debits before the first credit. A missing crossing contributes zero speed. Split transfers can therefore affect rankings even when each debit is small. Window boundaries and unrelated later deposits can still change the denominator.

Use the case's transaction dates when assessing company age. Corporate links and model scores are investigative leads. Review source transactions, conflicting evidence and the applicable policy before requesting a hold. A pending dispatch does not establish recovery.

## Evaluation

Run the feature and network regression suites after changing timestamps or aggregation. Compare performance on separately labeled cases before claiming real-world precision or recall. Synthetic examples alone cannot establish those rates.
