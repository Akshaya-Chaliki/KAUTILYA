# Kautilya — Complete Folder Structure

> Complete directory and file reference for the **Kautilya** repository (FastAPI + Python forensics engine, React 18 + Vite + TypeScript frontend, synthetic/legal datasets, Docker setup, and test suites).

---

## Top-Level Overview

| Path | Purpose |
| :--- | :--- |
| `backend/` | FastAPI REST API, graph & ML fraud-scoring engine, multi-agent supervisor, recovery/attribution, cryptographic evidence chain, signed PDF reporting, and pytest suite |
| `frontend/` | React 18 + Vite + TypeScript + Tailwind + Cytoscape.js dashboard UI, Vitest unit tests, and Playwright E2E tests |
| `data/` | Legal statutes corpus (for RAG), sample bank statements & typology test cases, and synthetic training/evaluation datasets |
| `docker/` | Dockerfiles for backend, frontend, and Streamlit fallback, plus Nginx reverse-proxy config |
| `docs/` | Architecture docs, API contracts, project reports, evaluation results, and UI screenshots |
| `evaluation/` | Root-level evaluation metrics output (`metrics.json`) |
| `auth_data/` | Local SQLite auth store and generated JWT / TOTP signing keys (runtime state) |
| `scripts/` | Cross-platform demo launch scripts (`demo.ps1`, `demo.sh`) |
| `streamlit_fallback/` | Lightweight Streamlit UI fallback for headless/minimal environments |

---

## Complete Repository Tree

```text
Kautilya/
├── .env.example
├── .gitignore
├── CHANGELOG.md
├── LICENSE
├── Makefile
├── README.md
├── docker-compose.yml
├── .github/
│   └── workflows/
│       └── ci.yml
├── auth_data/
│   ├── .jwt.key
│   ├── .totp.key
│   └── kautilya_auth.sqlite3
├── evaluation/
│   └── metrics.json
├── scripts/
│   ├── demo.ps1
│   └── demo.sh
├── streamlit_fallback/
│   ├── app.py
│   └── requirements.txt
├── docker/
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   ├── Dockerfile.streamlit
│   └── nginx.conf
├── data/
│   ├── legal/
│   │   ├── README.md
│   │   ├── bns_2023.txt
│   │   ├── bnss_2023.txt
│   │   ├── fiu_ind_guidance.txt
│   │   ├── it_act_2000.txt
│   │   └── pmla_2002.txt
│   ├── sample/
│   │   ├── .gitkeep
│   │   ├── accounts.csv
│   │   ├── statement_demo.pdf
│   │   ├── statement_noisy.pdf
│   │   ├── transactions.csv
│   │   └── test_cases/
│   │       ├── circular_wash_ring/
│   │       │   ├── accounts.csv
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── dormant_burst/
│   │       │   ├── accounts.csv
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── fan_in_aggregator/
│   │       │   ├── accounts.csv
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── layering_syndicate/
│   │       │   ├── accounts.csv
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── smurfing_structuring/
│   │       │   ├── accounts.csv
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── upi_collect_extortion/
│   │       │   ├── accounts.csv
│   │       │   ├── complaint.txt
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       ├── upi_digital_arrest/
│   │       │   ├── accounts.csv
│   │       │   ├── complaint.txt
│   │       │   ├── manifest.json
│   │       │   └── transactions.csv
│   │       └── upi_vpa_churn/
│   │           ├── accounts.csv
│   │           ├── manifest.json
│   │           └── transactions.csv
│   └── synthetic/
│       ├── .gitkeep
│       ├── accounts.csv
│       ├── labels.csv
│       └── transactions.csv
├── docs/
│   ├── CLAIMS_VS_BUILT.md
│   ├── DPDP_DESIGN_NOTE.md
│   ├── FOLDER_STRUCTURE.md
│   ├── KAUTILYA_COMPLETE_GUIDE_AND_VIVA.md
│   ├── KAUTILYA_COMPLETE_WORK_DONE.md
│   ├── KAUTILYA_FEATURES_AND_WORKFLOW.md
│   ├── KAUTILYA_HACKATHON_EVALUATION.md
│   ├── KAUTILYA_PROJECT_REPORT.md
│   ├── Kautilya_Project_Report.pdf
│   ├── REPORT_UPDATES.md
│   ├── STATUS.md
│   ├── api_contracts.md
│   ├── architecture.md
│   ├── evaluation_results.md
│   ├── kautilya_full_changes_report.md
│   ├── phase2_implementation_report.md
│   ├── assets/
│   │   └── kautilya-header.png
│   ├── images/
│   │   └── .gitkeep
│   └── screenshots/
│       ├── 00-hero-page.png
│       ├── 01-hero-and-login.png
│       ├── 01b-totp-enrolment.png
│       ├── 02-ingestion-studio.png
│       ├── 03-alert-queue-inspector.png
│       ├── 04-money-flow-graph.png
│       ├── 05-fund-trail-replay.png
│       ├── 06-freeze-and-what-if.png
│       ├── 07-victim-refunds.png
│       ├── 08-agents-pipeline.png
│       ├── 09-evidence-audit.png
│       ├── 10-crypto-watchlist.png
│       ├── 11-copilot-and-legal-rag.png
│       ├── 11b-legal-rag.png
│       ├── 12-network-timeline.png
│       ├── 13-a4-signed-pdf-sample.png
│       ├── 14-geo-flow-map.png
│       └── 15-kautilya-nexus.png
├── backend/
│   ├── conftest.py
│   ├── requirements.txt
│   ├── evaluation/
│   │   ├── evaluate.py
│   │   ├── metrics.json
│   │   └── report/
│   │       └── .gitkeep
│   ├── models/
│   │   ├── isolation_forest.joblib
│   │   ├── metadata.json
│   │   └── xgboost_model.joblib
│   ├── scripts/
│   │   ├── generate_sample_pdfs.py
│   │   ├── make_demo_case.py
│   │   ├── retrain.py
│   │   ├── run_demo.sh
│   │   ├── train_models.py
│   │   └── verify_bundle.py
│   ├── tests/
│   │   ├── __init__.py
│   │   ├── auth_helpers.py
│   │   ├── conftest.py
│   │   ├── test_agents.py
│   │   ├── test_api.py
│   │   ├── test_attribution.py
│   │   ├── test_auth.py
│   │   ├── test_block_a.py
│   │   ├── test_block_b.py
│   │   ├── test_block_c.py
│   │   ├── test_block_d.py
│   │   ├── test_conservation.py
│   │   ├── test_crypto.py
│   │   ├── test_custom_upload_and_cases.py
│   │   ├── test_datagen.py
│   │   ├── test_deadlines.py
│   │   ├── test_dispatch_outbox.py
│   │   ├── test_evaluation.py
│   │   ├── test_features.py
│   │   ├── test_formulas.py
│   │   ├── test_freeze_list.py
│   │   ├── test_frontend_api.py
│   │   ├── test_graph.py
│   │   ├── test_ingestion_pdf.py
│   │   ├── test_ml_scoring.py
│   │   ├── test_network_intelligence.py
│   │   ├── test_nexus.py
│   │   ├── test_parsers.py
│   │   ├── test_reports.py
│   │   ├── test_scoring.py
│   │   └── test_trust_layer.py
│   └── kautilya/
│       ├── __init__.py
│       ├── config.py
│       ├── formulas.py
│       ├── pipeline.py
│       ├── agents/
│       │   ├── __init__.py
│       │   ├── agents.py
│       │   ├── base.py
│       │   └── supervisor.py
│       ├── api/
│       │   ├── __init__.py
│       │   ├── auth_routes.py
│       │   ├── dispatch_routes.py
│       │   ├── ingestion_routes.py
│       │   ├── main.py
│       │   ├── nexus_routes.py
│       │   ├── report_routes.py
│       │   ├── roles.py
│       │   ├── schemas.py
│       │   └── routes/
│       │       ├── __init__.py
│       │       ├── alerts.py
│       │       ├── cases.py
│       │       ├── freeze.py
│       │       └── graph.py
│       ├── audit/
│       │   ├── __init__.py
│       │   └── log.py
│       ├── auth/
│       │   ├── __init__.py
│       │   ├── cli.py
│       │   ├── config.py
│       │   ├── crypto.py
│       │   ├── service.py
│       │   └── store.py
│       ├── copilot/
│       │   ├── __init__.py
│       │   └── query_engine.py
│       ├── crypto/
│       │   ├── __init__.py
│       │   ├── matcher.py
│       │   └── watchlist.json
│       ├── datagen/
│       │   ├── __init__.py
│       │   ├── __main__.py
│       │   ├── camouflage.py
│       │   ├── generate.py
│       │   ├── generator.py
│       │   ├── typologies.py
│       │   └── upi_typologies.py
│       ├── drafting/
│       │   ├── __init__.py
│       │   ├── alert.py
│       │   ├── llm_client.py
│       │   └── templates/
│       │       ├── freeze_letter.md
│       │       └── str_template.md
│       ├── entities/
│       │   ├── __init__.py
│       │   ├── device_sim.py
│       │   ├── resolution.py
│       │   ├── shell_company.py
│       │   └── store.py
│       ├── evaluation/
│       │   ├── __init__.py
│       │   └── evaluate.py
│       ├── evidence/
│       │   ├── __init__.py
│       │   ├── hash_chain.py
│       │   └── merkle.py
│       ├── features/
│       │   ├── __init__.py
│       │   └── behaviour.py
│       ├── federated/
│       │   ├── __init__.py
│       │   ├── gnn_comparison.py
│       │   └── simulation.py
│       ├── feedback/
│       │   ├── __init__.py
│       │   └── store.py
│       ├── graph/
│       │   ├── __init__.py
│       │   ├── analysis.py
│       │   └── builder.py
│       ├── ingestion/
│       │   ├── __init__.py
│       │   ├── extractor.py
│       │   ├── parsers.py
│       │   └── validator.py
│       ├── legal_rag/
│       │   ├── __init__.py
│       │   └── rag.py
│       ├── llm/
│       │   ├── __init__.py
│       │   └── base.py
│       ├── nexus/
│       │   ├── __init__.py
│       │   ├── advisory.py
│       │   ├── hasher.py
│       │   └── linker.py
│       ├── recovery/
│       │   ├── __init__.py
│       │   ├── attribution.py
│       │   ├── balances.py
│       │   ├── deadlines.py
│       │   └── freeze_list.py
│       ├── reports/
│       │   ├── __init__.py
│       │   ├── dispatch.py
│       │   ├── entity_directory.json
│       │   ├── formatting.py
│       │   ├── pdf_builder.py
│       │   ├── service.py
│       │   ├── setup_cert.py
│       │   ├── signing.py
│       │   ├── certs/
│       │   │   ├── .passphrase
│       │   │   └── kautilya_demo_signer.p12
│       │   └── fonts/
│       │       ├── DejaVuSans-Bold.ttf
│       │       ├── DejaVuSans.ttf
│       │       ├── DejaVuSansMono-Bold.ttf
│       │       ├── DejaVuSansMono.ttf
│       │       └── LICENSE_DEJAVU
│       ├── scoring/
│       │   ├── __init__.py
│       │   ├── explain.py
│       │   ├── logistic_core.py
│       │   ├── ml_models.py
│       │   ├── retrain.py
│       │   └── rules.py
│       └── ...
└── frontend/
    ├── .env.example
    ├── components.json
    ├── index.html
    ├── package-lock.json
    ├── package.json
    ├── playwright.config.ts
    ├── postcss.config.js
    ├── tailwind.config.ts
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    ├── e2e/
    │   └── smoke.spec.ts
    ├── public/
    │   ├── apple-touch-icon.png
    │   ├── favicon.ico
    │   ├── favicon.svg
    │   ├── hero-kautilya.mp4
    │   ├── manifest.webmanifest
    │   ├── og-image.png
    │   ├── pwa-192.png
    │   └── pwa-512.png
    └── src/
        ├── App.tsx
        ├── index.css
        ├── main.tsx
        ├── __tests__/
        │   ├── AppShell.test.tsx
        │   ├── EntityDirectory.test.tsx
        │   ├── FreezeAndAlerts.test.tsx
        │   ├── GeoFlowMap.test.tsx
        │   ├── GraphAndReplay.test.tsx
        │   ├── LoginAndUpload.test.tsx
        │   ├── LogoAndSplash.test.tsx
        │   ├── NexusPanel.test.tsx
        │   ├── Screens6To11.test.tsx
        │   ├── VictimRefunds.test.tsx
        │   ├── WowFeatures.test.tsx
        │   ├── format.test.ts
        │   ├── rbac.test.ts
        │   └── replay.test.ts
        ├── api/
        │   ├── client.ts
        │   └── types.ts
        ├── assets/
        │   ├── logo-original.jpg
        │   └── logo.svg
        ├── components/
        │   ├── agents/
        │   │   └── AgentPipelinePanel.tsx
        │   ├── alerts/
        │   │   └── AlertQueue.tsx
        │   ├── auth/
        │   │   ├── HeroPage.tsx
        │   │   └── LoginPage.tsx
        │   ├── common/
        │   │   ├── CommandPalette.tsx
        │   │   ├── CopyHash.tsx
        │   │   ├── EntityLabel.tsx
        │   │   ├── GlassBackdrop.tsx
        │   │   ├── GuidedDemoOverlay.tsx
        │   │   ├── Logo.tsx
        │   │   ├── ReportPdfActions.tsx
        │   │   ├── SkeletonLoader.tsx
        │   │   ├── SplashScreen.tsx
        │   │   ├── Toast.tsx
        │   │   └── Tooltip.tsx
        │   ├── copilot/
        │   │   └── CopilotPanel.tsx
        │   ├── crypto/
        │   │   └── CryptoWatchlistPanel.tsx
        │   ├── evidence/
        │   │   └── EvidenceAuditPanel.tsx
        │   ├── freeze/
        │   │   ├── FreezeLetterModal.tsx
        │   │   ├── FreezeListPanel.tsx
        │   │   └── WhatIfPanel.tsx
        │   ├── geomap/
        │   │   └── GeoFlowMap.tsx
        │   ├── graph/
        │   │   ├── EntitySnapshot.tsx
        │   │   ├── FlagReasoning.tsx
        │   │   ├── LegalCitations.tsx
        │   │   ├── MoneyFlowGraph.tsx
        │   │   ├── NodeInspector.tsx
        │   │   └── graphCardBuilder.ts
        │   ├── ingestion/
        │   │   └── IngestionStudio.tsx
        │   ├── layout/
        │   │   ├── NavSidebar.tsx
        │   │   ├── TopHeader.tsx
        │   │   └── WorkspaceChrome.tsx
        │   ├── legal/
        │   │   └── LegalRagPanel.tsx
        │   ├── nexus/
        │   │   └── NexusPanel.tsx
        │   ├── recovery/
        │   │   └── VictimRefundsPanel.tsx
        │   ├── replay/
        │   │   └── FundTrailReplay.tsx
        │   ├── timeline/
        │   │   └── NetworkTimelinePanel.tsx
        │   └── ui/
        │       ├── Badge.tsx
        │       ├── Button.tsx
        │       ├── CodeBlock.tsx
        │       ├── DataTable.tsx
        │       ├── Dialog.tsx
        │       ├── EmptyState.tsx
        │       ├── KeyValueList.tsx
        │       ├── Panel.tsx
        │       ├── SegmentedControl.tsx
        │       ├── Stat.tsx
        │       ├── Tabs.tsx
        │       ├── index.ts
        │       └── peak-chart.tsx
        ├── data/
        │   └── entity_directory.json
        ├── hooks/
        │   └── useCaseData.ts
        ├── lib/
        │   └── cn.ts
        ├── styles/
        │   └── tokens.css
        ├── test/
        │   └── setup.ts
        ├── types/
        │   └── cytoscape-dagre.d.ts
        ├── utils/
        │   ├── entityDirectory.ts
        │   ├── format.ts
        │   ├── geoMapping.ts
        │   ├── performanceMode.ts
        │   ├── rbac.ts
        │   ├── replay.ts
        │   └── xaiExplainer.ts
        └── ...
```

---

## Module & Directory Breakdown

### 1. Backend (`backend/kautilya/`)

| Subpackage | Responsibility |
| :--- | :--- |
| `api/` | FastAPI application (`main.py`), RBAC role guards (`roles.py`), Pydantic schemas (`schemas.py`), and modular route groups (`auth_routes.py`, `dispatch_routes.py`, `ingestion_routes.py`, `nexus_routes.py`, `report_routes.py`, `routes/{alerts,cases,freeze,graph}.py`) |
| `agents/` | Multi-agent investigation pipeline (`supervisor.py`, `agents.py`, `base.py`) coordinating triage, tracing, drafting, and compliance |
| `audit/` | Append-only investigation audit log (`log.py`) |
| `auth/` | Air-gapped JWT + TOTP MFA authentication, SQLite user store, crypto key management, and CLI admin helpers |
| `copilot/` | Natural-language investigator query engine (`query_engine.py`) |
| `crypto/` | Crypto off-ramp & VASP watchlist matching (`matcher.py`, `watchlist.json`) |
| `datagen/` | Synthetic transaction/account generator (`generator.py`, `generate.py`), camouflage patterns, and bank/UPI fraud typologies (`typologies.py`, `upi_typologies.py`) |
| `drafting/` | Automated STR & bank freeze-letter drafting (`alert.py`, `llm_client.py`) with Markdown templates (`freeze_letter.md`, `str_template.md`) |
| `entities/` | Entity resolution (`resolution.py`), device similarity (`device_sim.py`), shell-company heuristics (`shell_company.py`), and entity store (`store.py`) |
| `evaluation/` | Model & pipeline evaluation runner (`evaluate.py`) |
| `evidence/` | Tamper-evident SHA-256 hash chain (`hash_chain.py`) and Merkle tree sealing (`merkle.py`) |
| `features/` | Behavioral & velocity feature extraction (`behaviour.py`) |
| `federated/` | Federated learning simulation (`simulation.py`) and GNN baseline comparison (`gnn_comparison.py`) |
| `feedback/` | Analyst feedback persistence for active retraining (`store.py`) |
| `graph/` | Transaction graph construction (`builder.py`) and structural path/cycle analysis (`analysis.py`) |
| `ingestion/` | CSV/PDF bank statement extraction (`extractor.py`), normalization parsers (`parsers.py`), and schema validation (`validator.py`) |
| `legal_rag/` | Offline legal statute retrieval over `data/legal/` (`rag.py`) |
| `llm/` | Abstract LLM provider interface for air-gapped or local inference (`base.py`) |
| `nexus/` | **Kautilya Nexus** cross-case intelligence: privacy-preserving hashing (`hasher.py`), cross-FIR entity linking (`linker.py`), and Joint Investigation Advisory generation (`advisory.py`) |
| `recovery/` | Pro-rata victim fund attribution (`attribution.py`), balance tracking (`balances.py`), Golden Hour SLA deadlines (`deadlines.py`), and freeze prioritization (`freeze_list.py`) |
| `reports/` | Court-ready A4 PDF generation (`pdf_builder.py`, `formatting.py`, `service.py`), PKCS#12 digital signing (`signing.py`, `setup_cert.py`, `certs/`), bundled DejaVu fonts (`fonts/`), and bank dispatch outbox (`dispatch.py`) |
| `scoring/` | Hybrid risk scoring combining deterministic rules (`rules.py`), logistic core (`logistic_core.py`), Isolation Forest & XGBoost (`ml_models.py`), XAI explanations (`explain.py`), and retraining (`retrain.py`) |

---

### 2. Frontend (`frontend/src/`)

| Directory | Responsibility |
| :--- | :--- |
| `api/` | Typed HTTP client (`client.ts`) and TypeScript API contracts (`types.ts`) |
| `components/ui/` | Reusable design-system primitives (`Button`, `Badge`, `Panel`, `Stat`, `DataTable`, `Tabs`, `SegmentedControl`, `Dialog`, `EmptyState`, `KeyValueList`, `CodeBlock`, `peak-chart`) |
| `components/layout/` | Application shell (`TopHeader.tsx`, `NavSidebar.tsx`, `WorkspaceChrome.tsx`) |
| `components/auth/` | Landing hero (`HeroPage.tsx`) and TOTP-enabled login (`LoginPage.tsx`) |
| `components/ingestion/` | Case selector & CSV/PDF statement upload studio (`IngestionStudio.tsx`) |
| `components/alerts/` | Prioritized alert queue & triage inspector (`AlertQueue.tsx`) |
| `components/graph/` | Cytoscape money-flow graph (`MoneyFlowGraph.tsx`), node inspector, entity snapshot, flag reasoning, and legal citations |
| `components/replay/` | Chronological fund-trail replay scrubber (`FundTrailReplay.tsx`) |
| `components/freeze/` | Freeze list prioritization (`FreezeListPanel.tsx`), What-If intervention simulator (`WhatIfPanel.tsx`), and freeze letter modal (`FreezeLetterModal.tsx`) |
| `components/recovery/` | Pro-rata victim refund attribution table (`VictimRefundsPanel.tsx`) |
| `components/geomap/` | India/Global fund-flow geographic visualization (`GeoFlowMap.tsx`) |
| `components/timeline/` | Network activity timeline (`NetworkTimelinePanel.tsx`) |
| `components/nexus/` | Cross-case Nexus linking & Joint Investigation Advisory view (`NexusPanel.tsx`) |
| `components/agents/` | Multi-agent pipeline execution view (`AgentPipelinePanel.tsx`) |
| `components/evidence/` | Hash-chain & Merkle root verification view (`EvidenceAuditPanel.tsx`) |
| `components/crypto/` | VASP / crypto off-ramp watchlist view (`CryptoWatchlistPanel.tsx`) |
| `components/copilot/` | Investigator AI copilot panel (`CopilotPanel.tsx`) |
| `components/legal/` | Legal RAG statute lookup panel (`LegalRagPanel.tsx`) |
| `components/common/` | Shared UI utilities (`CommandPalette`, `CopyHash`, `EntityLabel`, `GuidedDemoOverlay`, `Logo`, `ReportPdfActions`, `SplashScreen`, `Toast`, `Tooltip`, etc.) |
| `styles/` & `lib/` | Design tokens (`styles/tokens.css`), Tailwind class helper (`lib/cn.ts`), and global CSS (`index.css`) |
| `hooks/` & `utils/` | Data-fetching hook (`useCaseData.ts`), Indian currency/date formatters, RBAC guards, geo mapping, replay engine, and XAI explainer helpers |
| `__tests__/` & `e2e/` | 14 Vitest component/unit test suites and Playwright smoke spec (`frontend/e2e/smoke.spec.ts`) |

---

### 3. Datasets (`data/`)

- **`data/legal/`**: Offline statutory texts (`bns_2023.txt`, `bnss_2023.txt`, `it_act_2000.txt`, `pmla_2002.txt`, `fiu_ind_guidance.txt`) indexed by `kautilya/legal_rag/`.
- **`data/sample/`**: Default demo CSVs (`accounts.csv`, `transactions.csv`), sample bank statement PDFs (`statement_demo.pdf`, `statement_noisy.pdf`), and 8 typology-specific test cases under `data/sample/test_cases/`:
  - `circular_wash_ring/`
  - `dormant_burst/`
  - `fan_in_aggregator/`
  - `layering_syndicate/`
  - `smurfing_structuring/`
  - `upi_collect_extortion/`
  - `upi_digital_arrest/`
  - `upi_vpa_churn/`
- **`data/synthetic/`**: Full synthetic benchmark dataset (`accounts.csv`, `transactions.csv`, `labels.csv`) used for ML training (`isolation_forest.joblib`, `xgboost_model.joblib`) and evaluation.

---

### 4. Ignored / Generated Directories (Excluded from Tree)

The following directories are generated locally by build tools, test runners, or Python caches and are excluded from version control:
- `.git/`, `.ruff_cache/`, `__pycache__/`, `.pytest_cache/`, `.hypothesis/`
- `frontend/node_modules/`, `frontend/dist/`, `frontend/test-results/`, `frontend/playwright-report/`
