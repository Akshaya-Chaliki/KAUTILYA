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