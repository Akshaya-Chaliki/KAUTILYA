![Kautilya War Room Header](docs/assets/kautilya-header.png)

# Kautilya: On-Premise AI Forensic Copilot for Banking Fraud & Money Layering

> **"Follow the money. Explain every step. Require human sign-off before action."**

[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104+-009688.svg)](https://fastapi.tiangolo.com)
[![Pytest Tests Passing](https://img.shields.io/badge/backend%20tests-243%20passing-brightgreen.svg)](backend/tests/)
[![Frontend Tests Passing](https://img.shields.io/badge/frontend%20tests-31%20vitest%20%2B%20e2e-brightgreen.svg)](frontend/src/__tests__/)
[![Architecture](https://img.shields.io/badge/Architecture-CPU%20Only%20%7C%20Air--Gapped-orange.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Kautilya** is an enterprise-grade, on-premise forensic investigation copilot engineered for commercial banks, Law Enforcement Agencies (LEAs), and Financial Intelligence Units (FIUs). It traces multi-layered mule account networks, detects circular layering loops and shell holding entities, scores illicit account nodes using explainable machine learning models, enriches off-ramp crypto transfers, and orchestrates actions via an autonomous multi-agent pipeline backed by an immutable SHA-256 cryptographic audit trail.

---

## Key Capabilities

1. **Multi-Source Ingestion & NLP Extraction**:
   - High-throughput CSV parsers for banking accounts and transaction ledgers with row-level validation.
   - Text-based PDF statement extraction via `pdfplumber` with tabular grid bounding and graceful OCR fallback (`pytesseract`).
   - Rule- and regex-based complaint narrative entity extractor supporting Indian currency formats (`8,00,000`, `₹4.5 Lakhs`, `Rs. 50,000`), IFSC codes, UTR identifiers, and timestamps.
2. **Network Intelligence & Entity Resolution**:
   - Directed multi-graph construction via NetworkX with money-conservation conservation validation.
   - Exact and fuzzy entity resolution resolving disparate accounts across phone numbers, PAN card numbers, and device hardware hashes into unified actor clusters.
   - Cycle detection (Johnson's algorithm) identifying circular trading and artificial volume loops.
   - Louvain community detection isolating autonomous money laundering sub-clusters.
   - Shell company heuristics flagging dormant accounts with sudden turnover surges.
3. **Transparent Hybrid ML Risk Scoring**:
   - **Logistic Base Core**: Glass-box logistic model based on pass-through ratios, velocity, dwell time, and fan-in degree ($b=-4.0, w=[2.5, 1.8, 1.2, 1.0]$).
   - **Supervised XGBoost**: Gradient-boosted decision trees trained with strict case-disjoint cross-validation preventing data leakage.
   - **Unsupervised Isolation Forest**: Outlier anomaly detection isolating novel money laundering behaviors.
   - **SHAP Local Explainability**: TreeExplainer calculating exact percentage contribution per feature for every scored account.
   - **Calibrated Ensemble Blend**: Constrained convex optimization ($\alpha \cdot R_{\text{LR}} + \beta \cdot R_{\text{XGB}} + \gamma \cdot R_{\text{IF}}$ subject to $\alpha+\beta+\gamma=1$).
4. **VASP / Crypto Off-Ramp Tracing**:
   - Matching outbound transfers against a synthetic Virtual Asset Service Provider (VASP) and unhosted crypto wallet watchlist.
   - Graph node enrichment and automated Suspicious Transaction Report (STR) / Suspicious Activity Report (SAR) narrative synthesis.
5. **Multi-Agent Pipeline & Trust Layer**:
   - 7 autonomous forensic agents (Triage, Tracer, Analyst, Entity Resolver, Recovery, Legal, Report) coordinated by a stateful Supervisor.
   - **Mandatory Human Approval Gate**: Cryptographically blocks all freezing orders, legal disclosures, or external actions until authorized by a credentialed compliance officer.
   - **SHA-256 Hash Chain**: Tamper-evident immutable ledger recording every pipeline decision, model score, and investigator approval.
   - Continuous active-learning feedback store with automated regression guard preventing model degradation upon retraining.
6. **Forensic Replay & Simulation**:
   - Step-by-step transaction chronological replay matching forensic timelines.
   - What-if freeze simulator evaluating capital recovery outcomes under variable response latencies.

---

## Architecture

```mermaid
flowchart TD
    subgraph Ingestion["1. Multi-Source Ingestion"]
        A1["Bank Statements (CSV / PDF)"] --> P1["Parser & Table Extractor"]
        A2["Victim Complaints (FIR / Text)"] --> P2["Indian Amount & Entity NLP Extractor"]
        A3["VASP Watchlist"] --> P3["Crypto Endpoint Matcher"]
    end

    subgraph Intelligence["2. Network & Feature Intelligence"]
        P1 & P2 --> G1["Directed Money-Flow Graph"]
        G1 --> G2["Entity Resolution (PAN, Phone, Device)"]
        G1 --> G3["Cycle Detection & Louvain Communities"]
        G1 --> G4["Behavioural Profiler (PTR, Dwell, Velocity)"]
    end

    subgraph Scoring["3. Transparent ML Scoring Engine"]
        G4 --> S1["Logistic Core (Glass-Box Baseline)"]
        G4 --> S2["XGBoost (Supervised Multi-Case)"]
        G4 --> S3["Isolation Forest (Anomaly Detection)"]
        S1 & S2 & S3 --> S4["Constrained Ensemble Blend"]
        S4 --> S5["SHAP Local Explanations"]
    end

    subgraph Agents["4. Logged Autonomous Agent Pipeline"]
        S4 & S5 --> AG1["Triage Agent"]
        AG1 --> AG2["Tracer Agent"]
        AG2 --> AG3["Analyst Agent"]
        AG3 --> AG4["Entity Resolver Agent"]
        AG4 --> AG5["Recovery Agent (Freeze Prioritisation)"]
        AG5 --> AG6["Legal Agent (PMLA / CrPC Notices)"]
        AG6 --> AG7["Report Agent (SAR / STR Dossier)"]
        AG1 & AG2 & AG3 & AG4 & AG5 & AG6 & AG7 <--> SUP["Supervisor Controller"]
    end

    subgraph Trust["5. Trust Layer & Human-in-the-Loop"]
        SUP --> HUG{"Human Approval Gate\n(Compliance Officer)"}
        HUG -- "Approve" --> ACT["Action Execution & Freeze Orders"]
        HUG -- "Reject / Feedback" --> FB["Feedback Store & Active Retraining"]
        ACT & HUG & SUP --> HC["SHA-256 Tamper-Evident Hash Chain"]
    end
```

---

## Quick Start: One-Command Run

To run the entire pipeline end-to-end (synthetic data generation, model training, cross-seed evaluation, sample PDF creation, full test suite, and launch the forensic dashboard):

### Windows (PowerShell)
```powershell
powershell scripts/demo.ps1
```

### Linux / macOS
```bash
chmod +x scripts/demo.sh
./scripts/demo.sh
```

### Via Makefile
```bash
make demo
```

The script runs the complete test suite (222 passing unit and integration tests) and launches the interactive dashboard at `http://localhost:8501`.

---

## Installation & Setup

### Prerequisites
- Python 3.11+
- Node.js 20+ (Optional, for upcoming React production frontend)
- Git

### 1. Clone & Set Up Virtual Environment

```bash
git clone https://github.com/your-org/kautilya.git
cd Kautilya

# Create and activate Python virtual environment
python -m venv venv
# On Linux / macOS:
source venv/bin/activate
# On Windows:
.\venv\Scripts\Activate.ps1

# Install pinned dependencies
pip install -r backend/requirements.txt
```

### 2. Standalone Service Execution

#### Start FastAPI Backend Engine:
```bash
cd backend
uvicorn kautilya.api.main:app --reload --host 0.0.0.0 --port 8000
```
Swagger UI interactive API documentation will be available at `http://localhost:8000/docs`.

#### Start Production React 18 + Cytoscape.js Frontend (Recommended):
```bash
cd frontend
npm install
npm run dev      # Vite dev server on http://localhost:5173 (proxies /api -> :8000)
# Tests:
npm test         # Vitest + React Testing Library unit/component suite
npm run test:e2e # Playwright end-to-end smoke test
```

#### Start Streamlit Forensic Fallback Dashboard:
```bash
cd streamlit_fallback
streamlit run app.py
```
Open `http://localhost:8501` to view the Streamlit fallback workspace.

### 3. Docker Deployment (Containerized)

Kautilya includes production Docker configurations for fully containerized, air-gapped CPU deployments:

```bash
docker compose up --build
```
- **Backend API**: `http://localhost:8000`
- **Production React Frontend (nginx)**: `http://localhost:8080` (`5173` in local Vite dev mode)
- **Streamlit Fallback**: `http://localhost:8501`

---

## CPU-Only Architecture & Air-Gapped Operation

Kautilya is explicitly architected to operate on **commodity enterprise CPU infrastructure** without external network dependencies or GPU hardware:

- **Zero GPU Dependency**: XGBoost and Isolation Forest models leverage OpenMP CPU parallelism. Model scoring takes under 15 milliseconds for networks of 2,000+ accounts.
- **Fast Local Explainability**: Tree-based SHAP computations run using optimized C++ TreeExplainer algorithms directly in RAM.
- **Integer Arithmetic for Financial Integrity**: All transaction quantities, balances, and recoverable allocations are computed strictly in **integer Indian rupees (`int`)**, eliminating floating-point rounding errors.
- **Air-Gapped & Secure**: No external API keys or cloud calls are executed at runtime. All telemetry, model artifacts, and audit trails reside locally.

---

## Benchmark Evaluation Results

Kautilya's models are evaluated across **5 independent generator seeds** and case-disjoint splits to guarantee zero data leakage between training and testing sets.

| Metric | Target | Measured Result | Status |
| :--- | :---: | :---: | :---: |
| **Precision** | > 85.0% | **98.21% ± 2.25%** (95% CI: 95.83% - 100.0%) | **PASS** |
| **Recall** | > 90.0% | **100.00% ± 0.00%** (95% CI: 100.0% - 100.0%) | **PASS** |
| **False Positive Rate (FPR)** | < 5.0% | **0.10% ± 0.13%** (95% CI: 0.00% - 0.23%) | **PASS** |
| **F1-Score** | - | **0.9908 ± 0.0118** | **PASS** |
| **ROC-AUC** | - | **0.9995 ± 0.0006** | **PASS** |
| **Recoverable Amount Error** | < 5.0% | **0.00%** (Verified on clean & noisy test typologies) | **PASS** |

Detailed cross-seed metrics, confusion matrices, and rule precision logs are documented in [`docs/evaluation_results.md`](docs/evaluation_results.md).

---

## System Components & Directory Layout

```
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── agents/          # 7 Logged Autonomous Agents + Supervisor Controller
│   │   ├── api/             # FastAPI REST endpoints (/cases, /alerts, /freeze, /graph)
│   │   ├── copilot/         # Natural-language copilot (keyword/intent graph queries)
│   │   ├── crypto/          # Synthetic VASP watchlist & crypto off-ramp tracing
│   │   ├── datagen/         # Synthetic data generator (layering, circular, fan-in/out, UPI)
│   │   ├── entities/        # Entity resolution (PAN, phone, device, SIM bipartite)
│   │   ├── evaluation/      # Multi-seed evaluation, bootstrap CIs, validation tuning
│   │   ├── evidence/        # Merkle tree evidence bundles & SHA-256 hash chain
│   │   ├── features/        # Graph & behavioural feature extractors (PTR, velocity)
│   │   ├── federated/       # Federated learning simulation (FedAvg) & GNN comparison
│   │   ├── feedback/        # Active learning feedback store
│   │   ├── graph/           # NetworkX multigraph, cycle detection, Louvain clustering
│   │   ├── ingestion/       # CSV & PDF statement parsers + Indian complaint NLP
│   │   ├── network/         # Entity resolution (PAN, phone, device hash) & memory
│   │   ├── recovery/        # Held-balance calculation, freeze prioritisation & what-if
│   │   ├── scoring/         # Logistic core, XGBoost, Isolation Forest, SHAP explainability
│   │   ├── trust/           # SHA-256 hash chain, audit log, active retraining guard
│   │   ├── config.py        # Central configuration & tunable hyperparameters
│   │   └── formulas.py      # Mathematical implementations verified against project spec
│   ├── scripts/             # Training, PDF generation, and retraining utilities
│   ├── tests/               # 222 comprehensive unit, regression, and gate tests
│   └── requirements.txt     # Pinned Python package dependencies
├── data/
│   ├── sample/              # Ground-truth demo case CSVs and sample statement PDFs
│   └── synthetic/           # Generated synthetic datasets (accounts, txns, labels)
├── docker/
│   ├── Dockerfile.backend   # Multi-stage CPU Dockerfile for FastAPI engine
│   └── Dockerfile.streamlit # Container definition for Streamlit dashboard
├── docs/                    # Architectural specs, evaluation results, audit reports
├── scripts/
│   ├── demo.sh              # One-command demo execution script (Linux/macOS)
│   └── demo.ps1             # One-command demo execution script (Windows PowerShell)
├── streamlit_fallback/      # Interactive Streamlit forensic investigation workspace
├── docker-compose.yml       # Production Docker Compose orchestration
├── Makefile                 # Make automation targets
└── README.md                # Comprehensive documentation
```

---

## Limitations & Current Assumptions

1. **Synthetic VASP Watchlist**: Crypto off-ramp tracking currently references an onboarded synthetic registry of exchange deposit addresses and unhosted wallets (`backend/kautilya/crypto/watchlist.json`).
2. **Text-Based Statement PDFs**: Native PDF extraction expects structured tabular text. Scanned raster PDFs are routed through the Tesseract OCR fallback engine, which requires Tesseract system binaries installed on the host.
3. **English Complaint Texts (Stubs Note)**: The complaint NLP entity extractor currently processes English-language cybercrime narratives and FIR statements. Multi-lingual extraction (**Hindi and Telugu**) and on-premise **Ollama / Mistral-7B legal drafting** (`OllamaDrafter` stub raising `NotConfigured`) remain deferred to the Dec 18 release; deterministic `TemplateDrafter` handles all legal notices offline without LLM numerical generation.
4. **Deterministic Money Rules**: Financial calculations strictly forbid non-deterministic LLM generation; financial numbers are always retrieved directly from transactional databases.

---

## Roadmap: Dec 18 Release

The upcoming release expands Kautilya's multi-modal capabilities while strictly preserving the air-gapped CPU architecture:

- [ ] **On-Premise Local LLM Legal Drafting (Ollama / Mistral-7B)**:
  - Automated drafting of section 91/102 CrPC notices, FIU-IND Suspicious Transaction Reports (STRs), and bank lien requests.
  - Template-guarded prompting where all monetary amounts, account numbers, and timestamps are injected from verified database records.
  - Pre-configured service block ready in `docker-compose.yml`.
- [ ] **Multi-Lingual Complaint Extraction**:
  - Native NLP support for Indian regional complaint narratives in Hindi and Telugu.
- [ ] **Graph Neural Network (GNN) Topology Embeddings**:
  - Integration of lightweight PyTorch Geometric GraphSAGE embeddings for structural anomaly classification across multi-hop subgraphs.
- [ ] **Production React 18 + Cytoscape.js Frontend**:
  - Full-featured React dashboard with interactive canvas zooming, real-time node dragging, and multi-filter investigation panels.

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
