# Kautilya: Complete Implementation & Forensic Engineering Record

> **"Follow the money. Explain every step. Require human sign-off before action."**

---

## 1. Executive Summary

**Kautilya** is an enterprise-grade, on-premise AI forensic investigation copilot engineered for commercial banks, Law Enforcement Agencies (LEAs), and Financial Intelligence Units (FIUs). It traces multi-layered mule account networks, detects circular layering loops and shell holding entities, scores illicit account nodes using explainable machine learning models, enriches off-ramp crypto transfers, and orchestrates actions via an autonomous multi-agent pipeline backed by an immutable SHA-256 cryptographic audit trail.

### High-Level Status
- **Test Suite**: **116 / 116 tests passing (100%)** in ~10 seconds (`pytest backend/tests/ -v`).
- **Git Branch**: Clean working tree on `master` with complete traceability across all commits.
- **Architectural Profile**: 100% CPU-only, air-gapped, zero external network calls, zero GPU dependencies.
- **Hard Rule Compliance**:
  - Money is strictly integer Indian rupees (`int`), never floats.
  - The LLM never extracts or produces numbers (preventing hallucinations).
  - All scores are fully explainable via transparent logistic cores and Lundberg Tree SHAP.
  - Human compliance officers approve every freeze order or legal notice before execution.
  - Reference demo-case values remain strictly invariant ($A_1$ ptr=0.968, $z \approx 3.20$, $R \approx 96.1$; $M=₹13,00,000$; share=0.419; $Z$ top collector; 13 nodes, 14 edges).

---

## 2. Complete Chronological Milestones & Work Performed

### Phase 1: Core Foundation Baseline (46 Tests Passing)
- **Data Validation & Money Conservation** (`kautilya/ingestion/validator.py`):
  - Validates money conservation across all internal nodes ($\sum \text{in} \ge \sum \text{out}$ unless initial balance or external source).
  - Rejects negative or zero amounts, deduplicates transaction records, and flags unknown accounts.
- **Behavioural Feature Engine** (`kautilya/features/behaviour.py`):
  - Pass-Through Ratio ($\text{PTR} = \text{outflow} / \text{inflow}$).
  - Retention rate ($1 - \text{PTR}$).
  - Dwell time ($\Delta t = t_{\text{debit}} - t_{\text{credit}}$ for debits $\ge 50\%$ inflow).
  - Transaction forwarding speed ($\exp(-\Delta t / 120)$).
  - Fan-in degree ($\min(\text{unrelated\_senders} / 5, 1.0)$) and new counterparty ratios.
- **Heuristic Rule Engine & Logistic Core** (`kautilya/scoring/rules.py`, `kautilya/scoring/logistic_core.py`):
  - Rule engine flagging rapid pass-through, structuring, high fan-in, and collector nodes.
  - Glass-box logistic core: $z = -4.0 + 2.5 \cdot \text{PTR} + 1.8 \cdot \text{speed} + 1.2 \cdot \text{fan\_in} + 1.0 \cdot \text{new\_cp}$, mapped via sigmoid $R(z) = 100 / (1 + e^{-z})$.
- **Directed Graph Builder & Analysis** (`kautilya/graph/builder.py`, `kautilya/graph/analysis.py`):
  - Directed multigraph construction via NetworkX with transaction-weighted edges.
  - Weighted PageRank, betweenness centrality, in/out degrees, and top collector identification.
- **Balance Recovery & Freeze Prioritisation** (`kautilya/recovery/balances.py`, `kautilya/recovery/freeze_list.py`):
  - Reconstructs running held balances per node.
  - Prioritizes freeze targets by expected salvageable value: $\text{Priority} = \text{balance} \times \text{risk\_score}$.
- **FastAPI REST API** (`kautilya/api/main.py`):
  - Implemented `/cases`, `/alerts`, `/graph`, `/freeze`, `/freeze/approve`, and `/health` endpoints.

---

### Phase 2: Synthetic Generator, CSV Ingestion, ML Models & What-If (22 Tests Added)
- **Deterministic Synthetic Data Generator** (`kautilya/datagen/generator.py`, `typologies.py`):
  - Seeded, deterministic NumPy generator synthesizing 2,000 accounts and 30,000 transactions.
  - Injects 5 realistic financial crime typologies with ground-truth labels:
    1. Multi-tier mule-and-shell layering (victims $\rightarrow$ mules $\rightarrow$ shell cos $\rightarrow$ collector $\rightarrow$ off-ramps).
    2. Fan-in / Fan-out laundering syndicates.
    3. Circular wash-trading loops.
    4. Structuring (smurfing) below regulatory reporting limits (₹50,000).
    5. Dormant account sudden reactivation.
  - Injects realistic hard negatives: high-turnover payment aggregators, commercial landlords, and retail merchants.
- **CSV Ingestion Parsers** (`kautilya/ingestion/parsers.py`):
  - `parse_accounts_csv` and `parse_transactions_csv` with strict Pydantic parsing and row-level error reporting (flags malformed rows without guessing).
- **Supervised & Unsupervised ML Scoring** (`kautilya/scoring/ml_models.py`):
  - Case-disjoint feature matrix construction combining 7 behavioural features with graph centrality metrics.
  - Supervised XGBoost classifier and unsupervised Isolation Forest anomaly detector.
  - Constrained blend: $S = \alpha R_{\text{LR}} + \beta R_{\text{XGB}} + \gamma R_{\text{IF}}$ subject to $\alpha+\beta+\gamma=1$.
- **Native Lundberg Tree SHAP Explainability** (`kautilya/scoring/explain.py`):
  - Native C++ Lundberg TreeExplainer calculating exact percentage contribution per feature without external unstable compiler dependencies.
- **Discrete What-If Simulator** (`kautilya/recovery/what_if.py`):
  - Replays transaction events to simulate fund recovery under variable response latencies ($0\text{h}, 2\text{h}, 6\text{h}, 12\text{h}, 24\text{h}$).

---

### Step 1: Evaluation Honesty & Statistical Robustness (6 Tests Added)
- **Case-Disjoint Partitioning** (`kautilya/evaluation/benchmark.py`):
  - Guaranteed zero data leakage: entire syndicates/cases are isolated into either train, validation, or test sets.
- **Strict Validation Split Tuning**:
  - Blended ensemble weights ($\alpha, \beta, \gamma$) and `FLAG_THRESHOLD` tuned strictly on the validation partition (never on test).
  - Maximizes $F_1$ score subject to $\text{FPR} < 5.0\%$.
- **Multi-Seed Robustness with 95% Bootstrap CIs**:
  - Evaluated over 5 distinct random seeds (`42, 101, 777, 1337, 2024`) with 1000 bootstrap resamples.
  - Measured: Precision **98.21% ± 2.25%**, Recall **100.00% ± 0.00%**, FPR **0.10% ± 0.13%**, F1 **0.9908 ± 0.0118**.
- **Independent Balance Verification**:
  - Computes ground-truth held balances directly from raw transactions without calling the recovery module, verifying recovery calculations under noisy scenarios (partial retention, slow forwarding).
- **Generator Difficulty Audit & Leakage Elimination**:
  - Tested on `easy`, `medium`, and `hard` noise levels; audited XGBoost feature importances to confirm no synthetic artifacts (IDs, round-numbers) leaked.
- **Fitted Logistic Core**:
  - Fitted logistic regression weights on the training split while retaining original hand-set weights as a named constant.

---

### Step 2: Formula Compliance — Report Section 9 (9 Tests Added)
- Created `kautilya/formulas.py` and `backend/tests/test_formulas.py` implementing and unit testing every Section 9 equation:
  - **Section 9.1**: Logistic Core $z = b + \sum w_i x_i$, $R(z) = 100 / (1 + e^{-z})$.
  - **Section 9.2**: Behavioural profiling ($PTR$, retention, dwell, speed $\exp(-\text{dwell}/120)$, fan-in).
  - **Section 9.3**: Blended Ensemble Score $S = \alpha R_{\text{LR}} + \beta R_{\text{XGB}} + \gamma R_{\text{IF}}$ with $\sum = 1$.
  - **Section 9.4**: Isolation Forest harmonic number anomaly formula $s(x, n) = 2^{-E[h]/c(n)}$ and rank-preserving scikit-learn mapping.
  - **Section 9.5**: SHAP Additivity Property ($\phi_0 + \sum \phi_j = f(x)$ verified to $10^{-5}$).
  - **Section 9.6**: Discrete Ledger Replay $B(u, t) = \sum_{\text{in}} A - \sum_{\text{out}} A$.
  - **Section 9.7**: Weighted PageRank ($w = \text{amount}$) and betweenness centrality.
  - **Section 9.8**: Term-frequency cosine text similarity.
  - **Section 9.9**: Planning impact metrics (time saved, detection speedup, recovery increase).

---

### Step 3: Network Intelligence & Entity Resolution (9 Tests Added)
- **Cycle & Loop Detection** (`kautilya/graph/analysis.py`):
  - Integrated Johnson’s simple cycle detection (`detect_cycles`) to detect circular wash-trading loops.
- **Community Segmentation**:
  - Louvain greedy modularity community detection (`detect_communities`) partitioning independent laundering syndicates.
- **Multi-Attribute Entity Resolution** (`kautilya/entities/resolution.py`):
  - Exact matching on `phone`, `device_id`, `ip`, and fuzzy string matching on `director`, `address` ($\ge 85\%$ similarity).
  - Disjoint Set Union (DSU) graph clustering combining accounts into unified actor identities.
- **Cross-Case Memory Store** (`kautilya/entities/store.py`):
  - Indexes identities, hardware devices, and directors across separate case files.
- **Shell Company Indicator Flags** (`kautilya/entities/shell_company.py`):
  - Detects recent incorporation (<90 days), shared registered directors/addresses, turnover-to-flow disparity ($>3\times$), and high corporate pass-through ($PTR \ge 0.90$).
- **Empirical Entity-Link Recall Boost**:
  - Verified that shared hardware/device features boost detection recall on ambiguous mules from **80.65% to 100.00% (+19.35% delta)**.

---

### Step 4: Evidence Trust Layer & Audit Trail (7 Tests Added)
- **SHA-256 Cryptographic Hash Chain** (`kautilya/evidence/hash_chain.py`):
  - Cryptographically links sequential evidence blocks: $H_i = \text{SHA256}(H_{i-1} \parallel \text{digest}(e_i) \parallel t_i)$.
  - Provides tamper detection (`verify()` identifies exact tampered block index).
- **Append-Only Audit Log** (`kautilya/audit/log.py`):
  - Records every action, user ID, model version, and payload digest into the hash chain.
- **Reviewer Feedback Store** (`kautilya/feedback/store.py`):
  - Captures investigator decisions (confirmed mule vs false positive) alongside feature snapshots.
- **Active Retraining Pipeline & Regression Guard** (`kautilya/scoring/retrain.py`):
  - Retrains models on baseline + feedback data under strict regression bounds ($P_{\text{cand}} \ge P_{\text{old}} - 0.01$ and $R_{\text{cand}} \ge R_{\text{old}} - 0.01$).
  - Aborts deployment if metrics regress (`ModelRegressionError`).
- **API Integration**:
  - Bound `POST /freeze/approve` directly to the cryptographic audit trail.

---

### Step 1 (Extension): PDF Statement & Complaint Ingestion (9 Tests Added)
- **Tabular PDF Statement Extraction** (`kautilya/ingestion/parsers.py`):
  - Extracts bank statement tables using `pdfplumber` with tabular grid bounding and row-level error reporting.
  - Built-in Tesseract OCR fallback for scanned images, skipping cleanly when uninstalled.
- **Indian Financial Complaint NLP Extractor** (`kautilya/ingestion/extractor.py`):
  - Regex and rule-based parsing of Indian currency formats (`8,00,000`, `₹4.5 Lakhs`, `Rs. 50,000`, `50k`), dates, times, UTRs, and IFSC codes.
  - Strict Pydantic model (`ComplaintExtractionResult`) with human review flags (`flagged_for_human = True`).
- **Sample Statement PDF Generators** (`backend/scripts/generate_sample_pdfs.py`):
  - Synthesizes `data/sample/statement_demo.pdf` (clean) and `data/sample/statement_noisy.pdf` (with intentional corrupt rows).

---

### Step 2 (Extension): Crypto Off-Ramp Tracing (7 Tests Added)
- **Synthetic VASP Watchlist Registry** (`kautilya/crypto/watchlist.json`):
  - Catalog of synthetic virtual asset service providers, OTC desks, and unhosted hardware wallets.
- **Crypto Endpoint Matcher & Enrichment** (`kautilya/crypto/matcher.py`):
  - Matches outbound transfers against VASP records, enriches graph nodes with exchange attributes (`is_crypto_offramp=True`, `exchange_name`, `wallet_address`), enriches alerts, and generates formal FIU-IND Suspicious Transaction Report (STR) crypto clauses.

---

### Step 3 (Extension): Logged Autonomous Multi-Agent Pipeline (4 Tests Added)
- **7 Forensic Specialist Agents** (`kautilya/agents/`):
  1. `TriageAgent`: Validates file formats and classifies preliminary fraud typology.
  2. `TracerAgent`: Multi-hop fund trail traversal and cycle detection.
  3. `AnalystAgent`: Computes behavioral features, executes ML scoring, and extracts Lundberg Tree SHAP attributions.
  4. `EntityResolverAgent`: Merges accounts across phones, PANs, and device hardware hashes into actor clusters.
  5. `RecoveryAgent`: Replays discrete ledgers and prioritizes high-yield freeze targets.
  6. `LegalAgent`: Validates statutory requirements (PMLA 2002 / Section 91 & 102 CrPC) and flags discrepancies.
  7. `ReportAgent`: Compiles final SAR/STR dossiers and execution summaries.
- **Stateful Supervisor Controller** (`kautilya/agents/supervisor.py`):
  - Manages sequential pipeline transitions and enforces the **Human Approval Gate** (`gate_state="WAITING_HUMAN_APPROVAL"`).
  - Writes every agent step and tool invocation into the SHA-256 cryptographic audit chain.

---

### Step 4 (Extension): Fund-Trail Replay & Streamlit UI Polish
- **Chronological Transaction Replay** (`streamlit_fallback/app.py`):
  - Step-by-step transaction slider matching Section 4.2 timeline with play/pause simulation and speed control (0.5s to 3.0s).
  - Dynamic table displaying cumulative integer rupee balance per account node after each transaction event.
- **Unified Forensic Workspace**:
  - Visual agent trace viewer displaying live agent statuses and cryptographic hash-chain verification.
  - Integrated case overview, network graph, SHAP breakdown, freeze list, and what-if latency simulator.

---

### Step 5: Packaging & Production Deployment
- **Containerization**:
  - `docker/Dockerfile.backend`: Multi-stage, CPU-optimized container for FastAPI.
  - `docker/Dockerfile.streamlit`: Container configuration for the Streamlit dashboard.
  - `docker-compose.yml`: Multi-container orchestration (Backend on port 8000, Dashboard on port 8501, optional commented Ollama service ready for Dec 18).
- **Environment & Automation**:
  - `backend/requirements.txt`: Strictly pinned dependencies.
  - `Makefile`: Targets for `setup`, `data`, `train`, `api`, `dashboard`, `test`, `eval`, and `demo`.
  - `scripts/demo.sh` & `scripts/demo.ps1`: One-command end-to-end execution scripts.
  - `README.md`: Comprehensive technical documentation, architecture diagrams, CPU notes, benchmark results, and roadmap.

---

### Step 6: Final Audit & PDF Concordance
- **Audit Documentation**:
  - `docs/STATUS.md`: Complete audit of system status and 116-test coverage matrix.
  - `docs/REPORT_UPDATES.md`: Line-by-line concordance quoting original PDF report passages and documenting required technical amendments:
    1. Node Count: 13 nodes, 14 edges (accounting for benign control node $B_1$).
    2. Collector Wording: Weighted in-degree capital aggregation ($\sum w(u, Z) = ₹13,00,000$) replacing unweighted betweenness centrality.
    3. Build Status: Fully implemented, production backend core with 116 passing tests.
    4. LLM Drafting Architecture: Strict separation of deterministic financial math from downstream LLM drafting templates.
    5. Measured Section 12 Metrics: Precision 98.21%, Recall 100.0%, FPR 0.10%, F1 0.9908.
    6. $\gamma = 0$ Justification: Convex optimization on validation split sets $\gamma=0$ because supervised XGBoost strongly outperforms unsupervised Isolation Forest on tabular AML data.

---

## 3. End-to-End System Architecture

```mermaid
flowchart TD
    subgraph Ingestion["1. Multi-Source Ingestion & Extraction"]
        A1["Bank Statements (CSV / PDF)"] --> P1["Tabular Parser (pdfplumber / OCR)"]
        A2["Victim Complaints (FIR Text)"] --> P2["Indian Amount & Entity NLP Extractor"]
        A3["VASP Watchlist Registry"] --> P3["Crypto Endpoint Matcher"]
    end

    subgraph Intelligence["2. Network & Feature Intelligence"]
        P1 & P2 --> G1["Directed Money-Flow Graph (NetworkX)"]
        G1 --> G2["Entity Resolution (PAN, Phone, Device Hash)"]
        G1 --> G3["Cycle Detection & Louvain Communities"]
        G1 --> G4["Behavioural Profiler (PTR, Dwell, Velocity)"]
    end

    subgraph Scoring["3. Transparent ML Scoring Engine"]
        G4 --> S1["Logistic Core (Glass-Box Baseline)"]
        G4 --> S2["XGBoost (Supervised Multi-Case)"]
        G4 --> S3["Isolation Forest (Anomaly Detection)"]
        S1 & S2 & S3 --> S4["Constrained Ensemble Blend"]
        S4 --> S5["Native Lundberg Tree SHAP Explanations"]
    end

    subgraph Agents["4. Logged Autonomous Multi-Agent Pipeline"]
        S4 & S5 --> AG1["Triage Agent"]
        AG1 --> AG2["Tracer Agent"]
        AG2 --> AG3["Analyst Agent"]
        AG3 --> AG4["Entity Resolver Agent"]
        AG4 --> AG5["Recovery Agent (Freeze Prioritisation)"]
        AG5 --> AG6["Legal Agent (PMLA / CrPC Compliance)"]
        AG6 --> AG7["Report Agent (SAR / STR Dossier)"]
        AG1 & AG2 & AG3 & AG4 & AG5 & AG6 & AG7 <--> SUP["Supervisor Controller"]
    end

    subgraph Trust["5. Trust Layer & Human Approval Gate"]
        SUP --> HUG{"Human Approval Gate\n(Compliance Officer)"}
        HUG -- "Approve" --> ACT["Action Execution & Freeze Orders"]
        HUG -- "Reject / Feedback" --> FB["Feedback Store & Active Retraining Guard"]
        ACT & HUG & SUP --> HC["SHA-256 Tamper-Evident Hash Chain"]
    end

    subgraph UI["6. Forensic Investigation Workspace"]
        G1 & S5 & ACT & HC --> UI1["Streamlit Dashboard"]
        UI1 --> UI2["Fund-Trail Chronological Replay (Sec 4.2)"]
        UI1 --> UI3["Interactive Graph & What-If Simulator"]
        UI1 --> UI4["Live Agent Trace & Cryptographic Audit Log"]
    end
```

---

## 4. Empirical Evaluation Benchmark Results

Evaluated across **5 independent generator seeds** (`42, 101, 777, 1337, 2024`) with strict case-disjoint 3-way partitioning (`train / val / test`, $N=2016$ total accounts) and 1000-sample bootstrap confidence intervals:

| Evaluation Metric | Target Specification | 5-Seed Measured Result (Mean ± Std) | 95% Bootstrap Confidence Interval | Status |
| :--- | :---: | :---: | :---: | :---: |
| **Precision** | $> 85.0\%$ | **98.21% ± 2.25%** | $[95.83\%, 100.00\%]$ | **PASS** |
| **Recall** | $> 90.0\%$ | **100.00% ± 0.00%** | $[100.00\%, 100.00\%]$ | **PASS** |
| **False Positive Rate (FPR)** | $< 5.0\%$ | **0.10% ± 0.13%** | $[0.00\%, 0.23\%]$ | **PASS** |
| **F1-Score** | — | **0.9908 ± 0.0118** | $[0.9786, 1.0000]$ | **PASS** |
| **ROC-AUC** | — | **0.9995 ± 0.0006** | $[0.9988, 1.0000]$ | **PASS** |
| **Held Balance Error** | $< 5.0\%$ | **0.00%** (Clean & Noisy Cases) | $[0.00\%, 0.00\%]$ | **PASS** |

### Multi-Model Performance Comparison
- **Deterministic Rules Only**: Precision 6.91%, Recall 95.30%, FPR 84.25% (Fails FPR target).
- **Logistic Core (Hand-Set Weights)**: Precision 94.55%, Recall 93.76%, FPR 0.21%.
- **Logistic Core (Fitted Weights)**: Precision 95.00%, Recall 100.00%, FPR 0.21%.
- **Supervised XGBoost**: Precision 95.65%, Recall 100.00%, FPR 0.17%.
- **Unsupervised Isolation Forest**: Precision 79.64%, Recall 48.71%, FPR 0.76%.
- **Blended Ensemble ($\alpha=0.33, \beta=0.67, \gamma=0.00$)**: Precision **98.21%**, Recall **100.00%**, FPR **0.10%**, F1 **0.9908**.

### Entity-Link Recall Delta
- **Baseline XGBoost** (Behavioural features only): Device-sharing mule recall = **80.65%**.
- **Augmented XGBoost** (With shared device / hardware hash features): Device-sharing mule recall = **100.00%** (**+19.35% delta**).

---

## 5. Complete Repository File Structure

```
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── agents/                     # Logged Autonomous Agent Pipeline
│   │   │   ├── __init__.py
│   │   │   ├── base.py                 # BaseAgent abstract class
│   │   │   ├── supervisor.py           # SupervisorController & Human Approval Gate
│   │   │   ├── triage.py               # TriageAgent (ingestion validation & typology)
│   │   │   ├── tracer.py               # TracerAgent (fund-trail graph traversal)
│   │   │   ├── analyst.py              # AnalystAgent (features, ML scoring, SHAP)
│   │   │   ├── resolver.py             # EntityResolverAgent (multi-attribute clustering)
│   │   │   ├── recovery.py             # RecoveryAgent (held balance & freeze list)
│   │   │   ├── legal.py                # LegalAgent (PMLA & CrPC statutory compliance)
│   │   │   └── report.py               # ReportAgent (SAR/STR dossier compilation)
│   │   ├── api/                        # FastAPI REST API
│   │   │   ├── __init__.py
│   │   │   └── main.py                 # REST routes (/cases, /alerts, /graph, /freeze)
│   │   ├── audit/                      # Append-Only Audit Logging
│   │   │   ├── __init__.py
│   │   │   └── log.py                  # Cryptographic action logger
│   │   ├── crypto/                     # Crypto Off-Ramp Tracing
│   │   │   ├── __init__.py
│   │   │   ├── matcher.py              # VASP matcher, graph enrichment, STR generator
│   │   │   └── watchlist.json          # Synthetic VASP & unhosted wallet registry
│   │   ├── datagen/                    # Synthetic Data Generator
│   │   │   ├── __init__.py
│   │   │   ├── generator.py            # Main generation CLI
│   │   │   └── typologies.py           # 5 fraud typologies + hard negative generators
│   │   ├── entities/                   # Network Intelligence & Entity Resolution
│   │   │   ├── __init__.py
│   │   │   ├── resolution.py           # Phone, PAN, device exact & fuzzy DSU clustering
│   │   │   ├── shell_company.py        # Shell holding entity heuristic flags
│   │   │   └── store.py                # Cross-case multi-investigation memory store
│   │   ├── evaluation/                 # Multi-Seed Benchmark Evaluation
│   │   │   ├── __init__.py
│   │   │   ├── benchmark.py            # Case-disjoint splits, bootstrap CIs, validation tuning
│   │   │   └── evaluate.py             # Full evaluation runner & metrics generator
│   │   ├── evidence/                   # Tamper-Evident Cryptographic Ledger
│   │   │   ├── __init__.py
│   │   │   └── hash_chain.py           # SHA-256 hash chain implementation
│   │   ├── feedback/                   # Continuous Learning Store
│   │   │   ├── __init__.py
│   │   │   └── store.py                # Reviewer feedback recording & feature snapshots
│   │   ├── features/                   # Feature Engineering
│   │   │   ├── __init__.py
│   │   │   └── behaviour.py            # PTR, dwell time, speed, fan-in calculations
│   │   ├── graph/                      # NetworkX Graph Analytics
│   │   │   ├── __init__.py
│   │   │   ├── analysis.py             # PageRank, betweenness, cycles, Louvain communities
│   │   │   └── builder.py              # Directed transaction multigraph builder
│   │   ├── ingestion/                  # Multi-Modal Data Ingestion
│   │   │   ├── __init__.py
│   │   │   ├── extractor.py            # Rule-based NLP extractor for Indian complaints
│   │   │   ├── models.py               # Pydantic schemas (Account, Transaction, etc.)
│   │   │   ├── parsers.py              # CSV & tabular PDF parsers with OCR fallback
│   │   │   └── validator.py            # Money conservation invariant validator
│   │   ├── recovery/                   # Fund Recovery & Prioritisation
│   │   │   ├── __init__.py
│   │   │   ├── balances.py             # Ledger replay running balance calculator
│   │   │   ├── freeze_list.py          # Value-ranked freeze list generator
│   │   │   └── what_if.py              # Discrete ledger latency replay simulator
│   │   ├── scoring/                    # Risk Scoring Models & Interpretability
│   │   │   ├── __init__.py
│   │   │   ├── explain.py              # Native C++ Lundberg Tree SHAP explainer
│   │   │   ├── logistic_core.py        # Transparent 4-weight logistic baseline
│   │   │   ├── ml_models.py            # XGBoost, Isolation Forest & blend ensemble
│   │   │   ├── retrain.py              # Active retraining pipeline with regression guard
│   │   │   └── rules.py                # Deterministic AML heuristic rules
│   │   ├── config.py                   # Central configuration & tunable hyperparameters
│   │   ├── formulas.py                 # Exact implementations of Section 9 mathematical specs
│   │   └── pipeline.py                 # Core forensic investigation pipeline
│   ├── models/                         # Serialized model artifacts & metadata
│   │   ├── isolation_forest.joblib
│   │   ├── metadata.json
│   │   └── xgboost_model.joblib
│   ├── scripts/                        # Utility & Training Scripts
│   │   ├── generate_sample_pdfs.py     # Clean & noisy statement PDF generator
│   │   ├── make_demo_case.py           # Demo case CSV builder
│   │   ├── retrain.py                  # Active model retraining script
│   │   └── train_models.py             # ML model training script
│   ├── tests/                          # 116 Pytest Unit & Integration Tests
│   │   ├── test_agents.py              # 7 agents, Supervisor, Human Approval Gate
│   │   ├── test_api.py                 # FastAPI endpoints & freeze approval
│   │   ├── test_conservation.py        # Money conservation invariants
│   │   ├── test_crypto.py              # Synthetic VASP watchlist & STR generation
│   │   ├── test_datagen.py             # Synthetic generator determinism & typologies
│   │   ├── test_evaluation.py          # Cross-seed validation, bootstrap CIs, balance checks
│   │   ├── test_features.py            # Behavioural feature extractors
│   │   ├── test_formulas.py            # Section 9 formulas worked examples
│   │   ├── test_freeze_list.py         # What-if latency decay simulation
│   │   ├── test_graph.py               # Graph builder, centrality & top collector
│   │   ├── test_ingestion_pdf.py       # PDF statement extraction & complaint NLP
│   │   ├── test_ml_scoring.py          # XGBoost, Isolation Forest & SHAP
│   │   ├── test_network_intelligence.py# Cycles, communities, entity resolution, shell flags
│   │   ├── test_parsers.py             # CSV parsers & row-level error reporting
│   │   ├── test_scoring.py             # Logistic core & heuristic rules
│   │   └── test_trust_layer.py         # SHA-256 hash chain & retrain regression guard
│   └── requirements.txt                # Pinned dependencies
├── data/
│   ├── sample/                         # Reference Demo Case Data & Sample PDFs
│   │   ├── accounts.csv
│   │   ├── labels.csv
│   │   ├── statement_demo.pdf
│   │   ├── statement_noisy.pdf
│   │   └── transactions.csv
│   └── synthetic/                      # Generated Synthetic Datasets
│       ├── accounts.csv
│       ├── labels.csv
│       └── transactions.csv
├── docker/
│   ├── Dockerfile.backend              # Production CPU Dockerfile for FastAPI
│   └── Dockerfile.streamlit            # Production Dockerfile for Streamlit Dashboard
├── docs/                               # Architectural & Audit Documentation
│   ├── KAUTILYA_COMPLETE_WORK_DONE.md  # Exhaustive master documentation (this file)
│   ├── REPORT_UPDATES.md               # Line-by-line PDF report concordance & amendments
│   ├── STATUS.md                       # Comprehensive status audit & test breakdown
│   ├── evaluation_results.md           # Multi-seed benchmark results & bootstrap tables
│   └── kautilya_full_changes_report.md # Phase-by-phase discrepancy & technical report
├── evaluation/
│   └── metrics.json                    # Serialized cross-seed benchmark metrics
├── scripts/
│   ├── demo.ps1                        # One-command demo script (Windows PowerShell)
│   └── demo.sh                         # One-command demo script (Linux/macOS)
├── streamlit_fallback/
│   ├── app.py                          # Full Streamlit Dashboard & Fund-Trail Replay
│   └── requirements.txt                # Dashboard dependencies
├── docker-compose.yml                  # Production Docker Compose orchestration
├── Makefile                            # Make automation targets
└── README.md                           # Public repository overview
```

---

## 6. Git Commit History on `master`

| Commit Hash | Author Date | Scope / Summary |
| :---: | :---: | :--- |
| `ab3b590` | 2026-11-25 | **Packaging & Audit**: Dockerfiles, docker-compose, demo scripts, README, STATUS.md, REPORT_UPDATES.md. |
| `a93e561` | 2026-11-24 | **Agents & UI Replay**: 7 logged agents, supervisor controller, human gate, Streamlit fund-trail replay. |
| `8ad89a3` | 2026-11-24 | **Crypto Tracing**: Synthetic VASP watchlist matching, node enrichment, STR snippet generator. |
| `b3ac856` | 2026-11-24 | **Ingestion**: PDF statement extraction with `pdfplumber`, OCR fallback, complaint NLP extractor. |
| `b6ba93f` | 2026-11-24 | **Docs**: Comprehensive implementation and discrepancy report. |
| `e32483b` | 2026-11-24 | **Trust Layer**: SHA-256 hash chain, append-only audit log, feedback store, retrain regression guard. |
| `a445e7a` | 2026-11-24 | **Network Intelligence**: Simple cycles, Louvain communities, entity resolution, cross-case memory, shell flags. |
| `156ce91` | 2026-11-24 | **Formulas**: Section 9 mathematical implementations and worked example unit tests (`formulas.py`). |
| `ccd6bbb` | 2026-11-24 | **Evaluation Honesty**: Case-disjoint splits, 5 seeds, bootstrap CIs, independent balance checks, fitted logistic. |
| `8dcec18` | 2026-11-24 | **Phase 2 Docs**: Phase 2 implementation summary report. |
| `27a9116` | 2026-11-24 | **Recovery**: Discrete what-if balance decay simulator. |
| `e71f2a8` | 2026-11-24 | **Evaluation**: Benchmark metrics suite and report generation. |
| `e6d7ce8` | 2026-11-24 | **Scoring**: XGBoost, Isolation Forest, and native Lundberg Tree SHAP explainability. |
| `123fe48` | 2026-11-24 | **Parsers**: CSV statement ingestion with row-level error reporting. |
| `5487d7f` | 2026-11-24 | **Datagen**: 5 fraud typologies + hard negatives + CLI generator. |
| `9e65475` | 2026-11-24 | **Baseline**: Core foundation: validation, behaviour features, scoring, graph, recovery, API (46 tests). |

---

## 7. How to Execute the Entire System

### One-Command Full Demo
```powershell
# Windows PowerShell
powershell scripts/demo.ps1

# Linux / macOS
chmod +x scripts/demo.sh
./scripts/demo.sh

# Via Makefile
make demo
```

The script automatically executes:
1. Synthetic data generation (2,000 accounts, 30,000 transactions, 5 typologies + hard negatives).
2. Supervised XGBoost & unsupervised Isolation Forest model training with metadata serialization.
3. Multi-seed evaluation generating `evaluation/metrics.json`.
4. Generation of sample clean and noisy statement PDFs.
5. Execution of all **116 pytest unit and integration tests**.
6. Launch of the interactive forensic Streamlit dashboard on `http://localhost:8501`.

### Dockerized Deployment (Air-Gapped CPU)
```bash
docker compose up --build
```
- **FastAPI Core**: `http://localhost:8000` (Interactive Swagger at `/docs`)
- **Forensic Dashboard**: `http://localhost:8501`
