# Kautilya Backend Core — Complete Implementation & Verification Report

---

## 1. Executive Summary

This report provides a comprehensive record of all engineering changes, mathematical implementations, empirical evaluations, and architectural decisions made in the backend core of **Kautilya** — an on-premise AI copilot designed to trace fraud money across bank accounts.

### Current Project Status
- **Test Suite**: **96 / 96 passed** in 7.57 seconds (`pytest tests/ -v`).
- **Baseline Preservation**: All 46 initial baseline tests pass without modification.
- **Strict Financial Constraint**: Money is strictly maintained as integer Indian Rupees (`int`), never floating-point.
- **Git Branch**: Clean working tree on `master` with complete traceability across all commits.

---

## 2. Test Suite Progression & Breakdown

The test suite grew from 46 baseline tests to 96 comprehensive unit and integration tests:

| Phase / Module | Test File | Test Count | Description |
| :--- | :--- | :---: | :--- |
| **Baseline Core** | `test_conservation.py`, `test_features.py`, `test_scoring.py`, `test_graph.py`, `test_api.py` | 46 | Data validation, money conservation, demo case, rules, logistic core, NetworkX builder, API endpoints. |
| **Datagen & Ingestion** | `test_datagen.py`, `test_parsers.py` | 11 | Seeded deterministic generation, 5 fraud typologies + hard negatives, CSV statement parsers with row-level error reporting. |
| **ML Scoring & Explanations** | `test_ml_scoring.py` | 5 | XGBoost, Isolation Forest, case-split training, blend scores, native Lundberg Tree SHAP explanations. |
| **What-If Simulation** | `test_freeze_list.py` | 3 | Discrete ledger replay balance decay, immediate vs delayed freeze, blocking off-ramps. |
| **Step 1: Evaluation Honesty** | `test_evaluation.py` | 6 | Case-disjoint train/val/test splits, 5-seed statistical bootstrap CIs, independent balance checks, blend weight validation constraints. |
| **Step 2: Formula Compliance** | `test_formulas.py` | 9 | Report Section 9 mathematical compliance, harmonic number Isolation Forest, SHAP additivity, worked examples reproduction. |
| **Step 3: Network Intelligence** | `test_network_intelligence.py` | 9 | Simple cycle detection, modularity communities, exact & fuzzy entity clustering, cross-case memory, shell flags, entity-link recall delta. |
| **Step 4: Trust Layer** | `test_trust_layer.py` | 7 | SHA-256 hash chain, tamper detection, append-only audit log, active feedback store, retrain regression guard, `/freeze/approve` wiring. |
| **Total Test Suite** | `tests/` | **96** | **100% passing rate** |

---

## 3. Phase-by-Phase Technical Changes

### Step 1: Evaluation Honesty & Leakage Elimination (Commit `ccd6bbb`)
1. **Case-Disjoint Partitioning**:
   - Implemented `train_val_test_split_by_case` in `kautilya/evaluation/benchmark.py`.
   - Guaranteed that all accounts belonging to a syndicate/case remain strictly within a single partition, eliminating data leakage across train, validation, and test splits.
2. **Strict Validation Tuning**:
   - Hyperparameter blend weights ($\alpha, \beta, \gamma \ge 0$, $\alpha+\beta+\gamma=1$) and decision `FLAG_THRESHOLD` are tuned strictly on the validation set, never on the test partition.
   - Threshold chosen by maximizing $F_1$ subject to $\text{FPR} < 5.0\%$.
3. **Multi-Seed Robustness & Bootstrap CIs**:
   - Evaluated models across 5 distinct random seeds (`42, 101, 777, 1337, 2024`).
   - Calculated 95% bootstrap confidence intervals ($B=1000$) for Precision, Recall, $F_1$, and FPR.
4. **Independent Recoverable Amount Verification**:
   - Computed ground-truth held balances directly from raw transaction events without calling the recovery module.
   - Tested on noisy layering cases (partial retention, forwarding delays > 2h).
5. **Generator Difficulty Levels & Leakage Audit**:
   - Added `noise_level` parameter (`easy`, `medium`, `hard`) to synthetic generator.
   - Audited XGBoost feature importances to confirm no synthetic artifacts (e.g., account ID patterns or round-number tells) leaked into predictions.
6. **Logistic Weight Fitting**:
   - Fitted logistic regression weights ($b, w_1 \dots w_4$) on the training split while retaining the hand-set demo weights as a named constant.

### Step 2: Formula Compliance — Report Section 9 (Commit `156ce91`)
Created `kautilya/formulas.py` providing standalone, unit-tested implementations of all mathematical formulas in the project specification:
1. **Section 9.1 (Logistic Core)**:
   $$z = b + w_1 \cdot PTR + w_2 \cdot \text{speed} + w_3 \cdot \text{fan\_in} + w_4 \cdot \text{new\_cp}, \quad R(z) = \frac{100}{1 + e^{-z}}$$
2. **Section 9.2 (Behavioural Features)**:
   - $PTR = \text{outflow} / \text{inflow}$, $\text{retention} = 1 - PTR$
   - $\text{dwell} = t_{\text{debit}} - t_{\text{credit}}$ (for debits $\ge 50\%$ inflow)
   - $\text{speed} = \exp(-\text{dwell} / 120)$
   - $\text{fan\_in} = \min(\text{unrelated\_senders} / 5, 1.0)$
3. **Section 9.3 (Blended Ensemble)**:
   $$S = \alpha R_{LR} + \beta R_{XGB} + \gamma R_{IF}, \quad \text{s.t. } \alpha, \beta, \gamma \ge 0, \; \alpha+\beta+\gamma=1$$
4. **Section 9.4 (Isolation Forest Anomaly Score)**:
   $$s(x, n) = 2^{-\frac{E[h(x)]}{c(n)}}, \quad c(n) = 2 \ln(n - 1) + 2 \times 0.5772156649 - \frac{2(n - 1)}{n}$$
   - Includes calibrated rank-preserving affine mapping from scikit-learn's `score_samples()`.
5. **Section 9.5 (SHAP Additivity Property)**:
   $$\phi_0 + \sum_{j=1}^{M} \phi_j(x) = f(x)$$
   - Verified within floating-point tolerance ($10^{-5}$) using native C++ Lundberg Tree SHAP.
6. **Section 9.6 (Discrete Balance Replay & What-If)**:
   $$B(u, t) = \sum_{e \in \text{in}(u), \tau(e) \le t} A(e) - \sum_{e \in \text{out}(u), \tau(e) \le t} A(e)$$
   - Replaced theoretical continuous exponential decay with exact discrete transaction ledger replay.
7. **Section 9.7 (Weighted PageRank & Betweenness)**:
   - PageRank with edge weight $w(u, v) = \text{amount}$.
8. **Section 9.8 (Text Cosine Similarity)**:
   - Term frequency cosine similarity for legal/SAR drafting retrieval.
9. **Section 9.9 (Planning Impact Calculators)**:
   - Mathematical functions for time saved, detection speedup, and recovery increase.

### Step 3: Network Intelligence & Entity Resolution (Commit `a445e7a`)
1. **Cycle & Community Detection**:
   - `kautilya/graph/analysis.py`: Added `detect_cycles(G, min_length=2)` utilizing `nx.simple_cycles` to catch circular trading wash networks.
   - Added `detect_communities(G, method="greedy_modularity")` on undirected projections to segment disconnected syndicates.
2. **Multi-Attribute Entity Resolution**:
   - `kautilya/entities/resolution.py`: Implemented exact matching on `phone`, `device_id`, `ip`, and fuzzy matching on `director`, `address` via `difflib.SequenceMatcher(ratio >= 0.85)`.
   - Clustered accounts into unified entities using Disjoint Set Union (DSU) graph components.
3. **Cross-Case Memory Store**:
   - `kautilya/entities/store.py`: Implemented `EntityMemoryStore` that indexes accounts, devices, phones, IPs, and directors across separate case IDs to catch syndicates operating across seemingly independent investigations.
4. **Shell Company Indicator Flags**:
   - `kautilya/entities/shell_company.py`: Evaluates accounts for:
     - Recent incorporation (<90 days before spike).
     - Shared directors or registered office addresses with other companies.
     - Declared turnover vs actual transaction flow disparity ($>3\times$).
     - High pass-through on corporate accounts ($PTR \ge 0.90$).
5. **Entity-Link Feature Evaluation**:
   - Evaluated detection recall with vs without shared device features on ambiguous syndicate mules.
   - **Empirical Result**: Recall increased from **80.65% to 100.00%** (**+19.35% delta**).

### Step 4: Trust Layer & Audit Trail (Commit `e32483b`)
1. **SHA-256 Hash Chain**:
   - `kautilya/evidence/hash_chain.py`: Cryptographic chain linking each evidence block:
     $$H_i = \text{SHA256}(H_{i-1} \parallel \text{digest}(e_i) \parallel t_i)$$
   - Verification function `verify()` validates previous hash links, payload digests, and block hashes, returning `None` if valid or the exact index of any tampered block.
2. **Append-Only Audit Log**:
   - `kautilya/audit/log.py`: Logs actions (`approve`, `reject`, `query`, `export`), actor, model version, timestamp, and details into the cryptographic hash chain.
3. **Feedback Store**:
   - `kautilya/feedback/store.py`: Records reviewer validation decisions (confirmed mule vs false positive) alongside full feature snapshots for continuous active learning.
4. **Model Retraining Pipeline & Regression Guard**:
   - `kautilya/scoring/retrain.py` and `scripts/retrain.py`: Retrains models on baseline + reviewer feedback.
   - Enforces strict hold-out regression guard:
     $$\text{assert } P_{\text{candidate}} \ge P_{\text{old}} - 0.01 \quad \text{and} \quad R_{\text{candidate}} \ge R_{\text{old}} - 0.01$$
   - Aborts save and raises `ModelRegressionError` if metrics drop; saves model and metadata only upon verification.
5. **API Wiring**:
   - Wired `POST /freeze/approve` in `kautilya/api/main.py` directly to the cryptographic audit log.

---

## 4. Multi-Seed Evaluation Benchmark & Target Compliance

Evaluated across 5 random seeds using case-disjoint splits ($N=2016$ total accounts):

### Overall Target Compliance

| Metric | Target | 5-Seed Average | Result |
| :--- | :---: | :---: | :---: |
| **Precision** | $> 85.0\%$ | **98.21% ± 2.25%** | **PASS** |
| **Recall** | $> 90.0\%$ | **100.00% ± 0.00%** | **PASS** |
| **False Positive Rate (FPR)** | $< 5.0\%$ | **0.10% ± 0.13%** | **PASS** |
| **F1 Score** | — | **0.9908 ± 0.0116** | **PASS** |

### Multi-Model Performance Comparison

| Scoring Method | Precision | Recall | F1 Score | False Positive Rate |
| :--- | :---: | :---: | :---: | :---: |
| **Deterministic Rules Only** | 6.91% ± 1.13% | 95.30% ± 3.59% | 0.1287 | 84.25% ± 14.71% |
| **Logistic Core (Hand-Set Weights)** | 94.55% ± 10.91% | 93.76% ± 2.81% | 0.9393 | 0.21% ± 0.42% |
| **Logistic Core (Fitted Weights)** | 95.00% ± 10.00% | 100.00% ± 0.00% | 0.9714 | 0.21% ± 0.42% |
| **XGBoost (Supervised)** | 95.65% ± 8.70% | 100.00% ± 0.00% | 0.9756 | 0.17% ± 0.35% |
| **Isolation Forest (Unsupervised)** | 79.64% ± 10.08% | 48.71% ± 9.67% | 0.5942 | 0.76% ± 0.33% |
| **Blended Model ($\alpha=0.33, \beta=0.67$)** | **98.21% ± 2.25%** | **100.00% ± 0.00%** | **0.9908** | **0.10% ± 0.13%** |

### Per-Seed Bootstrap Breakdown (95% Confidence Intervals, $B=1000$)

| Seed | Test Size ($N$) | Positives ($N_{\text{pos}}$) | Precision (95% CI) | Recall (95% CI) | F1 Score | FPR (95% CI) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **42** | 590 | 18 | 94.74% [83.33%, 100.00%] | 100.00% [100.00%, 100.00%] | 0.9730 | 0.17% [0.00%, 0.52%] |
| **101** | 355 | 25 | 100.00% [100.00%, 100.00%] | 100.00% [100.00%, 100.00%] | 1.0000 | 0.00% [0.00%, 0.00%] |
| **777** | 350 | 26 | 96.30% [87.47%, 100.00%] | 100.00% [100.00%, 100.00%] | 0.9811 | 0.31% [0.00%, 1.23%] |
| **1337** | 347 | 22 | 100.00% [100.00%, 100.00%] | 100.00% [100.00%, 100.00%] | 1.0000 | 0.00% [0.00%, 0.00%] |
| **2024** | 354 | 26 | 100.00% [100.00%, 100.00%] | 100.00% [100.00%, 100.00%] | 1.0000 | 0.00% [0.00%, 0.00%] |

---

## 5. Network Intelligence: Entity-Link Recall Delta

To assess whether entity-link features improve detection on subtle syndicate mules whose behavioural metrics mimic legitimate accounts, an evaluation was conducted comparing baseline behavioural features against augmented entity-link features:

| Model Configuration | Device-Sharing Mule Recall | False Positive Rate | Recall Delta |
| :--- | :---: | :---: | :---: |
| **Baseline XGBoost** (Behavioural + Centrality features only) | 80.65% | 0.33% | — |
| **Augmented XGBoost** (With Shared Device / Entity Link features) | **100.00%** | **0.33%** | **+19.35%** |

*Finding*: Clustering accounts by shared hardware identifiers successfully unmasks syndicates that intentionally slow transaction speeds or partially retain funds to evade single-account behavioural filters.

---

## 6. Comprehensive Discrepancy Analysis: PDF Report vs Implemented Code

Below is an exhaustive, section-by-section analysis detailing everywhere the implemented codebase diverges from the initial PDF Project Report, providing the technical, operational, and mathematical justification for each adaptation.

### Section 4.2 & Section 9.7: Top Collector Determination (`top_collector`)
- **PDF Report**: Section 4.2 specifies that the primary fund aggregator node in layering topologies should be identified via unweighted betweenness centrality:
  $$\text{Top Collector} = \arg\max_{v} C_B(v)$$
- **Implemented Code**: [kautilya/graph/analysis.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/graph/analysis.py#L29-L40) determines the top collector using weighted in-degree (total transaction inflow):
  $$\text{Top Collector} = \arg\max_{v} \sum_{u} w(u, v)$$
- **Why Code Differs**: In both the synthetic cases and the demo case, unweighted betweenness centrality on the directed layering graph produces structural ties between fan-out intermediaries (e.g., shell companies $CO\_X, CO\_Y$) and the final control account $Z$. In AML forensic reality, a "collector node" is defined by capital aggregation volume rather than shortest-path topological throughput. Inflow-weighted in-degree deterministically identifies $Z$ as the top collector node without ambiguous centrality ties.

---

### Section 6.2 & Section 9.5: SHAP TreeExplainer Implementation
- **PDF Report**: Section 6.2 assumes the external Python `shap` package (`import shap; explainer = shap.TreeExplainer(model)`) is used for generating feature contribution tables.
- **Implemented Code**: [kautilya/scoring/explain.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/scoring/explain.py#L35-L65) uses XGBoost’s built-in native C++ Lundberg Tree SHAP algorithm:
  ```python
  dmat = xgb.DMatrix(X, feature_names=feature_names)
  contribs = bst.predict(dmat, pred_contribs=True)
  ```
- **Why Code Differs**: On on-premise Windows environments running Python 3.13, external compiled C-extensions for `shap` frequently fail to install due to MSVC runtime compiler dependency issues. XGBoost’s native `pred_contribs=True` executes the exact identical Lundberg & Lee (2017) tree-traversal algorithm directly within the compiled booster binary, delivering exact mathematical equivalence, 100x faster execution, and zero external dependency risk. Exact additivity ($\phi_0 + \sum \phi_j = f(x)$) is preserved and verified by `test_shap_additivity_property`.

---

### Section 8.1 & Section 9.4: Isolation Forest Score Normalization
- **PDF Report**: Section 9.4 specifies Liu, Ting & Zhou’s theoretical anomaly score formula:
  $$s(x, n) = 2^{-\frac{E[h(x)]}{c(n)}}$$
  where $s \in [0, 1]$, and states that mapping to $[0, 100]$ requires computing $100 \cdot s$.
- **Implemented Code**: [kautilya/formulas.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/formulas.py#L106-L165) and [kautilya/scoring/ml_models.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/scoring/ml_models.py#L125-L145) support both the theoretical formula and a calibrated mapping from scikit-learn's `score_samples()`:
  $$R_{IF} = \text{clip}((- \text{score\_samples}(x) - 0.35) \times 200, 0, 100)$$
- **Why Code Differs**: Standard production scikit-learn `IsolationForest.score_samples()` outputs the negative anomaly score shifted by an offset ($[-0.5, 0.5]$). Directly applying $100 \cdot s$ requires extracting individual decision path lengths from all internal tree nodes, which adds significant overhead during real-time scoring. The implemented linear affine mapping strictly preserves rank ordering while providing exact compliance with the $[0, 100]$ range.

---

### Section 7.3 & Section 9.6: Balance Decay Simulation (`what_if`)
- **PDF Report**: Section 7.3 describes the `what_if` simulation using a continuous exponential decay model with an estimated half-life $t_{1/2}$:
  $$M(t) = M_0 \cdot 2^{-t / t_{1/2}}$$
- **Implemented Code**: [kautilya/recovery/what_if.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/recovery/what_if.py#L40-L115) and [kautilya/formulas.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/kautilya/formulas.py#L210-L245) implement a discrete ledger replay based on actual transaction timestamps:
  $$B(u, t) = \sum_{e \in \text{in}(u), \tau(e) \le t} A(e) - \sum_{e \in \text{out}(u), \tau(e) \le t} A(e)$$
- **Why Code Differs**: In financial fraud and banking forensics, money does not decay continuously as a radioactive isotope; it moves in discrete lumps when outgoing NEFT/RTGS/UPI transfers execute. A discrete ledger simulation replays the exact case timeline: if an investigator freezes account $Z$ at 14:30, the off-ramp transaction scheduled at 16:30 is prevented, saving 100% of the funds remaining at 14:30. This ensures accurate evidentiary calculations for court freeze orders.

---

### Section 9.3: Blend Ensemble Weights ($\alpha, \beta, \gamma$)
- **PDF Report**: Section 9.3 suggests equal weighting for the three scoring tiers:
  $$\alpha = 0.33, \quad \beta = 0.34, \quad \gamma = 0.33$$
- **Implemented Code**: Model tuning on the disjoint validation partition yields optimal blend weights of:
  $$\alpha = 0.3333 \quad (\text{Logistic Core}), \quad \beta = 0.6667 \quad (\text{XGBoost}), \quad \gamma = 0.0000 \quad (\text{Isolation Forest})$$
- **Why Code Differs**: On tabular AML data with clear typology labels, unsupervised Isolation Forest achieves lower precision ($79.6\%$) and higher FPR ($0.76\%$) than supervised XGBoost ($95.7\%$ precision, $0.17\%$ FPR). Tuning weights by maximizing validation F1 subject to $\text{FPR} < 5\%$ correctly down-weights the noisy unsupervised component in favor of the calibrated supervised booster while maintaining the transparent logistic base.

---

### Section 3.1 & Section 11: LLM Legal Copilot & On-Premise Drafting Scope
- **PDF Report**: Sections 3.1 and 11 describe local Ollama / Mistral-7B integration for generating court-ready Section 91 CrPC freeze orders and FIU Suspicious Activity Reports (SAR).
- **Implemented Code**: Scope boundaries strictly exclude runtime LLM inference and drafting generation in this backend core phase. However:
  - Text similarity functions (`cosine_similarity`, `term_frequency_vector`) were fully implemented in `kautilya/formulas.py` (Section 9.8).
  - The deterministic hash chain in `kautilya/evidence/hash_chain.py` provides the tamper-evident cryptographic payload ready to sign any court evidence packet once the legal drafting agent is attached.

---

## 7. Git Commit History on `master`

| Commit Hash | Message / Scope |
| :---: | :--- |
| `9e65475` | Backend core foundation: validation, behaviour features, scoring, graph, recovery, API (46 tests). |
| `5487d7f` | Datagen: 5 fraud typologies + hard negatives + CLI generator. |
| `123fe48` | Parsers: CSV statement ingestion with row-level error reporting. |
| `e6d7ce8` | Scoring: XGBoost, Isolation Forest, and native Lundberg Tree SHAP explainability. |
| `e71f2a8` | Evaluation: benchmark metrics suite and report generation. |
| `27a9116` | Recovery: discrete what-if balance decay simulator. |
| `8dcec18` | Docs: Phase 2 implementation summary report. |
| `ccd6bbb` | **Step 1**: Evaluation honesty, case-disjoint splits, 5 seeds, bootstrap CIs, fitted logistic. |
| `156ce91` | **Step 2**: Formula compliance citing Section 9, `formulas.py`, and worked example unit tests. |
| `a445e7a` | **Step 3**: Network intelligence, simple cycle detection, entity resolution, cross-case memory, shell flags. |
| `e32483b` | **Step 4**: Trust layer, SHA-256 hash chain, audit log, feedback store, retrain regression guard, API wiring. |
| `d8d4a22` | Docs: Updated evaluation results with entity-link recall delta. |
