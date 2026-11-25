# Changelog

All notable changes to Kautilya are documented in this file.

## [Unreleased]

### UI Redesign, Operator Login Gate, Custom Ingestion & Synthetic Test-Case Lab (2026-11-25)
- **RBAC Operator Login Gate (`LoginPage.tsx`)**: Added an offline clearance gate supporting `supervisor`, `investigator`, and `viewer` roles (plus 1-click demo operator presets and badge IDs) wired to `X-Kautilya-Role` with clean sign-out and live role-switch in `CommandShell`.
- **Redesigned Command Shell (`CommandShell.tsx`)**: Replaced the heavy sidebar layout with a compact 3-band obsidian/chrome/crimson command bar: Top Command Dock + Inline Single-Row Telemetry Ribbon + 4-Stage Investigation Phase Navigation.
- **Custom Case Ingestion & Test-Case Vault (`IngestionStudio.tsx`, `ingestion_routes.py`)**: Added `GET /cases/presets`, `GET /cases/presets/{id}/files`, `POST /cases/presets/{id}/load`, `POST /cases/upload` (CSV accounts/txns with auto role inference, `pdfplumber` PDF statement base64 + optional OCR, and English FIR complaint extraction with row-level diagnostic errors), and `POST /cases/generate` spanning all 10 fraud typologies, plus 8 generated multi-typology bundles in `data/sample/test_cases/`.
- **Verification**: Backend expanded to **243 / 243 pytest**, frontend to **31 / 31 Vitest**, plus Playwright E2E verifying login → custom CSV upload → demo flow → freeze approval.

### Production Frontend — React 18 + TypeScript + Cytoscape.js (2026-11-25)
- **Screens 1–11 Built**: Obsidian Black / Chrome Silver / Laser Crimson UI covering App Shell & RBAC Sidebar, Alert Queue + XAI Spotlight, Interactive Cytoscape Entity-Card Flow Graph (with animated dashed movement lines, stage lane strip, minimap, and Node Inspector), Live SVG Fund-Trail Replay, Golden-Hour Freeze List + What-If Simulator, 7-Agent Pipeline Trace & Gate, Evidence Integrity (SHA-256 Chain + Merkle Root/QR), Crypto Off-Ramp Watchlist & STR Preview, Allow-Listed Copilot Box, Legal RAG Statute Retrieval, and Network Timeline.
- **Read-Only Backend Routes**: Added `/cases/{id}/accounts/{aid}`, `/replay`, `/what-if`, `/agents`, `/evidence`, `/crypto`, `/copilot`, `/legal`, and `/audit/verify`; updated `copilot/query_engine.py` to parse single-letter IDs (`Z`) and `24 hours` windows.
- **Docker & Testing**: Added `docker/nginx.conf`, multi-stage `docker/Dockerfile.frontend`, `frontend` service in `docker-compose.yml` (:8080 prod / :5173 Vite dev), 29 Vitest/RTL tests, and Playwright E2E smoke test.
- **Remaining Stubs**: Local LLM drafting (`OllamaDrafter` raises `NotConfigured`) and Hindi/Telugu multi-lingual complaint extraction remain scheduled for the Dec 18 release.

### Block E — Dashboard, CI & Documentation (2026-11-25)
- **Dashboard**: Added Network Timeline tab with time slider showing accounts appearing over time, cumulative edge counts, and time-window metrics.
- **CI**: Added GitHub Actions workflow (`ci.yml`) with pytest + ruff on Python 3.11/3.12/3.13.
- **Docs**: Created `CLAIMS_VS_BUILT.md`, updated `CHANGELOG.md`, updated README test count.
- **Note**: Geographic view not implemented — synthetic data lacks GPS coordinates.

### Block D — Federated Learning & GNN Comparison (2026-11-25)
- **Federated simulation** (`kautilya/federated/simulation.py`): 4-bank data split, local logistic regression, FedAvg weight averaging over 3 rounds, centralised upper-bound comparison. Clearly labelled as SIMULATION with no formal privacy guarantee.
- **GNN comparison** (`kautilya/federated/gnn_comparison.py`): Structural features (degree, betweenness, PageRank, 2-hop reach), random-walk embeddings via truncated SVD, XGBoost classification. PyTorch Geometric GAT deferred — not installed on target. Fallback comparison reports per-account correct/wrong breakdown.
- 18 new tests.

### Block C — UPI Typologies, Device/SIM Graph, Camouflage (2026-11-25)
- **UPI typologies** (`kautilya/datagen/upi_typologies.py`): 5 new fraud patterns — collect-request scam, QR-swap, digital-arrest extortion, refund fraud, mule-VPA churn. Each generates ground-truth labels and VPA metadata.
- **UPI hard negatives**: Legitimate merchants with high UPI volume to stress false-positive rates.
- **Device/SIM bipartite graph** (`kautilya/entities/device_sim.py`): Bipartite account↔device and account↔SIM mapping, flagging devices/SIMs controlling ≥N accounts, cluster extraction, combined entity links.
- **Camouflage testing** (`kautilya/datagen/camouflage.py`): Adversarial noise injection (slow forwarding, irregular traffic, mixed), impact evaluation comparing clean vs noisy detection metrics.
- `Account` model extended with optional `vpa` and `sim_id` fields (default `None`, backward-compatible).
- 27 new tests.

### Block B — Merkle Tree Evidence, RBAC, Masking (2026-11-25)
- **Merkle tree** (`kautilya/evidence/merkle.py`): Binary Merkle tree over evidence items with O(log n) inclusion proofs, root hash QR-code generation, tamper detection pinpointing the exact corrupted item.
- **Offline verifier** (`backend/scripts/verify_bundle.py`): CLI tool recomputing Merkle root from evidence JSON.
- **Role-based access control** (`kautilya/api/roles.py`): Three roles (viewer, investigator, supervisor). Only supervisor can call `POST /freeze/approve` (others get 403). Missing/unknown headers default to viewer.
- **Masking utilities**: `mask_account`, `mask_phone`, `mask_pan` for PII redaction in viewer-facing outputs.
- **DPDP design note** (`docs/DPDP_DESIGN_NOTE.md`): Data protection considerations under India's DPDP Act with 6 VERIFY items for legal review.
- 30 new tests.

### Block A — Legal RAG, Copilot, Drafter Interface (2026-11-25)
- **Legal RAG** (`kautilya/legal_rag/rag.py`): TF-IDF retrieval over PMLA, BNS, IT Act, BNSS, FIU-IND guidance texts. Section-based chunking, cosine similarity scoring, configurable relevance threshold.
- **NL Copilot** (`kautilya/copilot/query_engine.py`): Keyword/intent matching onto 5 read-only graph query templates (senders_to_node, accounts_connected_to, shared_directors, shared_devices, top_collectors). Rejects unrecognised intents.
- **Drafter interface** (`kautilya/llm/base.py`): `Drafter` ABC, `TemplateDrafter` (deterministic), `OllamaDrafter` stub (raises NotConfigured). Output validator rejecting unauthorized numeric tokens.
- 31 new tests.

### Previous Phases (pre-Block A)
- Phase 1: Core pipeline (conservation, features, logistic core, graph, recovery, API) — 46 tests.
- Phase 2: Datagen, parsers, XGBoost/IF/SHAP, evaluation, what-if — 68 tests.
- Phase 3: Evaluation honesty, formula compliance, network intelligence, trust layer — 116 tests.
- Phase 4: PDF ingestion, crypto off-ramp, agents, replay UI, packaging — 116 tests.
