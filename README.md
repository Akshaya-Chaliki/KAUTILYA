![Kautilya War Room Header](docs/assets/kautilya-header.png)

# KAUTILYA — The AI Investigator Copilot for Financial Crime

> **"Follow the money. Explain every step. Require human sign-off before action."**

[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104+-009688.svg)](https://fastapi.tiangolo.com)
[![React 18](https://img.shields.io/badge/React-18%20%7C%20TypeScript-61DAFB.svg)](frontend/)
[![Backend Tests](https://img.shields.io/badge/backend%20tests-243%20passing-brightgreen.svg)](backend/tests/)
[![Frontend Tests](https://img.shields.io/badge/frontend%20tests-44%20vitest%20%2B%20e2e-brightgreen.svg)](frontend/src/__tests__/)
[![Architecture](https://img.shields.io/badge/Architecture-CPU%20Only%20%7C%20100%25%20Air--Gapped-orange.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Kautilya** is an on-premise, air-gapped AI forensic investigator copilot built by **Team Clearly Cofused** for Indian cyber-crime units, Law Enforcement Agencies (LEAs), Financial Intelligence Units (FIU-IND), and bank AML/fraud teams. It traces multi-layered mule-account networks from victim complaints to shell companies and crypto off-ramps, explains every suspicion with SHAP attributions and Indian statutory citations, prioritizes **Golden-Hour** fund freezes, and seals every decision in a tamper-evident SHA-256 & Merkle audit chain.

---

## Team — Clearly Cofused

| Role | Name |
| :--- | :--- |
| **Team Leader** | **D. Manju Mukesh** |
| **Team Member** | **K. Sravani** |
| **Team Member** | **Ch. Akshaya** |
| **Team Member** | **T. Purnima** |
| **Team Member** | **A. Satya Sumanth** |
| **Team Member** | **J. Yasaswini** |

---

## The Problem & The "Refund Gap"

Cyber-fraud proceeds move through mule accounts, shell companies, and crypto off-ramps within hours (approx. **6 hours** in our canonical scenario), while manual bank statement reconciliation takes **3–7 days**.
- India reported **₹22,845.73 crore** in cyber-fraud losses in 2024 (up ~206% from ₹7,465.18 crore in 2023) across **36,37,288** incidents.
- Of roughly **₹8,690 crore** frozen through the golden-hour system, only **₹167 crore (~2%)** has been refunded to victims.
- **Core Bottleneck:** Not just detection, but tracing cross-bank networks in minutes, prioritizing where funds are still held, and producing court-admissible, tamper-evident evidence.

**Kautilya complements** existing national platforms (NCRP, CFCFRMS, Suspect Registry, MuleHunter.AI) and replaces none.

---

## Complete System Architecture & 10-Step Pipeline

Kautilya follows a 5-layer, 10-step architecture anchored by four strict engineering principles:
1. **The LLM never produces numbers** — all rupee amounts, balances, timestamps, and scores come deterministically from integer-rupee ledgers and Python formulas.
2. **Every score is explainable** — rules + classical ML + SHAP feature attributions + statutory Legal RAG citations.
3. **The human decides** — mandatory Supervisor Approval Gate before any freeze or external action.
4. **Data stays on-premise** — CPU-only, 100% air-gapped, zero external API or CDN dependencies.

```mermaid
flowchart TD
    subgraph S1["1. Data Sources & Multi-Modal Ingestion (Steps 1–2)"]
        D1["Bank Statements (CSV / PDF / OCR)"] --> I1["Parsers & pdfplumber + Tesseract"]
        D2["Victim Complaints (FIR / Text)"] --> I2["Indian Currency, IFSC & UTR Extractor"]
        D3["VASP / Crypto Watchlists & KYC"] --> I3["Validation & Money-Conservation Check"]
    end

    subgraph S2["2. Network & ML Intelligence (Steps 3–6)"]
        I1 & I2 & I3 --> N1["Directed Money-Flow Graph (NetworkX)"]
        N1 --> N2["Entity Resolution (Phone, PAN, Device/SIM)"]
        N1 --> N3["Cycle Detection, PageRank & Betweenness"]
        N1 --> N4["Behavioural Profiler (PTR, Dwell Time, Fan-In)"]
        N4 --> M1["Logistic Core + XGBoost + Isolation Forest"]
        M1 --> M2["SHAP Local Explanations"]
    end

    subgraph S3["3. Recovery, Legal RAG & Agents (Steps 7–8)"]
        M2 & N3 --> R1["Golden-Hour Engine (Held Balances & Freeze Priority)"]
        R1 --> R2["What-If Delay Simulator (0h–8h Leakage Curve)"]
        M2 --> L1["TF-IDF Legal RAG (PMLA, BNS, BNSS, IT Act, FIU-IND)"]
        R1 & L1 --> AG["7 Logged Agents + Supervisor Controller"]
    end

    subgraph S4["4. Investigator War Room & Trust Layer (Steps 9–10)"]
        AG --> HG{"Human Approval Gate\n(Supervisor Clearance)"}
        HG -- "Approve Freeze" --> HC["SHA-256 Hash Chain + Merkle Root QR"]
        HG -- "Verified Outcome" --> FB["Feedback Store & Regression-Guarded Retraining"]
    end
```

### Layer-to-Pipeline Mapping

| Layer | Pipeline Steps | Core Modules |
| :--- | :--- | :--- |
| **Ingestion** | Steps 1–2 | CSV parser, `pdfplumber` PDF extractor + OCR fallback, Indian FIR/complaint extractor, duplicate & money-conservation check |
| **Intelligence** | Steps 3–7 | Behavioural features (`PTR`, dwell time, fan-in), Rules engine, Logistic core + XGBoost + Isolation Forest + SHAP, PageRank/Betweenness/Cycles, Entity Resolution, Golden-Hour freeze prioritization |
| **Investigator** | Steps 8–9 | TF-IDF Legal RAG, template-guarded STR & freeze-letter drafting, React 18 War Room (11 screens), allow-listed NL Copilot, SHA-256 + Merkle evidence chain |
| **Feedback Store** | Step 10 | Verified investigator decisions stored for hold-out validated retraining with regression guard |

---

## How the 7 Specialized Agents Work Together

Kautilya orchestrates **7 specialized agents** under a stateful **Supervisor Controller** (`backend/kautilya/agents/`). Every agent only accesses the tools scoped to its role, and every step/tool call is logged to the immutable audit trail before pausing at the **Human Supervisor Gate**.

```mermaid
flowchart LR
    T["1. Triage\n(Ingest & Classify)"] --> TR["2. Tracer\n(Graph & Collectors)"]
    TR --> AN["3. Analyst\n(ML + SHAP Scoring)"]
    AN --> ER["4. Entity Resolver\n(Device / SIM / KYC)"]
    ER --> LG["5. Legal\n(PMLA / BNS / IT Act RAG)"]
    LG --> RC["6. Recovery\n(Freeze Priority & What-If)"]
    RC --> RP["7. Report\n(STR & Freeze Letters)"]
    RP --> HS{{"Human Supervisor Gate\nApprove · Reject · Request Info"}}
```

| Order | Agent | Responsibility | Scoped Tools |
| :--- | :--- | :--- | :--- |
| **1** | **Triage** | Parses statements & complaints, classifies typology, runs conservation check | Ingestion parsers, validator |
| **2** | **Tracer** | Builds directed money-flow graph, traces hops, identifies central collector (`Z`) | NetworkX graph, PageRank, betweenness |
| **3** | **Analyst** | Evaluates hard rules + hybrid ML ensemble (`LR + XGB + IF`) + SHAP | Scoring engine, TreeExplainer |
| **4** | **Entity Resolver** | Links disparate mule accounts across phones, PANs, devices, SIMs, shell directors | Fuzzy matcher, bipartite device graph |
| **5** | **Legal** | Grounds findings in Indian statutes (`PMLA 2002`, `BNS`, `BNSS`, `IT Act 2000`, `FIU-IND`) | TF-IDF Legal RAG retriever |
| **6** | **Recovery** | Computes running balances, Golden-Hour freeze priority (`B × S / 100`), delay leakage | Balance tracker, What-If simulator |
| **7** | **Report** | Compiles freeze request letters, STR/SAR narrative, and Merkle evidence bundle | TemplateDrafter, hash chain, Merkle tree |
| **Gate** | **Human Supervisor** | Mandatory sign-off (`POST /freeze/approve`); nothing is frozen without supervisor approval | RBAC clearance (`supervisor`), SHA-256 audit log |

---

## Prototype Built (End-to-End Working System)

### 1. Canonical Demo Case ("Operation Golden Hour")
- **Topology:** `13` accounts (`5` victims `V1–V5`, `4` mules `A1–A4`, `2` layering companies `CO_X`, `CO_Y`, `1` central collector `Z` / *Bluepeak Enterprises*, `1` crypto off-ramp `OFFRAMP`), `14` transactions.
- **Money Conservation:** `₹31,00,000` victim inflow = `₹18,00,000` sent to crypto off-ramp + **`₹13,00,000` (`41.9%`) still recoverable** across 6 flagged accounts (`Z`, `CO_Y`, `CO_X`, `A1`, `A3`, `A4`).
- **Top Flagged Mule:** `A1` (*Rohit K. Yadav*) — Risk `96.1`, Pass-Through Ratio `0.968`.

### 2. Backend Engine (`backend/kautilya/` — FastAPI + Python 3.11+)
- **20+ REST API Endpoints:** Case loading, 11 ready-to-load presets (`demo_case`, 8 generated typology bundles under `data/sample/test_cases/`, 2 PDF/FIR presets), multi-modal upload (`POST /cases/upload`), 10-typology on-demand synthetic generator (`POST /cases/generate`), alerts, graph, node forensic detail, chronological replay, what-if simulator, supervisor-gated freeze approval, 7-agent trace, evidence Merkle/QR, crypto watchlist, allow-listed NL Copilot, and Legal RAG.
- **Strict Integer Rupee Math:** Zero floating-point drift in ledger balances or conservation checks.
- **243 Pytest Tests Passing** across unit, formula, conservation, ML, graph, agent, trust, ingestion, and API suites.

### 3. React 18 War Room Frontend (`frontend/` — TypeScript + Vite + Tailwind + Cytoscape.js)
- **Entry & Branding:**
  - **Hero Video Showcase (`HeroPage.tsx`)** with Enter War Room & 1-click Quick Demo launch.
  - **Minimal RBAC Login Gate (`LoginPage.tsx`)** with segmented roles (`Supervisor` / `Investigator` / `Viewer`), permission hints, and Quick Demo login.
  - **Glassmorphism Design System + Performance Mode (`usePerformanceMode`)** with automatic FPS guard, `prefers-reduced-transparency` fallbacks, and manual toggle.
  - **Single-Source Branding (`Logo.tsx`, `logo.svg`)** featuring the Kautilya hexagonal shield + speedometer dial mark.
- **11 Interactive Investigation Screens:**
  1. **Ingestion Studio (`IngestionStudio.tsx`)**: Searchable/filterable 11-case vault, multi-modal CSV/PDF/FIR upload with row-level error diagnostics, and 10-typology synthetic generator.
  2. **Alert Queue (`AlertQueue.tsx`)**: Ranked alerts defaulting to High Risk, plain-English explanations, sticky XAI Spotlight, and SHAP attribution bars.
  3. **Money-Flow Graph & 3-Column Node Inspector (`MoneyFlowGraph.tsx`, `NodeInspector.tsx`)**: Cytoscape SVG entity-card nodes, barycenter crossing-free lanes, animated flow trails, minimap, and a wide `90vw` focus-trapped 3-column forensic modal (`<EntitySnapshot />`, `<FlagReasoning />`, `<LegalCitations />`).
  4. **Fund-Trail Replay (`FundTrailReplay.tsx`)**: Step/speed (`0.5x`/`1x`/`2x`) transport, live SVG path map, UTR + IST transfer ledger, and cumulative balances.
  5. **Freeze & What-If Simulator (`FreezeListPanel.tsx`, `WhatIfPanel.tsx`, `FreezeLetterModal.tsx`)**: Manual vs. Kautilya hero comparison, `PeakChart` + glowing monotone cubic spline decay curve with cliff callouts, **Group by Bank** toggle, printable **Freeze Request Letter** modal with QR, and Supervisor-only **Approve All Freezes**.
  6. **Agent Trace (`AgentPipelinePanel.tsx`)**: 7-agent pipeline telemetry, step logs, and Human Approval Gate status.
  7. **Evidence & Audit (`EvidenceAuditPanel.tsx`)**: Immutable SHA-256 ledger, `8...6` copyable hashes, Merkle Root QR seal, client-side **Simulate Tampering / Restore**, and one-click **Export Court Dossier** modal (`Print / Save PDF`).
  8. **Crypto Watchlist (`CryptoWatchlistPanel.tsx`)**: Synthetic VASP/wallet matches and STR narrative previews.
  9. **Investigation Copilot (`CopilotPanel.tsx`)**: Allow-listed natural-language Q&A supporting both node IDs (`Z`) and entity display names (`Bluepeak Enterprises`), matched nodes, and query history.
  10. **Legal RAG (`LegalRagPanel.tsx`)**: Retrieved `PMLA`, `BNS`, `BNSS`, `IT Act`, and `FIU-IND` statutory chunks.
  11. **Network Timeline (`NetworkTimelinePanel.tsx`)**: Temporal burst & layering slider.
- **War Room Productivity Upgrades:**
  - **`Cmd+K` / `Ctrl+K` Command Palette (`CommandPalette.tsx`)** to jump to screens, search entities, switch scenarios, or toggle modes.
  - **Live Golden-Hour Clock (`TopHeader.tsx`)** showing elapsed time since case ingest, `₹/min` + `~₹/sec` leakage ticker, **`100% Air-Gapped`** badge, and **Quick Scenario Switch** menu.
  - **30-Second Guided Demo (`GuidedDemoOverlay.tsx`)** with offline `window.speechSynthesis` voice narration toggle.
  - **Realistic Synthetic Display Layer (`entity_directory.json`)** with fictional Indian people/companies/banks, masked accounts (`XXXX4821`), IFSCs, UPI handles, UTR refs, IST timestamps, and Viewer PII redaction.

---

## Mathematical Foundations & Verified Evaluation Metrics

- **Money Conservation:** $\sum_{v \in V} \text{in}_v = \sum_{o \in O} \text{out}_o + \sum_{a \in A} B_a$ (`₹31,00,000 = ₹18,00,000 + ₹13,00,000`)
- **Behavioural Features:** $\text{PTR}_a = O_a / I_a$, speed score $s_a = e^{-d_a / 120}$, fan-in $f_a = \min(n_{\text{unrelated}} / 5, 1)$
- **Hybrid Risk Score:** $S_a = \alpha R_a^{\text{LR}} + \beta R_a^{\text{XGB}} + \gamma R_a^{\text{IF}}$ ($\alpha + \beta + \gamma = 1$) with SHAP attribution $\phi_j$
- **Freeze Priority:** $P_a = B_a \times (S_a / 100)$ (`Z`: `4,50,000 × 0.94 = ₹4,23,000`)
- **Hash Chain:** $H_i = \text{SHA-256}(H_{i-1} \parallel \text{digest}(e_i) \parallel t_i)$

| Metric | Target | Measured Benchmark (`docs/evaluation_results.md`) | Status |
| :--- | :--- | :--- | :--- |
| **Precision** | > 85.0% | **98.21% ± 2.25%** (95% CI: 95.83% – 100.0%) | PASS |
| **Recall** | > 90.0% | **100.00% ± 0.00%** (95% CI: 100.0% – 100.0%) | PASS |
| **False Positive Rate (FPR)** | < 5.0% | **0.10% ± 0.13%** (95% CI: 0.00% – 0.23%) | PASS |
| **F1-Score** | — | **0.9908 ± 0.0118** | PASS |
| **ROC-AUC** | — | **0.9995 ± 0.0006** | PASS |
| **Recoverable Amount Error** | < 5.0% | **0.00%** | PASS |

---

## Quick Start & Verification

### 1. Run Locally (Development)
```powershell
# Terminal 1 — FastAPI Backend (http://127.0.0.1:8000)
cd backend
pip install -r requirements.txt
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — React 18 War Room Frontend (http://127.0.0.1:5173)
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### 2. Run via Docker Compose
```powershell
docker compose up --build
```
- Production UI (Nginx): `http://localhost:8080`
- FastAPI Backend: `http://localhost:8000`

### 3. Run All Tests
```powershell
# Backend Pytest (243 tests)
python -m pytest backend/tests/ -q

# Frontend Vitest (11 files, 44 tests) & Production Build
cd frontend
npx vitest run
npm run build

# Chrome Playwright E2E Smoke Test
npx playwright test --reporter=list
```

---

## Repository Structure

```
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── agents/          # 7 Specialized Agents + Supervisor Controller
│   │   ├── api/             # FastAPI REST endpoints (main.py, ingestion_routes.py, schemas.py)
│   │   ├── audit/           # Append-only audit logging
│   │   ├── copilot/         # Allow-listed NL graph query engine
│   │   ├── crypto/          # Synthetic VASP watchlist & STR narrative generator
│   │   ├── datagen/         # Synthetic 10-typology fraud case generator
│   │   ├── drafting/        # Template-guarded report & notice drafter
│   │   ├── entities/        # Entity resolution (PAN, phone, device/SIM, shell companies)
│   │   ├── evaluation/      # Cross-seed evaluation & bootstrap CIs
│   │   ├── evidence/        # SHA-256 hash chain & Merkle tree sealer
│   │   ├── features/        # Behavioural & graph feature extractors
│   │   ├── federated/       # FedAvg simulation & GNN vs XGBoost comparison
│   │   ├── feedback/        # Active-learning feedback store
│   │   ├── graph/           # NetworkX multigraph, cycles, PageRank, betweenness
│   │   ├── ingestion/       # CSV, pdfplumber PDF + OCR, Indian FIR extractors
│   │   ├── legal_rag/       # TF-IDF statutory retriever (PMLA, BNS, BNSS, IT Act)
│   │   ├── recovery/        # Running balances, freeze prioritisation & what-if simulator
│   │   └── scoring/         # Logistic core, XGBoost, Isolation Forest, SHAP, rules
│   ├── models/              # Trained joblib artifacts
│   └── tests/               # 243 Pytest unit & integration tests
├── data/
│   └── sample/              # Canonical demo CSVs + 8 pre-built test_cases/ bundles
├── docker/                  # Dockerfile.backend, Dockerfile.frontend, Dockerfile.streamlit, nginx.conf
├── docs/                    # KAUTILYA_PROJECT_REPORT.md, STATUS.md, evaluation_results.md
├── frontend/
│   ├── e2e/                 # Playwright end-to-end smoke test
│   └── src/
│       ├── __tests__/       # 11 Vitest suites (44 tests)
│       ├── api/             # Typed FastAPI client & TypeScript schemas
│       ├── assets/          # Single-source logo.svg
│       ├── components/      # 11 War Room screens + CommandPalette, PeakChart, GlassBackdrop
│       ├── data/            # entity_directory.json (synthetic display layer)
│       ├── hooks/           # useCaseData.ts
│       ├── styles/          # tokens.css
│       └── utils/           # format.ts, rbac.ts, entityDirectory.ts, performanceMode.ts
├── scripts/                 # One-command demo & verification scripts
├── docker-compose.yml
└── README.md
```

---

## Synthetic Data & Preserved Stubs

- **Synthetic Data Disclaimer:** All individuals, companies, banks, account numbers, IFSC codes, UPI handles, UTR references, and crypto wallet addresses in the demo are 100% synthetic.
- **Preserved Stubs:** `OllamaDrafter` (`NotConfigured` fallback to deterministic `TemplateDrafter`) and Hindi/Telugu complaint NLP extraction remain stubbed for a future milestone; the entire shipped pipeline executes deterministically offline on CPU.

---

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
