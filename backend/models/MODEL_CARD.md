# Kautilya account review priority | hybrid-v1

The API and analyst agent use [hybrid scoring](../kautilya/scoring/hybrid.py) by default. The 0–100 result ranks leads for human review. It cannot establish fraud, approve a freeze or confirm recovery.

| Input | Normalization to 0–100 | Weight |
|---|---|---:|
| Deterministic rules | 25 per fired rule | 20% |
| XGBoost | 100 × binary classifier positive-class output | 65% |
| Isolation Forest | Clamp 100 × (0.15 − decision function) / 0.35 to [0, 100]. Lower decisions indicate greater anomaly. | 15% |

The four rules inspect two or more senders, forwarding in under 120 minutes, pass-through of at least 85%, and three or more sources. The sender rules overlap intentionally. These fixed weights are design choices. The default high threshold is 50 after rounding to two decimals.

Both models consume inflow, outflow, pass-through, retention, dwell minutes (999 when missing), speed, sender count, fan-in, new counterparty, PageRank, betweenness and inbound/outbound degrees. See [feature construction](../kautilya/scoring/ml_models.py). Account labels are excluded from the matrix. TreeSHAP contributions plus the base margin reproduce the XGBoost raw margin. Applying the sigmoid and multiplying by 100 gives the XGBoost input to the blend. Percentages normalize absolute SHAP values within that component.

Run `python backend/scripts/evaluate_phase2.py` from the repository root. The [report](../../evaluation/phase2/mule-metrics.json) records model SHA-256 hashes, thresholds, seeds and confusion counts. The existing binaries were held fixed. Each test network was generated separately and scored as a complete graph. Results describe active synthetic accounts from a shared generator family. The test does not establish performance under real-world distribution shifts.

## Logistic fallback

If inference or the SHAP consistency check fails, the API returns `scoring_mode=degraded`. The benchmark rejects this mode. The legacy `shap_value` field then carries a labelled logistic term.

| Field | Value |
|---|---|
| **Model ID** | `logistic-behaviour-v2` |
| **Model type** | Deterministic 4-feature hand-set logistic priority function |
| **Serving entry point** | `kautilya.pipeline.run_case(..., use_ml=False)` (explicit baseline) |
| **Implementation** | `backend/kautilya/scoring/logistic_core.py`, coefficients in `backend/kautilya/config.py` |
| **Feature schema** | `behaviour-v2-logistic-4f` (4 behavioral features) |
| **Risk policy version** | `2026-12-11-v1` (`HIGH >= 50.0`, `MEDIUM >= 30.0 and < 50.0`, `LOW < 30.0`, env-overridable via `FLAG_THRESHOLD` and `MEDIUM_RISK_THRESHOLD`) |
| **Score output** | `R` on `[0, 100]`, rounded to 2 decimal places (`round_risk_score`) before display and banding |
| **Probability calibration** | **No** — scores rank accounts for triage; they are **not** calibrated fraud probabilities |
| **Spec version hash (SHA-256)** | Computed dynamically from active weights, formula, feature list, and risk policy thresholds (see command below) |

Compute the fallback SHA-256 specification hash for the current configuration:

```powershell
cd backend
python -c "from kautilya.scoring.logistic_core import compute_model_version_hash; print(compute_model_version_hash())"
```

## Interpretation and limitations

The speed feature measures minutes from the most recent credit at or before cumulative debits reach half the observed inflow. It ignores debits before the first credit. A missing crossing contributes zero speed. Split transfers can therefore affect rankings even when each debit is small. Window boundaries and unrelated later deposits can still change the denominator.

Use the case's transaction dates when assessing company age. Corporate links and model scores are investigative leads. Review source transactions, conflicting evidence and the applicable policy before requesting a hold. A pending dispatch does not establish recovery.

## Evaluation

Run the feature and network regression suites after changing timestamps or aggregation. Compare performance on separately labeled cases before claiming real-world precision or recall. Synthetic examples alone cannot establish those rates.
