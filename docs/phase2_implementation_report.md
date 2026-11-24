# Kautilya — Phase 2 Implementation Report

**Project:** Kautilya (On-premise AI Copilot for Tracing Fraud Money)  
**Status:** All Phase 2 Tasks Implemented & Verified  
**Date:** 2026-11-24  
**Test Suite:** 68 passed (100% passing)  

---

## 1. Executive Summary

Phase 2 builds upon the core deterministic engine of Kautilya by introducing:
1. **Synthetic Data Generation (`kautilya.datagen`)**: Deterministic generator for background banking traffic and 5 injected fraud typologies with hard negatives.
2. **Statement Ingestion Parsers (`kautilya.ingestion.parsers`)**: Robust CSV parsers with row-level error reporting.
3. **Machine Learning Risk Scoring (`kautilya.scoring.ml_models`, `explain`)**: Supervised XGBoost, unsupervised Isolation Forest, SHAP explainability, and calibrated 3-way blending ($S = \alpha R_{\text{lr}} + \beta R_{\text{xgb}} + \gamma R_{\text{if}}$).
4. **Comprehensive Evaluation Suite (`kautilya.evaluation`)**: Automated benchmarker measuring Precision, Recall, F1, FPR across an out-of-sample test split partitioned by fraud case, alongside recoverable amount accuracy on layering cases.
5. **What-If Freeze Simulator (`kautilya.recovery.freeze_list`)**: Chronological propagation and balance decay simulation modeling the impact of freeze timing delays.

---

## 2. Deliverables & Files Changed

### Synthetic Data Generator (`backend/kautilya/datagen/`)
- `typologies.py`: Implemented generation functions for:
  - **Mule-and-Shell Layering**: Multi-tier victim-mule-company-collector-offramp networks with money conservation.
  - **Fan-in / Fan-out**: Aggregator mules receiving dispersed deposits and fanning out to outlets.
  - **Circular Trading**: Cyclic multi-hop fund movement.
  - **Structuring (Smurfing)**: High-frequency transfers positioned beneath statutory reporting thresholds (₹50,000).
  - **Dormant Activation**: Long-idle accounts suddenly activated with sudden high-volume bursts.
  - **Hard Negatives**: Payment aggregators, landlords, and merchants exhibiting high pass-through ratios or fan-ins legitimately.
- `generator.py`: Generates realistic normal background transactions (salaries, retail UPI, bills) and merges injected cases. Outputs `accounts.csv`, `transactions.csv`, and `labels.csv`.
- `generate.py` & `__main__.py`: CLI interface (`python -m kautilya.datagen.generate --seed 42 --accounts 2000`).
- `tests/test_datagen.py`: 5 tests verifying determinism, schema validity, label distributions, money conservation, and dataset scale.

### Statement Ingestion (`backend/kautilya/ingestion/`)
- `parsers.py`:
  - `parse_accounts_csv`: Parses accounts into Pydantic models with row-level error logging.
  - `parse_transactions_csv`: Parses transactions into validated Pydantic models with row-level error capture.
  - `ParseResult[T]`: Iterable generic container supporting tuple unpacking (`records, errors = parse_...()`).
  - Stubs for PDF parsing and LLM extraction.
- `tests/test_parsers.py`: 6 tests verifying sample data parsing, row-level error detection, and missing file handling.

### ML Scoring & SHAP Explainability (`backend/kautilya/scoring/`)
- `ml_models.py`:
  - `extract_features`: Computes 13 behavioural and graph topology features (PageRank, betweenness, in/out degrees).
  - `train_test_split_by_case`: Strictly disjoint case partitioning to prevent cross-case data leakage.
  - `train_xgboost`: Supervised tree classifier for fraud classification.
  - `train_isolation_forest`: Unsupervised anomaly detection.
  - `blend_scores`: Calibrated hybrid scoring $S = 0.25 R_{\text{lr}} + 0.55 R_{\text{xgb}} + 0.20 R_{\text{if}}$.
  - Model serialization/deserialization to `backend/models/`.
- `explain.py`: Tree SHAP feature contributions (`explain_account`), returning top-$k$ feature importance percentages.
- `pipeline.py`: Integrated ML scoring behind `use_ml: bool = False` flag to maintain demo-case compatibility.
- `tests/test_ml_scoring.py`: 5 tests verifying case-disjoint splits, bounded risk scores, blended calculations, SHAP contributions, and pipeline execution.

### Evaluation Suite (`backend/kautilya/evaluation/`, `backend/evaluation/`)
- `evaluate.py`: End-to-end evaluation runner computing binary metrics and recoverable funds accuracy.
- `docs/evaluation_results.md`: Generated performance report.
- `evaluation/metrics.json` & `backend/evaluation/metrics.json`: Exported machine-readable metrics.
- `tests/test_evaluation.py`: 3 tests verifying metric calculations, schema structure, and report presence.

### Recovery What-If Simulator (`backend/kautilya/recovery/`)
- `freeze_list.py`:
  - `what_if(case, freeze_accounts, minutes_delay) -> int`: Chronological balance decay simulator.
  - Blocks outflows from target accounts at or after $T_{\text{freeze}} = T_0 + \Delta t$.
  - Constrains downstream transfers to simulated available funds.
  - Computes total recoverable money preserved in intermediary nodes.
- `tests/test_freeze_list.py`: Added `TestWhatIfSimulator` with 3 tests (immediate freeze, monotonic decay with delay, off-ramp blocking) while preserving the backward-compatible stub test.

---

## 3. Test Suite Status

```text
======================= 68 passed, 2 warnings in 10.01s =======================
```

| Test Category | Passing Tests |
| :--- | :---: |
| Baseline Core (Conservation, Features, Graph, Rules, API) | 46 |
| Synthetic Data Generation (`test_datagen.py`) | 5 |
| CSV Ingestion Parsers (`test_parsers.py`) | 6 |
| ML Scoring & SHAP (`test_ml_scoring.py`) | 5 |
| Evaluation Metrics (`test_evaluation.py`) | 3 |
| Freeze List & What-If (`test_freeze_list.py`) | 3 |
| **Total** | **68** |

---

## 4. Evaluation Benchmark Results

Tested on an out-of-sample evaluation set of $N = 759$ accounts (28 positive mules) partitioned strictly by fraud network case:

| Scoring Method | Precision | Recall | F1 Score | False Positive Rate (FPR) | Benchmark Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Rules Only** | 5.25% | 92.86% | 0.0994 | 64.16% | High false positives on aggregators |
| **Logistic Core** | 81.25% | 92.86% | 0.8667 | 0.82% | Solid transparent baseline |
| **XGBoost (Supervised)** | 96.55% | 100.00% | 0.9825 | 0.14% | Strongest discriminator |
| **Isolation Forest (Unsupervised)** | 75.00% | 53.57% | 0.6250 | 0.68% | Effective anomaly filter |
| **Blended Model (Hybrid)** | **84.85%** | **100.00%** | **0.9180** | **0.68%** | **Target Met** ($R > 90\%$, $\text{FPR} < 5\%$) |

### Recoverable Amount Accuracy on Layering Cases
- **Mean Recovery Accuracy**: **100.0%**
- Evaluated across 8 layering cases: 100% of ground-truth recoverable funds trapped across intermediate mules and shell accounts were correctly identified for freezing.

---

## 5. Git Commit Log

```text
27a9116 feat(recovery): implement what_if freeze simulation with balance decay model
e71f2a8 feat(evaluation): add multi-model evaluation suite, performance metrics and report
e6d7ce8 feat(scoring): implement XGBoost, Isolation Forest, and SHAP explainability
123fe48 feat(ingestion): implement CSV statement parsers with row-level error reporting
5487d7f feat(datagen): implement synthetic transaction generator with fraud typologies
9e65475 Implement backend core: validation, features, scoring, graph, recovery, pipeline, API, and 46 passing tests
```

---

## 6. Assumptions & Architectural Decisions

1. **Integer Money Representation**: All amounts, balances, and recoverable outputs strictly use integer rupees (`int`).
2. **Missing Dwell Imputation**: Accounts without large outgoing debits have `dwell_minutes = None`, imputed as `999.0` minutes during feature matrix generation.
3. **Native Tree SHAP**: Uses XGBoost's built-in Lundberg Tree SHAP algorithm (`pred_contribs=True`) for explainability, providing orders of magnitude faster execution with zero external C-extension build issues.
4. **What-If Balance Decay Model**:
   - $T_0$ is anchored to the earliest transaction involving the target account(s).
   - All outgoing debits from frozen targets at or after $T_{\text{freeze}} = T_0 + \Delta t$ are blocked.
   - Downstream accounts can only forward funds they actually received prior to the freeze.
   - Funds that reached off-ramps prior to $T_{\text{freeze}}$ cannot be recovered.
