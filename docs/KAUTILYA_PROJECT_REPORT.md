# KAUTILYA — Complete Project Documentation & Engineering Report

> **Project Name:** KAUTILYA — AI-Powered Cyber-Fraud Investigation & Golden-Hour Recovery War Room  
> **Target Domain:** Indian Law Enforcement / Cyber Crime Cells / RBI / FIU-IND / CERT-In  
> **Runtime Profile:** 100% On-Premise · Air-Gapped · CPU-Only · Integer Indian Rupees (`₹`) · Synthetic Demo Data  
> **Repository Root:** `c:\Users\danni\OneDrive\Desktop\Kautilya`  
> **Active Branch:** `master` (latest commit `1734f2e`, plus latest working-tree enhancements)

---

## 1. Executive Summary

**Kautilya** is an offline, air-gapped cyber-fraud investigation and fund-recovery workbench designed around India's **Golden Hour** window—the critical first few hours after a financial fraud complaint when funds are rapidly layered across mule accounts (`A1–A4`) into shell/collector entities (`CO_X`, `CO_Y`, `Z`) and crypto off-ramps (`OFFRAMP`).

Unlike cloud-dependent LLM tools, Kautilya runs **100% locally on CPU** with **strict integer rupee (`int`) arithmetic**, **zero external API/CDN calls**, **deterministic SHA-256 chain-of-custody**, **Merkle root QR sealing**, **RBAC PII masking**, and **statutory RAG citations** (`PMLA 2002`, `BNS`, `BNSS`, `IT Act 2000`, `FIU-IND`).

### Canonical Demo Case Invariants ("Operation Golden Hour")
- **Graph Topology:** `13` accounts (`nodes`), `14` directed transactions (`edges`)
- **Total In System:** `₹31,00,000`
- **Total Recoverable (Golden Hour):** `₹13,00,000` (`41.9%` recovery share)
- **Top Collector:** `Z` (*Bluepeak Enterprises*)
- **Top Flagged Mule:** `A1` (*Rohit K. Yadav*) — Risk `96.1`, Pass-Through Ratio (PTR) `0.968`
- **High-Risk Flagged Accounts:** `6` (`A1–A4`, `CO_X`, `CO_Y`, `Z` / `OFFRAMP` cluster)

---

## 2. Complete Chronological Build History (From Scratch to Current)

### Phase A — Core Backend, ML Scoring, Trust Layer & Multi-Agent Engine (`e32483b` → `a57da9c`)
1. **Trust & Audit Layer (`e32483b`, `d8d4a22`, `b6ba93f`)**
   - Append-only **SHA-256 hash chain** (`backend/kautilya/evidence/hash_chain.py`) logging every pipeline and freeze event.
   - Feedback store and retrain regression guard (`backend/kautilya/feedback/store.py`, `backend/kautilya/scoring/retrain.py`).
   - Entity-link feature recall evaluation (`backend/evaluation/evaluate.py`).
2. **Multi-Modal Ingestion & Crypto Watchlist (`b3ac856`, `8ad89a3`, `a93e561`, `ab3b590`)**
   - CSV ledger + `pdfplumber` PDF bank statement extraction with OCR fallback + English complaint/FIR parser (`backend/kautilya/ingestion/`).
   - Synthetic VASP / crypto off-ramp watchlist matching & STR narrative generation (`backend/kautilya/crypto/`).
   - 7 logged autonomous agents orchestrated by a Supervisor with a mandatory **Human Approval Gate** (`backend/kautilya/agents/`).
   - Dockerfiles, `docker-compose.yml`, demo scripts, and baseline documentation (`README.md`, `docs/STATUS.md`).
3. **Blocks A–E Advanced Capabilities (`6878b90` → `a57da9c`)**
   - **Block A (`6878b90`):** TF-IDF **Legal RAG** over Indian statutory documents (`backend/kautilya/legal_rag/rag.py`), allow-listed read-only **Copilot Query Engine** (`backend/kautilya/copilot/`), and validated drafter interface (`backend/kautilya/drafting/`).
   - **Block B (`9c096fa`):** **Merkle Tree** evidence sealing (`backend/kautilya/evidence/merkle.py`), RBAC clearance (`supervisor` / `investigator` / `viewer`), PII masking, and DPDP design notes.
   - **Block C (`19012be`):** UPI fraud typologies, device/SIM bipartite entity-resolution graph, and camouflage testing.
   - **Block D (`e747e89`):** Federated learning simulation (`FedAvg`) and GNN structural features vs. XGBoost comparison (`backend/kautilya/federated/`).
   - **Block E (`9adf40d`, `a57da9c`):** Network timeline slider, GitHub Actions CI, `CHANGELOG.md`, `CLAIMS_VS_BUILT.md`.

### Phase B — Forensic APIs & React 18 War Room Screens 1–11 (`048808a` → `1eea746`)
4. **Read-Only Forensic & Screens 6–10 APIs (`048808a`, `b7ffaa2`)**
   - Added `/cases/{id}/accounts/{aid}`, `/replay`, `/what-if`, `/audit/verify`, `/agents`, `/evidence`, `/crypto`, `/copilot`, `/legal`.
   - Fixed Copilot `query_engine.py` for single-letter IDs (`Z`) and `24 hours` time windows.
5. **React 18 + TypeScript + Vite + Tailwind Frontend (`263c6c6` → `a7f6a15`)**
   - Implemented **11 interactive War Room screens**:
     1. Ingestion & Case Vault (`IngestionStudio`)
     2. Alert Queue (`AlertQueue`)
     3. Money-Flow Graph & Node Inspector (`MoneyFlowGraph`, `NodeInspector`)
     4. Fund-Trail Replay (`FundTrailReplay`)
     5. Freeze & What-If Simulator (`FreezeListPanel`, `WhatIfPanel`)
     6. Agent Trace (`AgentPipelinePanel`)
     7. Evidence & Audit (`EvidenceAuditPanel`)
     8. Crypto Watchlist (`CryptoWatchlistPanel`)
     9. Investigation Copilot (`CopilotPanel`)
     10. Legal RAG (`LegalRagPanel`)
     11. Network Timeline (`NetworkTimelinePanel`)
6. **Graph Visuals, Docker & E2E (`35ab2c1` → `1eea746`)**
   - Custom Cytoscape SVG entity-card nodes, barycenter crossing-free layout (`graphCardBuilder.ts`), animated flow dashes, minimap, dual Risk/PTR gauges.
   - Nginx reverse proxy (`docker/nginx.conf`), production frontend Dockerfile (`docker/Dockerfile.frontend`), and Chrome Playwright E2E smoke test (`frontend/e2e/smoke.spec.ts`).

### Phase C — Custom Ingestion Studio, RBAC Gate & UX Polish (`c345742` → `4a1e44c`)
7. **Multi-Typology Ingestion & RBAC Login (`c345742`, `319351a`)**
   - Added `POST /cases/upload`, `GET /cases/presets`, `GET /cases/presets/{id}/files`, `POST /cases/presets/{id}/load`, and `POST /cases/generate` (10 typologies).
   - Generated 8 pre-built typology bundles under `data/sample/test_cases/` while keeping canonical `data/sample/accounts.csv` and `transactions.csv` untouched.
   - Added RBAC Operator Login Gate (`LoginPage.tsx`).
8. **Calm Dark Cyan Design System & Second-Pass Polish (`e43a1f5`, `4fc94ac`)**
   - Single-pane scroll shell (`64px` sticky header, `48px` sticky 4-step stepper, sticky collapsible sidebar, `max-w-[1440px]` main scroll area).
   - Conditional KPI strip (full 4 cards on Alert Queue & Freeze; `40px` `SlimSummaryBar` elsewhere).
   - Fixed What-If immediate baseline cap to match `Total Recoverable` (`₹13,00,000`).
   - Added 30-second `GuidedDemoOverlay`, `CopyHash` (`8...6` truncated SHA-256 hashes), and `SkeletonLoader`.
9. **Realistic Synthetic Display Layer (`4a1e44c`)**
   - Created `frontend/src/data/entity_directory.json` + `entityDirectory.ts` + `EntityLabel.tsx` mapping all 13 demo IDs (`V1–V5`, `A1–A4`, `CO_X`, `CO_Y`, `Z`, `OFFRAMP`) to fictional Indian people/companies/banks, masked accounts (`XXXX4821`), IFSCs, UPI handles, UTR references, and IST timestamps.
   - Enforced Viewer PII masking (initials + last 4 digits) and Copilot display-name alias lookups (`"Bluepeak Enterprises"` → `Z`).

### Phase D — Judge-Ready Demo Features, Branding, Hero Video & Glassmorphism (`cbcd19c` → Current)
10. **Golden-Hour Demo Features (`cbcd19c`)**
    - Live **Golden-Hour Clock** in `TopHeader` (elapsed time + estimated leakage `₹/min`).
    - **Manual Response vs. Kautilya** hero comparison card on the Freeze page.
    - Client-side **Simulate Tampering** & **Restore** on Evidence & Audit (never mutates server data).
    - **Group by Bank** toggle + printable **Freeze Request Letter** modal (`FreezeLetterModal.tsx`) with case ID, accounts, amount, legal basis, timestamp, and QR seal.
11. **Single-Source Branding, Splash, Hero Video & PeakChart (`725ca87`, `51264f7`, `2631df5`, `1899a45`)**
    - Created single-source `Logo.tsx` (`mark`, `lockup`, `animated` variants), updated `logo.svg` to match the hexagonal shield + 5-tick speedometer dial mark, minimal `400px` `LoginPage`, `SplashScreen`, and `HeroPage` (`frontend/public/hero-kautilya.mp4`).
    - Integrated `shadcn` structure (`components.json`, `@/` alias) and `PeakChart` (`components/ui/peak-chart.tsx`) alongside a glowing monotone Steffen cubic spline decay chart in `WhatIfPanel.tsx`.
12. **Glassmorphism & Performance Mode (`1734f2e`)**
    - Full glassmorphic surface hierarchy (`--glass-1`, `--glass-2`, `--glass-3`, `--glass-solid`) with `GlassBackdrop.tsx` (3 drifting ambient orbs).
    - `usePerformanceMode` (`utils/performanceMode.ts`) with automatic FPS guard, `prefers-reduced-transparency` / `@supports not (backdrop-filter)` fallbacks, and manual toggle in the `Case` menu.
13. **Latest Working-Tree Enhancements (Post-`1734f2e`)**
    - **Hexagonal Shield-Dial Logo Redraw:** Synced `Logo.tsx` and `logo.svg` to the updated 6-vertex shield + speedometer geometry.
    - **`Cmd+K` / `Ctrl+K` Command Palette (`CommandPalette.tsx`):** Instant keyboard navigation across all 11 screens, directory entities (with Viewer masking), scenario switching, Guided Demo, and Performance Mode.
    - **Header Upgrades (`TopHeader.tsx`):** Added `100% Air-Gapped` pill, pulsing per-second leakage ticker (`~₹X/sec`), `⌘K` trigger, and **Quick Scenario Switch** inside the `Case` dropdown.
    - **What-If Chart Callouts (`WhatIfPanel.tsx`):** Added data-driven `Xh cliff starts` and `-X% at Xh` SVG badges directly on the decay spline.
    - **Offline Guided Demo Voice (`GuidedDemoOverlay.tsx`):** Added `window.speechSynthesis` narration toggle (`data-testid="guided-voice-toggle"`).
    - **Court-Ready Evidence Dossier (`EvidenceAuditPanel.tsx`):** Added **Export Court Dossier** modal with Merkle Root, QR seal, custody block summary, and **Print / Save PDF**.
    - **Wide 3-Column Node Inspector (`NodeInspector.tsx` refactored):** Replaced the narrow `440px` side drawer with a `90vw` (`max-w-[1400px]`, `max-h-[85vh]`) focus-trapped modal split into `<EntitySnapshot />`, `<FlagReasoning />`, and `<LegalCitations />` (`Evidence → Reasoning → Law`) with expandable statute snippets and responsive `1200px` / `768px` grid breakpoints.

---

## 3. System Architecture & Directory Map

```
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── agents/          # 7 autonomous investigation agents + Supervisor gate
│   │   ├── api/             # FastAPI main.py, ingestion_routes.py, schemas.py
│   │   ├── audit/           # Append-only audit logging
│   │   ├── copilot/         # Allow-listed NL graph query engine
│   │   ├── crypto/          # Synthetic VASP watchlist + STR generator
│   │   ├── datagen/         # Synthetic case & 10-typology generator
│   │   ├── drafting/        # Output-validated report drafter
│   │   ├── entities/        # Entity resolution (device/SIM, shell companies)
│   │   ├── evidence/        # SHA-256 hash chain + Merkle tree
│   │   ├── features/        # Behavioural feature engineering (PTR, dwell, burst)
│   │   ├── federated/       # FedAvg simulation + GNN vs XGBoost comparison
│   │   ├── feedback/        # Investigator feedback store
│   │   ├── graph/           # NetworkX money-flow graph builder & analysis
│   │   ├── ingestion/       # CSV, pdfplumber PDF + OCR, FIR complaint extractors
│   │   ├── legal_rag/       # TF-IDF statutory retriever (PMLA, BNS, BNSS, IT Act)
│   │   ├── recovery/        # Discrete replay balances & Golden-Hour freeze list
│   │   └── scoring/         # Logistic core, XGBoost, IsolationForest, SHAP, rules
│   ├── models/              # Trained joblib models (xgboost_model.joblib, isolation_forest.joblib)
│   ├── scripts/             # Training, demo bundle generation, verification scripts
│   └── tests/               # Pytest suite (243 tests)
├── data/
│   └── sample/              # Canonical demo CSVs + 8 test_cases/ typology bundles
├── docker/                  # Dockerfile.frontend, nginx.conf
├── docs/                    # STATUS.md, KAUTILYA_PROJECT_REPORT.md
└── frontend/
    ├── e2e/                 # Playwright smoke.spec.ts
    └── src/
        ├── __tests__/       # 11 Vitest suites (44 tests)
        ├── api/             # Typed API client & schemas
        ├── assets/          # logo.svg
        ├── components/      # 11 screens + common/, layout/, auth/, ui/peak-chart.tsx
        ├── data/            # entity_directory.json (synthetic display layer)
        ├── hooks/           # useCaseData.ts
        ├── styles/          # tokens.css
        └── utils/           # format.ts, rbac.ts, entityDirectory.ts, performanceMode.ts
```

---

## 4. Backend API Surface (`FastAPI`)

| Route | Method | Role / Purpose |
| :--- | :--- | :--- |
| `/health` | `GET` | Service health and version check |
| `/cases/demo` | `POST` | Load canonical Operation Golden Hour case |
| `/cases/presets` | `GET` | List 11 ready-to-load presets (`demo_case`, 8 typologies, 2 PDF/FIR) |
| `/cases/presets/{preset_id}/files` | `GET` | Fetch raw CSV/TXT/base64-PDF bundle files |
| `/cases/presets/{preset_id}/load` | `POST` | Run preset through pipeline + Supervisor |
| `/cases/upload` | `POST` | Multi-modal CSV / base64 PDF / English FIR ingestion |
| `/cases/generate` | `POST` | Generate synthetic fraud case across 10 typologies |
| `/cases/{id}/alerts` | `GET` | Ranked account alerts, fired rules, and SHAP reasons |
| `/cases/{id}/graph` | `GET` | Cytoscape-ready nodes, edges, and `top_collector` |
| `/cases/{id}/accounts/{aid}` | `GET` | Full node forensic detail, rules, SHAP, crypto match, Legal RAG |
| `/cases/{id}/replay` | `GET` | Chronological fund-trail steps & cumulative balances |
| `/cases/{id}/what-if` | `GET` | Delay leakage simulation (`0–24h`) |
| `/cases/{id}/freeze-list` | `GET` | Priority freeze targets, balances, and recovery share |
| `/freeze/approve` | `POST` | Supervisor-only freeze sign-off (logged to SHA-256 chain) |
| `/cases/{id}/agents` | `GET` | 7-agent trace logs and Human Approval Gate state |
| `/cases/{id}/evidence` | `GET` | Hash-chain blocks, Merkle root/leaves, QR payload |
| `/audit/verify` | `GET` | Verify global SHA-256 chain integrity |
| `/cases/{id}/crypto` | `GET` | Synthetic VASP off-ramp matches & STR preview |
| `/cases/{id}/copilot` | `POST` | Allow-listed read-only NL query execution |
| `/cases/{id}/legal` | `GET` | TF-IDF Indian statutory citations |

---

## 5. Verification & Test Status

| Check | Scope | Last Observed Result |
| :--- | :--- | :--- |
| **Backend Pytest** | `python -m pytest backend/tests/ -q` | **243 passed** (backend untouched since `c345742`; `git diff --name-only backend/` is empty) |
| **Frontend Vitest** | `cd frontend; npx vitest run` | **11 test files, 44 passed** (`rbac`, `replay`, `format`, `EntityDirectory`, `LogoAndSplash`, `GraphAndReplay`, `AppShell`, `Screens6To11`, `LoginAndUpload`, `FreezeAndAlerts`, `WowFeatures`) |
| **TypeScript & Production Build** | `cd frontend; npm run build` | **Passed** (`tsc && vite build`, 1675 modules, CSS `51.22 kB`, JS `919.49 kB`) |
| **Playwright E2E** | `cd frontend; npx playwright test --reporter=list` | **1 passed** (`smoke.spec.ts` covering Hero → Login → Graph → NodeInspector → Freeze → Evidence across `1280`, `1440`, `1920` viewports at commit `1734f2e`) |

---

## 6. Local Development & Deployment Commands

### Local Development
- **Backend (Port `8000`):**
  ```powershell
  cd backend
  python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000
  ```
- **Frontend (Port `5173`):**
  ```powershell
  cd frontend
  npm run dev -- --host 127.0.0.1 --port 5173
  ```

### Docker Compose
- **Production UI (`8080`) + Backend (`8000`):**
  ```powershell
  docker compose up --build
  ```

### Known Deliberate Boundaries
- **Air-Gapped & Synthetic:** All names, accounts, banks, IFSCs, UPI handles, UTRs, and VASP wallets are synthetic; no real persons or institutions are represented.
- **Preserved Stubs:** `OllamaDrafter` (`NotConfigured`) and Hindi/Telugu complaint extraction remain stubbed for future milestones; all core inference runs deterministically offline on CPU.
