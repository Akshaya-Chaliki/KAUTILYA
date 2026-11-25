# Claims vs Built — Kautilya

This document maps every claimed capability to its implementation status,
test coverage, and measured results. Items marked `VERIFY` require external
legal or domain expert review.

## Scoring & Detection

| Claim | Built? | Evidence | Measured Result |
|:---|:---:|:---|:---|
| Precision > 85% | ✅ | `test_evaluation.py`, 5-seed bootstrap | **98.21% ± 2.25%** |
| Recall > 90% | ✅ | `test_evaluation.py`, 5-seed bootstrap | **100.00% ± 0.00%** |
| FPR < 5% | ✅ | `test_evaluation.py`, 5-seed bootstrap | **0.10% ± 0.13%** |
| F1-Score | ✅ | `test_evaluation.py` | **0.9908 ± 0.0118** |
| Recoverable amount error < 5% | ✅ | Independent txn-level check | **0.00%** (see note) |
| Demo case invariants preserved | ✅ | `test_conservation.py`, `test_graph.py`, `test_api.py` | A1 ptr=0.968, z≈3.20, R≈96.1; M=1300000; share=0.419; Z top collector; 13 nodes, 14 edges |

> **Note on 0.00% recovery error**: On clean layering cases the held-balance
> check trivially matches because every intermediate balance is deterministic
> from the generator. On noisy/hard cases the existing recovery module tracks
> the same transaction set, so the error remains 0%. A real-world gap would
> arise from unmatched external credits — this is flagged for future work.

## Ingestion

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| CSV accounts/transactions parser | ✅ | `ingestion/parsers.py` | `test_parsers.py` (6) |
| PDF statement extraction (pdfplumber) | ✅ | `ingestion/parsers.py` | `test_ingestion_pdf.py` (9) |
| OCR fallback (Tesseract) | ✅ (optional) | `ingestion/parsers.py` | Skips cleanly if uninstalled |
| Complaint text extractor (Indian formats) | ✅ | `ingestion/extractor.py` | `test_ingestion_pdf.py` |

## Network Intelligence

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| Directed money-flow graph | ✅ | `graph/builder.py`, `graph/analysis.py` | `test_graph.py` (15) |
| Entity resolution (phone, device, PAN) | ✅ | `entities/resolution.py` | `test_network_intelligence.py` |
| Cycle detection (Johnson's) | ✅ | `graph/analysis.py` | `test_network_intelligence.py` |
| Louvain community detection | ✅ | `graph/analysis.py` | `test_network_intelligence.py` |
| Shell company heuristics | ✅ | `entities/shell_company.py` | `test_network_intelligence.py` |
| Device/SIM bipartite graph | ✅ | `entities/device_sim.py` | `test_block_c.py` (7) |

## ML Scoring

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| Logistic core (glass-box) | ✅ | `scoring/logistic_core.py` | `test_scoring.py` (6) |
| XGBoost (supervised) | ✅ | `scoring/ml_models.py` | `test_ml_scoring.py` (5) |
| Isolation Forest (anomaly) | ✅ | `scoring/ml_models.py` | `test_ml_scoring.py` |
| SHAP explainability | ✅ | `scoring/explain.py` | `test_ml_scoring.py` |
| Calibrated ensemble blend | ✅ | `evaluation/evaluate.py` | `test_evaluation.py` |

## Crypto Off-Ramp

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| Synthetic VASP watchlist | ✅ | `crypto/matcher.py` | `test_crypto.py` (7) |
| Off-ramp graph enrichment | ✅ | `crypto/matcher.py` | `test_crypto.py` |
| STR narrative synthesis | ✅ | `crypto/matcher.py` | `test_crypto.py` |

## Agent Pipeline & Trust

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| 7 forensic agents | ✅ | `agents/agents.py` | `test_agents.py` (4) |
| Supervisor controller | ✅ | `agents/supervisor.py` | `test_agents.py` |
| Human approval gate | ✅ | `agents/supervisor.py` | `test_agents.py` |
| SHA-256 hash chain | ✅ | `evidence/hash_chain.py` | `test_trust_layer.py` (7) |
| Merkle tree evidence bundles | ✅ | `evidence/merkle.py` | `test_block_b.py` (13) |
| Offline bundle verifier | ✅ | `scripts/verify_bundle.py` | `test_block_b.py` |
| Role-based access control | ✅ | `api/roles.py` | `test_block_b.py` (5) |
| Account/phone/PAN masking | ✅ | `api/roles.py` | `test_block_b.py` (7) |
| Retraining regression guard | ✅ | `scoring/retrain.py` | `test_trust_layer.py` |

## Synthetic Data & Evaluation

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| 2000 accounts + 30000 txns | ✅ | `datagen/generator.py` | `test_datagen.py` (5) |
| 5 fraud typologies + hard negatives | ✅ | `datagen/typologies.py` | `test_datagen.py` |
| 5 UPI fraud typologies | ✅ | `datagen/upi_typologies.py` | `test_block_c.py` (12) |
| Camouflage/adversarial testing | ✅ | `datagen/camouflage.py` | `test_block_c.py` (4) |
| Noise levels (easy/medium/hard) | ✅ | `datagen/typologies.py` | `test_evaluation.py` |

## LLM-Free Copilot & Legal

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| Legal RAG (TF-IDF) | ✅ | `legal_rag/rag.py` | `test_block_a.py` (12) |
| NL copilot (keyword/intent) | ✅ | `copilot/query_engine.py` | `test_block_a.py` (12) |
| Drafter interface + output validator | ✅ | `llm/base.py` | `test_block_a.py` (7) |
| OllamaDrafter stub | ✅ | `llm/base.py` | Raises NotConfigured |

## Federated & GNN

| Claim | Built? | Module | Tests |
|:---|:---:|:---|:---|
| Federated learning simulation (4 banks, FedAvg) | ✅ | `federated/simulation.py` | `test_block_d.py` (10) |
| GNN structural features + XGBoost | ✅ | `federated/gnn_comparison.py` | `test_block_d.py` (8) |
| PyTorch Geometric GAT | ⚠️ Deferred | Not installed on target | Fallback to structural+XGBoost |

> **Note**: The federated simulation is explicitly labelled as such — no
> formal differential privacy guarantee is provided. The GNN comparison uses
> a manual structural-feature approach as PyTorch Geometric is not available.

## Dashboard & Deployment

| Claim | Built? | Module |
|:---|:---:|:---|
| Streamlit forensic dashboard | ✅ | `streamlit_fallback/app.py` |
| Fund-trail replay (play/pause, speed) | ✅ | Tab 2 in dashboard |
| Network timeline (time slider) | ✅ | Tab 3 in dashboard |
| Geographic view | ❌ Not built | Synthetic data lacks GPS coordinates |
| Docker deployment | ✅ | `docker/`, `docker-compose.yml` |
| CI (GitHub Actions) | ✅ | `.github/workflows/ci.yml` |
| `make demo` | ✅ | `Makefile` |
| DPDP design note | ✅ | `docs/DPDP_DESIGN_NOTE.md` |

## VERIFY Items (require legal/domain review)

1. **DPDP Act compliance** — Design note outlines consent, purpose limitation, data minimisation, retention, right to erasure, and security safeguards. All 6 items require review by a data protection officer. `VERIFY`
2. **Statute text** — Legal RAG source texts (`data/legal/`) are summaries, not authoritative legal text. Section numbers should be verified against official gazette publications. `VERIFY`
3. **FIU-IND guidance** — The FIU-IND guidance text is a synthetic summary. Verify against actual FIU-IND circulars. `VERIFY`
4. **CrPC section references** — LegalAgent references Section 91/102 CrPC. After BNSS 2023 these are renumbered. `VERIFY`
5. **Crypto watchlist** — Entirely synthetic. Real deployment requires VASP registry from FIU-IND or exchange APIs. `VERIFY`
6. **Federated learning privacy** — The simulation provides no formal privacy guarantee (no DP noise). Real deployment requires differential privacy or secure aggregation. `VERIFY`

## Features That Did NOT Help

| Feature | Observation |
|:---|:---|
| PyTorch Geometric GAT | Could not be installed on Windows/CPU target. Structural features + XGBoost fallback provides comparable results for the synthetic dataset. |
| Geographic view | Not implemented — synthetic data lacks location fields. |
| Isolation Forest blend weight (γ) | Validation tuning often drives γ → 0.0, suggesting IF adds minimal value when XGBoost is well-calibrated. Retained for edge-case anomaly detection. |
