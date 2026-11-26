![Kautilya War Room Header](docs/assets/kautilya-header.png)

# KAUTILYA — Offline Cyber-Financial Forensics & Asset-Recovery Workbench

> **"Follow the money. Explain every step. Require human sign-off before action."**

[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104+-009688.svg)](https://fastapi.tiangolo.com)
[![React 18](https://img.shields.io/badge/React-18%20%7C%20TypeScript-61DAFB.svg)](frontend/)
[![Backend Tests](https://img.shields.io/badge/backend%20pytest-258%2F260%20passing-yellow.svg)](backend/tests/)
[![Frontend Tests](https://img.shields.io/badge/frontend%20vitest-49%2F49%20passing-brightgreen.svg)](frontend/src/__tests__/)
[![Architecture](https://img.shields.io/badge/Architecture-CPU%20Only%20%7C%20100%25%20Air--Gapped-orange.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Kautilya** is an offline, human-in-the-loop cyber-financial forensics and asset-recovery workbench built by **Team Clearly Cofused** for cyber-crime police units, Law Enforcement Agencies (LEAs), Financial Intelligence Units, and bank fraud teams. It ingests synthetic transaction ledgers (CSV or bank statement PDFs) and complaint narratives, traces stolen funds across mule accounts, shell companies, and crypto off-ramps, ranks held balances for emergency debit freeze, splits recovered funds to victims using exact rational fractions, seals actions in a tamper-evident SHA-256 & Merkle chain, and generates offline A4 PDF requisitions signed with cryptographic PKCS#7 digital signatures.

> **Read the Complete Documentation:** [**docs/KAUTILYA_FEATURES_AND_WORKFLOW.md**](docs/KAUTILYA_FEATURES_AND_WORKFLOW.md) (Plain-English walkthrough, "Operation Golden Hour" with verified runtime numbers, 26-feature manual, evaluation breakdown, corrections log, and 15 jury FAQs).
>
> **Synthetic Data & Legal Disclaimer:** All accounts, persons, banks, UPI handles, wallet addresses, and transactions in this repository are **100% synthetic demo data**. Statutory references and hold timers (`BNSS 2023 §106 & §94`, 90-day holds, `data/legal/*.txt` summaries) require independent legal review (`VERIFY WITH A LEGAL SOURCE`) prior to live operational use.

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

## The Problem & The Golden Hour

In **Operation Golden Hour** ([`data/sample/`](data/sample/)), five victims across five cities transfer **₹31,00,000** via UPI at **10:05**. Within **35–70 minutes**, mules wire funds via NEFT into shell companies, which consolidate **₹21,50,000** into collector **`Z`** (*Bluepeak Enterprises*) at **14:00**, before **₹18,00,000 (`58.06%`)** exits to a crypto off-ramp wallet at **16:30**—just **6 hours and 25 minutes** after the first theft.

Manual bank-statement reconciliation takes days, losing the window to freeze the remaining **₹13,00,000 (`41.94%`)** sitting inside Indian banks and making multi-victim refund apportionment error-prone. **Kautilya** automates tracing, scoring, freeze ranking, exact refund allocation, and court-ready PDF documentation offline in seconds.

---

## System Architecture & Pipeline

Kautilya follows four deterministic engineering principles ([`docs/KAUTILYA_FEATURES_AND_WORKFLOW.md`](docs/KAUTILYA_FEATURES_AND_WORKFLOW.md#5-key-design-choices--why-they-were-made)):
1. **Zero LLM math or hallucination** — runtime scoring, rupee math, and draft templates execute deterministically in Python (`OllamaDrafter` raises `NotConfigured` and is guarded by `OutputValidator`).
2. **Exact integer-rupee & rational-fraction accounting** — balances stay in integer rupees and multi-victim refunds use Python `fractions.Fraction` + largest-remainder rounding.
3. **Human approval gate** — only an authenticated **`supervisor`** can approve freezes, extend hold deadlines, or apply PKCS#7 signatures.
4. **100% offline / air-gapped** — zero external APIs, cloud LLMs, or web fonts (`DejaVuSans` TTFs bundled locally for A4 PDFs).

```mermaid
flowchart TD
    A["Intake: CSV, Bank PDF (pdfplumber), or Complaint Text (Regex)"] --> B["Validation & Money Conservation Check"]
    B --> C["Behavioural Features (ptr, dwell, speed, fan_in)"]
    C --> D["Risk Scoring: Logistic Core (Runtime Default) / ML Blend + Rules"]
    D --> E["Directed Money-Flow Graph (NetworkX + Centrality + Communities)"]
    E --> F["Entity Resolution (Device/Phone/IP/Shell) & Crypto Watchlist"]
    F --> G["Recovery Engine: Freeze Priority + Refund Attribution + What-If + Hold Timer"]
    G --> H{"Human Approval Gate (Supervisor Role Required)"}
    H -- "Blocked (Viewer / Investigator)" --> I["Read-Only Masked / Draft Reports Only"]
    H -- "Approved by Supervisor" --> J["Legal Agent (BNSS Drafts) + Report Agent"]
    J --> K["SHA-256 Audit Hash Chain & Merkle Evidence Root"]
    K --> L["A4 ReportLab PDFs + pyHanko PKCS#7 Digital Signature"]
```

### How the 7 Specialized Agents Work Together

`Supervisor` ([`backend/kautilya/agents/supervisor.py`](backend/kautilya/agents/supervisor.py)) executes Agents 1–5 deterministically and halts unconditionally at `AWAITING_APPROVAL` until a **`supervisor`** releases Agents 6–7:

```mermaid
flowchart LR
    T["1. Triage (Ingest & Conservation)"] --> TR["2. Tracer (Graph & Collector)"]
    TR --> AN["3. Analyst (Features & Scoring)"]
    AN --> ER["4. Entity Resolver (Device & Shell)"]
    ER --> RC["5. Recovery (Freeze Priority & Gate)"]
    RC --> HS{"Supervisor Approval Gate"}
    HS --> LG["6. Legal (BNSS §106/§94 & STR)"]
    LG --> RP["7. Report (Case Closure & Summary)"]
```

| Order | Agent | Responsibility | Module / Scoped Logic |
| :---: | :--- | :--- | :--- |
| **1** | **TriageAgent** | Validates ledgers and verifies money conservation | `ingestion/validator.py` |
| **2** | **TracerAgent** | Builds directed NetworkX graph and matches crypto watchlist | `graph/builder.py`, `crypto/matcher.py` |
| **3** | **AnalystAgent** | Computes behavioural features, risk score, and rule flags | `features/behaviour.py`, `scoring/` |
| **4** | **EntityResolverAgent** | Clusters shared phone/device/IP/VPA/director links and shell anomalies | `entities/resolution.py`, `shell_company.py` |
| **5** | **RecoveryAgent** | Ranks freeze candidates (`balance × risk / 100`) and halts at `AWAITING_APPROVAL` | `recovery/freeze_list.py` |
| **Gate** | **Human Supervisor** | Mandatory `POST /cases/{id}/freeze/approve` (`X-Kautilya-Role: supervisor`) | `api/roles.py`, `audit/log.py` |
| **6** | **LegalAgent** | Drafts BNSS 2023 (§106 & §94) requisitions and FIU STR snippets (`VERIFY`) | `agents/agents.py` |
| **7** | **ReportAgent** | Compiles forensic summary and marks investigation closed | `agents/agents.py`, `reports/` |

---

## Prototype Built (Verified End-to-End System)

### 1. Canonical Demo Case ("Operation Golden Hour")
- **Topology (`data/sample/`):** **`13` nodes, `14` edges** (`5` victims `V1–V5`, `4` mules `A1–A4`, `2` shell companies `CO_X`, `CO_Y`, `1` central collector `Z` / *Bluepeak Enterprises*, `1` crypto off-ramp `OFFRAMP` / *CoinHaven Exchange*).
- **Money Conservation:** `₹31,00,000` victim outflow = `₹18,00,000` off-ramp exit (`T14` at `16:30`) + **`₹13,00,000` (`41.94%`) held** across 6 bank accounts (`conserved = True`).
- **Live Risk Scoring (`use_ml=False` runtime default):** `A1` (`96.10` HIGH), `A2` (`93.18` HIGH), `A3` (`91.09` HIGH), `A4` (`90.16` HIGH), `CO_X` (`80.72` HIGH), `CO_Y` (`79.31` HIGH), `Z` (`48.41` MEDIUM), `OFFRAMP` (`2.23` LOW, flagged on Crypto Watchlist), `V1–V5` (`1.80` LOW).
- **Live Freeze Priority Queue (`priority = balance × risk / 100`):**
  1. `CO_Y` (`₹4,00,000` held -> priority `317,255.56`)
  2. `CO_X` (`₹3,00,000` held -> priority `242,168.45`)
  3. `Z` (`₹4,50,000` held -> priority `217,831.90`)
  4. `A1` (`₹50,000` -> `48,049.82`), `5. A3` (`₹50,000` -> `45,542.99`), `6. A4` (`₹50,000` -> `45,079.81`). (`A2` holds `₹0`.)
- **Victim Refund Attribution (`Traced pro-rata`, exact `Fraction` sum = `₹13,00,000`):** `V1: ₹3,24,397`, `V2: ₹3,04,122`, `V3: ₹2,00,000`, `V4: ₹2,68,518`, `V5: ₹2,02,963`.

### 2. Backend Engine (`backend/kautilya/` — FastAPI + Python 3.11+)
- **Ingestion & Presets:** 11 catalog presets (`demo_case`, 8 typology bundles, clean & noisy statement PDFs + FIR complaint), `pdfplumber` table parser with row-level errors, Indian currency/FIR regex extractor (`extractor.py`), and 10-typology synthetic generator (`POST /cases/generate`).
- **A4 Offline PDF & Cryptographic Signing (`reports/`):** 4 ReportLab A4 reports (**Freeze Request Letter** per bank, **Refund Attribution Report**, **Crypto Draft STR**, **Evidence & Audit Dossier**) featuring `DejaVuSans` `₹` glyphs, `Asia/Kolkata` IST timestamps, QR payload verification seals, server-enforced `viewer` PII masking, and **pyHanko** RSA-2048 PKCS#7 signatures (`POST /cases/{id}/reports/sign`, `POST /reports/verify`).
- **Recovery & Trust:** Hold deadline tracker (`90d` window / `15d` SHO alert — `VERIFY`), What-If delay curve (`what_if()`), append-only SHA-256 audit hash chain, Merkle tree bundler + CLI verifier (`backend/scripts/verify_bundle.py`), TF-IDF Legal RAG, and 5-intent regex Copilot.
- **260 Pytest Tests** across `26` test files (`258 passed, 2 failed` in `test_reports.py` under current `pdfplumber` rotated-watermark/cell assertions).

### 3. React 18 War Room Frontend (`frontend/` — TypeScript + Vite + Tailwind + Cytoscape.js)
- **Entry, RBAC & Chrome:** `HeroPage.tsx`, role-gated `LoginPage.tsx` (`Supervisor` / `Investigator` / `Viewer` via `X-Kautilya-Role`), Glassmorphism + `usePerformanceMode` (`prefers-reduced-transparency` fallback), `Ctrl/Cmd+K` Command Palette, live Golden-Hour leakage ticker, and Guided Demo tour.
- **12 Interactive Investigation Screens:**
  1. **Ingestion Studio (`IngestionStudio.tsx`)**: 11-preset vault, CSV/PDF/FIR upload, row diagnostics, and synthetic generator.
  2. **Alert Queue (`AlertQueue.tsx` & `NodeInspector.tsx`)**: Ranked account alerts, rule flags, SHAP attributions, and 3-column inspector.
  3. **Money-Flow Graph (`MoneyFlowGraph.tsx`)**: Cytoscape directed graph, collector detection (`Z`), communities, and path tracing.
  4. **Fund-Trail Replay (`FundTrailReplay.tsx`)**: Chronological frame-by-frame transaction animation and balance timeline.
  5. **Freeze & Hold Timer (`FreezeListPanel.tsx`, `WhatIfPanel.tsx`)**: Bank-grouped freeze table, What-If delay chart, 90-day hold countdowns/extensions, Freeze Letter PDF download & Supervisor approval/signing.
  6. **Victim Refunds (`VictimRefundsPanel.tsx`)**: 3-column summary/paths/report workspace comparing `Traced pro-rata` vs `Loss pro-rata` shares and downloading Attribution PDFs.
  7. **Agent Pipeline (`AgentPipelinePanel.tsx`)**: 7-agent execution trace and Supervisor approval gate status.
  8. **Evidence & Audit (`EvidenceAuditPanel.tsx`)**: SHA-256 hash chain, Merkle root, tamper/restore demo check, and Evidence Dossier PDF download/signing.
  9. **Crypto Watchlist (`CryptoWatchlistPanel.tsx`)**: Synthetic VASP off-ramp search/filter/sort (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`), upstream paths, Draft STR panel, and STR PDF export.
  10. **Investigation Copilot (`CopilotPanel.tsx`)**: Template/regex Q&A over live case state (no external or local LLM).
  11. **Legal RAG (`LegalRagPanel.tsx`)**: Offline TF-IDF retrieval over 5 statutory text summaries (`BNSS`, `BNS`, `PMLA`, `IT Act`, `FIU-IND`).
  12. **Network Timeline (`NetworkTimelinePanel.tsx`)**: Temporal transfer bursts and centrality leaderboard.

---

## Mathematical Foundations & Verified Benchmarks

- **Money Conservation:** `sum(victim_outflow) == sum(offramp_inflow) + sum(positive intermediary balances)` (`₹31,00,000 = ₹18,00,000 + ₹13,00,000`)
- **Behavioural Features:** `ptr = outflow / inflow`, `speed = exp(-dwell_minutes / 120)`, `fan_in = min(unrelated_senders / 5, 1)`
- **Logistic Core & Hybrid Blend:** `R_LR = 100 / (1 + exp(-z))`; hybrid blend `S = alpha*S_LR + beta*S_XGB + gamma*S_IF` (`0.25, 0.55, 0.20` in `config.py` / `models/metadata.json`; live API defaults to `use_ml=False`)
- **Freeze Priority:** `priority = balance * risk_score / 100`
- **Hash Chain:** `H_i = SHA256(H_{i-1} + digest(e_i) + t_i)`

### 5-Seed Synthetic Evaluation (`backend/evaluation/metrics.json`, `data/synthetic/`, 2,016 accounts / 30,000 txns per seed)

| Scoring Method | Precision (Mean ± SD) | Recall (Mean ± SD) | F1 Score (Mean ± SD) | FPR (Mean ± SD) | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Rules Only** | 6.91% ± 1.13% | 95.30% ± 3.59% | 0.1287 ± 0.0201 | 84.25% ± 14.71% | Too noisy standalone |
| **Logistic Hand-Set** | 94.55% ± 10.91% | 93.76% ± 2.81% | 0.9393 ± 0.0701 | 0.21% ± 0.42% | Baseline |
| **Logistic Fitted** | 95.00% ± 10.00% | 100.00% ± 0.00% | 0.9714 ± 0.0572 | 0.21% ± 0.42% | Strong |
| **XGBoost Only** | 95.65% ± 8.70% | 100.00% ± 0.00% | 0.9756 ± 0.0488 | 0.17% ± 0.35% | Strong |
| **Isolation Forest Only** | 79.64% ± 10.08% | 48.71% ± 9.67% | 0.5942 ± 0.0776 | 0.76% ± 0.33% | Anomaly complement |
| **Hybrid Blend (LR + XGB + IF)** | **98.21% ± 2.25%** | **100.00% ± 0.00%** | **0.9908 ± 0.0115** | **0.10% ± 0.13%** | **PASS (>85% P, >90% R, <5% FPR)** |

*Known Evaluation Caveats:* (1) Validation tuning inside `metrics.json` selected higher Isolation Forest weights (`gamma = 0.55–0.70`) than shipped `metadata.json` (`0.20`); (2) `xgboost_model.joblib` was trained on the 5 baseline `typologies.py` classes rather than newer `upi_typologies.py` classes (`upi_collect` recall drops to `80.0%` under ML blend vs `100.0%` LR, while ML blend lowers hard-negative FPR from `2.92%` to `0.00%` and raises `layering` recall from `84.38%` to `100.0%`); (3) `evaluate.py`'s `independent_held_balances_check` shows `177.66%–273.19%` divergence on 3 layering cases due to a script mismatch comparing mule-only vs all-account freeze sums.

---

## Quick Start & Verification

### 1. Setup & Local Signing Certificate
```powershell
# Backend setup + RSA-2048 self-signed PKCS#12 demo certificate (required for PDF signing)
cd backend
pip install -r requirements.txt
python -m kautilya.reports.setup_cert

# Frontend setup
cd ..\frontend
npm install
```

### 2. Run Locally
```powershell
# Terminal 1 — FastAPI Backend (http://127.0.0.1:8000)
cd backend
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — React + Vite Frontend (http://127.0.0.1:5173)
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

*(Alternate demo UI: `cd backend && streamlit run ../streamlit_fallback/app.py`; or Docker: `docker compose up --build` for UI on `:8080` and API on `:8000`.)*

### 3. Run Tests & Reproduce Benchmarks
```powershell
# Backend Pytest (260 tests across 26 files; note 2 test_reports.py assertions currently fail)
cd backend
python -m pytest -q

# Reproduce 5-seed evaluation benchmark (run from backend/ with full module path)
python -m kautilya.evaluation.evaluate

# Frontend Vitest (12 files, 49 tests) & Production Build
cd ..\frontend
npx vitest run --reporter=basic
npm run build

# Playwright E2E Smoke Test (with backend + frontend running)
npx playwright test --reporter=list
```

---

## Repository Structure

```
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── agents/          # 7 Specialized Agents + Supervisor Gate Controller
│   │   ├── api/             # FastAPI routes (main.py, ingestion_routes.py, report_routes.py, roles.py, schemas.py)
│   │   ├── audit/           # Append-only audit log
│   │   ├── copilot/         # Deterministic 5-intent regex/template Copilot
│   │   ├── crypto/          # Synthetic VASP watchlist (4 fictional entries) & matcher
│   │   ├── datagen/         # 10-typology fraud generators + camouflage + hard negatives
│   │   ├── drafting/        # Legacy template stubs (superseded by reports/ + llm/base.py)
│   │   ├── entities/        # Entity resolution (phone, device, IP, SIM, VPA, director) & shell flags
│   │   ├── evaluation/      # Cross-seed evaluation & bootstrap metrics
│   │   ├── evidence/        # SHA-256 hash chain & Merkle tree bundler
│   │   ├── features/        # Behavioural feature extractors
│   │   ├── federated/       # Offline FedAvg simulation & GNN comparison benchmarks
│   │   ├── feedback/        # Retrain feedback store
│   │   ├── graph/           # NetworkX graph, cycles, PageRank, betweenness, Louvain communities
│   │   ├── ingestion/       # CSV & pdfplumber parsers, complaint regex extractor, conservation check
│   │   ├── legal_rag/       # Offline TF-IDF statutory retriever
│   │   ├── llm/             # TemplateDrafter + numeric OutputValidator + stubbed OllamaDrafter
│   │   ├── recovery/        # Balances, freeze prioritization, what-if simulator, hold deadlines, refund attribution
│   │   ├── reports/         # ReportLab A4 PDF builder, DejaVuSans fonts, IST formatter, QR seal, pyHanko signing
│   │   └── scoring/         # Logistic core, XGBoost, Isolation Forest, SHAP explainer, rules, retrain guard
│   ├── models/              # Pre-trained joblib artifacts & metadata.json
│   ├── scripts/             # train_models.py, retrain.py, verify_bundle.py, generate_sample_pdfs.py
│   └── tests/               # 26 Pytest files (260 tests)
├── data/
│   ├── legal/               # 5 synthetic statutory summary .txt files
│   ├── sample/              # Operation Golden Hour CSVs, PDFs, & 8 test_cases/ bundles
│   └── synthetic/           # Multi-seed synthetic benchmark files
├── docker/                  # Dockerfiles & Nginx config
├── docs/                    # KAUTILYA_FEATURES_AND_WORKFLOW.md, evaluation_results.md, DPDP_DESIGN_NOTE.md, etc.
├── frontend/
│   ├── e2e/                 # Playwright smoke test (1 spec)
│   └── src/
│       ├── __tests__/       # 12 Vitest suites (49 tests)
│       ├── api/             # Typed API client & TypeScript schemas
│       ├── assets/          # Brand logo SVG & media
│       ├── components/      # 12 War Room screens + Inspector, CommandPalette, PeakChart, GlassBackdrop
│       ├── data/            # Synthetic entity directory
│       ├── hooks/           # useCaseData.ts state & API orchestration
│       ├── pages/           # Hero & Login wrappers
│       ├── styles/          # Design tokens (tokens.css)
│       └── utils/           # Indian rupee/IST formatting, RBAC, entity display, Performance Mode
├── scripts/                 # Demo & verification scripts
├── streamlit_fallback/      # Alternate lightweight Streamlit UI
├── docker-compose.yml
└── README.md
```

---

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
