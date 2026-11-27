# KAUTILYA — Complete Architecture, Component Guide, Worked Walkthrough & Jury Viva Prep

> **"Follow the money. Explain every step. Require human sign-off before action."**

---

## 1. What Is KAUTILYA?

**KAUTILYA** (*The AI Investigator Copilot for Financial Crime*) is an **on-premise, CPU-only, 100% air-gapped cyber-fraud investigation, fund-recovery, and court-reporting workbench** built by **Team Clearly Cofused** (`D. Manju Mukesh` [Leader], `K. Sravani`, `Ch. Akshaya`, `T. Purnima`, `A. Satya Sumanth`, `J. Yasaswini`).

Designed for Indian cyber-crime police stations, Law Enforcement Agencies (LEAs), FIU-IND compliance cells, and bank AML/fraud teams, KAUTILYA takes an investigation all the way from **"where did the money go?"** to **"whose money is still held, what freeze/deadline/court action is required next, and here is the cryptographically signed A4 PDF packet."**

---


## 2. Which Problem Does It Solve?

### A. The Golden-Hour Speed Mismatch
- In organized cyber-fraud (digital arrest, UPI scams, task/investment fraud), stolen funds are split across mule accounts, layered through shell entities, and cashed out via crypto off-ramps within **hours** (`6 hours 25 minutes` from `10:05 IST` to `16:30 IST` in our canonical scenario).
- Manual cross-bank reconciliation using spreadsheets and email notices takes **3–7 days**, by which point intermediary accounts are drained to ₹0.

### B. The "Refund Gap" & Post-Freeze Bottlenecks
Even when national platforms (`NCRP / 1930`, `CFCFRMS`) freeze initial funds, agencies still face four major gaps highlighted in our project brief (`README.md`):
- **₹22,845.73 crore** cyber-fraud losses reported in India in 2024 across **36,37,288** incidents, yet out of **~₹8,690 crore** frozen, only **~₹167 crore (~2%)** reached victims as refunds.
1. **Cross-bank Graph Tracing:** Reconstructing 3–5 hop trails from bank CSVs, scanned/digital PDF statements, and unstructured victim complaints in seconds.
2. **Commingled Refund Attribution:** Determining each victim's exact integer-rupee share when multiple victims' stolen funds mix inside the same mule or collector account.
3. **90-Day Hold Expiry Management:** Preventing silent auto-unfreezing after 90 days by tracking **15-day SHO notice deadlines**, statutory extensions (up to +90 days), and judicial order coverage.
4. **Court-Admissible Documentation:** Replacing fragile browser screenshots with selectable-text, A4 portrait PDFs, `pyHanko` PKCS#7 digital signatures, SHA-256 hash chains, Merkle QR proofs, and current **BNSS 2023 / BSA 2023 / PMLA 2002** statutory citations.

> **Role in the Ecosystem:** KAUTILYA complements existing national platforms (`NCRP`, `CFCFRMS`, `Suspect Registry`, `MuleHunter.AI`) without replacing any of them.

---

## 3. How the Solution Is Made — Principles & System Architecture

### Four Non-Negotiable Engineering Principles
1. **No LLM Ever Computes Numbers:** Every rupee balance, conservation equation, priority rank, risk probability, and victim refund share comes deterministically from integer-rupee ledgers (`int`) and exact rational fractions (`fractions.Fraction`).
2. **Explainability by Design:** Every flag pairs deterministic business rules + classical ML scores + SHAP local attributions + TF-IDF statutory chunks from actual Indian law texts (`data/legal/`).
3. **Human-in-the-Loop Gate:** No account freeze, hold extension, legal-direction update, or final PDF cryptographic signature can execute without explicit **Supervisor** clearance (`X-Kautilya-Role: supervisor`).
4. **100% Air-Gapped CPU Execution:** Zero external API calls, cloud LLMs, CDNs, or web fonts. Runs inside offline Docker containers on standard CPU hardware.

### High-Level 5-Layer System Architecture

```mermaid
flowchart TD
    subgraph L1["Layer 1: Multi-Modal Ingestion & Conservation"]
        I1["Bank CSVs\n(accounts.csv, transactions.csv)"] --> V1["Parsers & Schema Validator"]
        I2["Bank Statement PDFs\n(pdfplumber + Tesseract OCR)"] --> V1
        I3["Victim Complaints / FIR Text\n(INR, IFSC, UTR, VPA Extractor)"] --> V1
        V1 --> C1["Conservation Check\n(Victim Out = Offramp + Held)"]
    end

    subgraph L2["Layer 2: Network & Hybrid ML Intelligence"]
        C1 --> F1["Behavioural Profiler\n(PTR, Dwell, Speed, Fan-In)"]
        C1 --> G1["NetworkX Directed Graph\n(PageRank, Betweenness, Collector Z)"]
        F1 & G1 --> S1["Hybrid Scoring Engine\n(Rules + Logistic + XGBoost + Isolation Forest)"]
        S1 --> X1["SHAP TreeExplainer\n(Local Feature Contributions)"]
        G1 --> E1["Entity Resolution\n(Phone, PAN, Device/SIM, Shell Directors)"]
        G1 --> CW["Synthetic VASP Matcher\n(Offline Watchlist & Draft STR)"]
    end

    subgraph L3["Layer 3: Golden-Hour Recovery & Attribution"]
        S1 & G1 --> R1["Freeze Prioritization\n(Priority = Balance x Risk / 100)"]
        R1 --> W1["What-If Delay Simulator\n(0h to 24h Leakage Curve)"]
        C1 & G1 --> VA["Victim-Wise Refund Attribution\n(Traced Fraction vs Loss Pro-Rata)"]
        R1 --> HD["90-Day Hold Deadline Engine\n(15d SHO Notice, +90d Extension, BNSS Order)"]
    end

    subgraph L4["Layer 4: Orchestration, Legal RAG & Copilot"]
        C1 & S1 & E1 & R1 --> AG["7 Logged Forensic Agents\n(Under Supervisor Controller)"]
        X1 --> LR["TF-IDF Legal RAG\n(BNSS 2023, PMLA 2002, BSA 2023, IT Act, FIU-IND)"]
        G1 --> CP["Allow-Listed Read-Only Copilot\n(5 Safe Query Intents)"]
    end

    subgraph L5["Layer 5: RBAC War Room, Audit Chain & Signed A4 PDFs"]
        AG --> HG{{"Supervisor Approval Gate\n(viewer / investigator -> 403 Forbidden)"}}
        HG -- "Approve Freezes / Sign PDFs" --> HC["SHA-256 Hash Chain & 5-Leaf Merkle Tree"]
        HC --> PDF["ReportLab A4 PDF Engine + Bundled DejaVu Fonts\n(ISO 18004 QR + DRAFT Watermark)"]
        PDF --> SIG["pyHanko PKCS#7 / CMS Signature\n(Cert Key Outside Git & Frontend)"]
        HC --> UI["React 18 + TypeScript + Cytoscape.js War Room\n(12 Screens + PII Masking)"]
    end
```

### Multi-Agent Orchestration & Human Gate Flow

```mermaid
flowchart LR
    A1["1. TriageAgent\n(Validate & Conservation)"] --> A2["2. TracerAgent\n(Graph & Collector Z)"]
    A2 --> A3["3. AnalystAgent\n(Rules, ML & Risk Scores)"]
    A3 --> A4["4. EntityResolverAgent\n(Mule & Offramp Linkages)"]
    A4 --> A5["5. RecoveryAgent\n(Balances & Freeze Rank)"]
    A5 --> GATE{{"Mandatory Human Approval Gate\nStatus: AWAITING_APPROVAL"}}
    GATE -- "Supervisor Approves\n(POST /freeze/approve)" --> A6["6. LegalAgent\n(BNSS §106 & §94 + Draft STR)"]
    A6 --> A7["7. ReportAgent\n(Final Forensic Dossier Seal)"]
```

### Real A4 PDF Generation & pyHanko Signing Lifecycle

```mermaid
sequenceDiagram
    participant UI as React 18 War Room
    participant API as FastAPI RBAC Router
    participant SVC as Report Service
    participant RPT as ReportLab + qrcode
    participant HANKO as pyHanko Signer
    participant AUD as SHA-256 Audit Chain

    UI->>API: GET /cases/{id}/reports/qr (X-Kautilya-Role)
    API->>SVC: Build metadata + mask PII if viewer
    SVC-->>UI: Scannable ISO 18004 SVG QR + report_number

    UI->>API: GET /cases/{id}/reports/pdf (Draft Download)
    API->>SVC: generate_report_pdf(sign=false, role=role)
    SVC->>RPT: Render A4 Portrait (18mm margins, DejaVu ₹, "DRAFT - UNSIGNED")
    SVC->>AUD: Log action="report_generated" (SHA-256 block)
    API-->>UI: application/pdf (Masked for viewer)

    UI->>API: POST /cases/{id}/reports/sign (Supervisor Only)
    Note over API: Non-supervisor (viewer / investigator) -> HTTP 403
    API->>SVC: generate_report_pdf(sign=true, actor=supervisor)
    SVC->>RPT: Render Clean A4 Portrait (No DRAFT watermark, Cert Fingerprint)
    SVC->>HANKO: Sign ByteRange using local PKCS#12 cert (.gitignore)
    SVC->>AUD: Log action="report_signed" (SHA-256 block)
    API-->>UI: Signed metadata + GET /reports/signed/{report_number}
```

---

## 4. Complete Component-by-Component Description

### A. Backend Modules (`backend/kautilya/`)

| Component | Key File Paths | Core Behaviour & Algorithms |
|---|---|---|
| **Ingestion & Validation** | `ingestion/parsers.py`, `ingestion/extractor.py`, `ingestion/validator.py`, `api/ingestion_routes.py` | Reads CSV ledgers, extracts tabular transactions from digital/scanned bank PDFs (`pdfplumber` + Tesseract OCR), parses unstructured FIR/complaint narratives (Indian currency, IFSC, UTR/UPI IDs, phones), removes duplicates/non-positive entries, and checks `victim_outflow == offramp_inflow + intermediary_balances`. Infers roles cleanly if `accounts.csv` is omitted. |
| **Behavioural Feature Engine** | `features/behaviour.py` | Extracts per-account: `inflow`, `outflow`, `ptr = outflow / inflow`, `retention = 1 - ptr`, `dwell_minutes` (time from last credit to first debit $\ge 50\%$ inflow), `speed = exp(-dwell / 120)`, `unrelated_senders`, `fan_in = min(unrelated_senders / 5, 1)`, and `new_counterparty`. |
| **Rules & Hybrid ML Scoring** | `scoring/rules.py`, `scoring/logistic_core.py`, `scoring/ml_models.py`, `scoring/explain.py`, `scoring/retrain.py` | Evaluates 4 deterministic rules (`many_to_one` $\ge 2$ senders, `fast_forwarding` `< 120` min, `high_pass_through` $\text{PTR} \ge 0.85$, `collector_node` $\ge 3$ senders); computes logistic score ($z = -4.0 + 3.2\text{ptr} + 2.5\text{speed} + 1.1\text{fan\_in} + 1.8\text{new\_cp}$, $R = 100/(1+e^{-z})$); supports blended XGBoost + Isolation Forest (`DEFAULT_BLEND_WEIGHTS`: `alpha=0.25, beta=0.55, gamma=0.20`), SHAP local feature explanations, and regression-guarded retraining (`feedback/store.py`). |
| **Graph & Entity Resolution** | `graph/builder.py`, `graph/analysis.py`, `entities/` | Constructs directed NetworkX multigraph/digraph; calculates weighted PageRank, betweenness centrality, simple flow paths (`trace_paths`), cycles, and top collector (`Z`); resolves linked devices, SIMs, phone/PAN clusters, and shell company shared directors (`device_sim.py`, `resolution.py`, `shell_company.py`). |
| **Recovery, Attribution & Deadlines** | `recovery/balances.py`, `recovery/freeze_list.py`, `recovery/attribution.py`, `recovery/deadlines.py` | Tracks running integer-rupee balances; ranks freeze priority (`Balance × Risk / 100`); runs chronological `what_if()` leakage curves across `0h–24h`; computes exact **Victim-wise Refund Attribution** (`traced` via chronological `fractions.Fraction` replay & `loss_pro_rata`) with `largest_remainder_round`; manages **90-day bank holds**, **15-day SHO notice windows**, extensions (up to `+90` days), and legal-direction coverage (`covered by legal direction`). |
| **Crypto Watchlist Matcher** | `crypto/matcher.py`, `crypto/watchlist.json` | Offline synthetic VASP registry (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`) enriching graph nodes/alerts and drafting structured FIU-IND STR clauses. |
| **7 Agents & Supervisor** | `agents/supervisor.py`, `agents/agents.py`, `agents/base.py` | Orchestrates Agents 1–5 up to `AWAITING_APPROVAL`, pauses safely at the human gate, and unlocks Agents 6 (`LegalAgent` — **BNSS 2023 §106 & §94** requisitions + STR drafting) and 7 (`ReportAgent`) only after Supervisor approval. |
| **Legal RAG & Safe Copilot** | `legal_rag/rag.py`, `copilot/query_engine.py` | Indexes local `.txt` statutes (`data/legal/`) using scikit-learn `TfidfVectorizer` + cosine similarity (`threshold=0.05` prevents fabricated citations). Copilot executes only 5 allow-listed graph intents (`senders_to_node`, `accounts_connected_to`, `shared_directors`, `shared_devices`, `top_collectors`). |
| **RBAC, Audit Chain & Merkle** | `api/roles.py`, `audit/log.py`, `evidence/hash_chain.py`, `evidence/merkle.py` | Enforces `X-Kautilya-Role` (`viewer`, `investigator`, `supervisor`, defaulting to least-privilege `viewer`), masks PII (`mask_account`, `mask_phone`, `mask_pan`), maintains append-only `H_i = SHA256(H_{i-1} || digest(e_i) || t_i)`, and builds 5-leaf Merkle trees with tamper detection. |
| **A4 PDF & Signing System** | `reports/pdf_builder.py`, `reports/formatting.py`, `reports/service.py`, `reports/signing.py`, `reports/setup_cert.py`, `api/report_routes.py` | Produces 4 selectable-text A4 PDF reports with embedded `DejaVuSans` fonts (`₹`), `Asia/Kolkata` timestamps, scannable ISO 18004 QR seals, `"DRAFT - UNSIGNED"` draft watermark, and Supervisor-only `pyHanko` PKCS#7 signatures verified via `/reports/verify`. |

---

### B. Frontend War Room Screens (`frontend/src/`)

| # | Screen / Component | Key Capabilities |
|---|---|---|
| **0** | **Entry & Global Chrome** (`HeroPage.tsx`, `LoginPage.tsx`, `TopHeader.tsx`, `CommandPalette.tsx`) | Video hero intro, 3-role RBAC login, `Cmd/Ctrl+K` quick jump, Golden-Hour `₹/sec` leakage ticker, Scenario Switch, Performance Mode (FPS auto-guard), 30s Guided Demo with offline speech narration. |
| **1** | **Ingestion Studio** (`IngestionStudio.tsx`) | Search/filter 11 ready-to-load cases, upload CSV/PDF/complaint text with row diagnostics, or run the 10-typology synthetic generator. |
| **2** | **Alert Queue** (`AlertQueue.tsx`) | Risk-ranked flagged entities (`HIGH` default), plain-English entity alerts (`EntityLabel`), and SHAP contribution bars. |
| **3** | **Money-Flow Graph & Node Inspector** (`MoneyFlowGraph.tsx`, `NodeInspector.tsx`) | Cytoscape interactive directed graph with lane layout & animated flow trails; wide 3-column *Evidence → Reasoning → Law* modal. |
| **4** | **Fund-Trail Replay** (`FundTrailReplay.tsx`) | Step-by-step chronological ledger (`0.5x` / `1x` / `2x` speed), UTR refs, `Asia/Kolkata` IST timestamps, cumulative balances. |
| **5** | **Network Timeline** (`NetworkTimelinePanel.tsx`) | Temporal burst & layering scrubbing slider. |
| **6** | **Freeze & What-If** (`FreezeListPanel.tsx`, `WhatIfPanel.tsx`, `FreezeLetterModal.tsx`) | Manual vs. Kautilya recovery comparison, `PeakChart` decay spline, **Group by Bank** modal with real scannable QR, A4 PDF Download/Sign, 90-day Hold Deadline controls, and Supervisor-only **Approve All Freezes**. |
| **7** | **Victim Refunds** (`VictimRefundsPanel.tsx`) | 3-column layout (*Victims → Trail → Report*), **Traced pro-rata** vs. **Loss pro-rata** comparison with rupee deltas, clear `"Share of held pool"` and `"Share of victim's loss"` labels, and consolidated or per-victim signed A4 PDF reports. |
| **8** | **Agent Trace** (`AgentPipelinePanel.tsx`) | Live telemetry of all 7 forensic agents, step logs, and Human Approval Gate lock/unlock status. |
| **9** | **Evidence & Audit** (`EvidenceAuditPanel.tsx`) | Hash-chain ledger, 5-leaf Merkle root + scannable QR, interactive **Simulate Tampering / Restore** check, and Court Dossier A4 PDF export/signing. |
| **10** | **Crypto Watchlist** (`CryptoWatchlistPanel.tsx`) | Search/filter/sort synthetic VASP matches (`Synthetic watchlist, offline match`), victim-to-offramp trail, Draft STR panel & A4 PDF Download/Sign. |
| **11** | **Investigation Copilot** (`CopilotPanel.tsx`) | Natural-language Q&A resolving friendly entity names (`Bluepeak Enterprises` → `Z`) and node IDs cleanly on allow-listed intents. |
| **12** | **Legal RAG** (`LegalRagPanel.tsx`) | Query and inspect indexed statutes across **BNSS 2023**, **BNS 2023**, **PMLA 2002**, **IT Act 2000**, and **FIU-IND** guidance. |

---

## 5. All Types of Cases KAUTILYA Solves

1. **Mule & Shell Layering (`layering`)**: Victims → Mules → Shell Companies → Central Collector → Off-ramp (including *Operation Golden Hour* and `easy`/`medium`/`hard` camouflage presets).
2. **Fan-In / Fan-Out Aggregation (`fan_in_out`)**: Multiple victims converging on a single aggregator mule, then fanning out.
3. **Circular / Wash Trading (`circular`)**: Closed cycles across shell accounts disguised to break naive tracing.
4. **Structuring / Smurfing (`structuring`)**: Split deposits engineered below fixed transaction alert thresholds.
5. **Dormant Account Activation (`dormant`)**: Long-idle accounts suddenly exhibiting rapid pass-through bursts.
6. **UPI Collect-Request Fraud (`upi_collect_scam`)**: Phishing payment-collect mandates draining multiple victims into mule VPAs.
7. **UPI QR-Swap Fraud (`upi_qr_swap`)**: Tampered storefront QR redirecting customer transfers to fraudster VPAs.
8. **Digital-Arrest Extortion (`upi_digital_arrest`)**: Repeated coerced high-value transfers from a single targeted victim.
9. **Fake Refund Scam (`upi_refund_fraud`)**: Victim tricked into authorizing a debit disguised as an incoming refund.
10. **Mule-VPA Churn (`upi_mule_churn`)**: Short-lived (<7 day) high-volume VPAs linked by shared Device/SIM fingerprints.
- **Hard Negatives:** Legitimate high-turnover merchants, landlords, and aggregators used to guard against false positives.
- **Unstructured Custom Ingestion:** Arbitrary uploaded bank CSVs, `pdfplumber` bank PDFs, or Indian FIR/complaint narratives.

---

## 6. Technologies Used

### Backend & Forensic Engine (`backend/requirements.txt`)
- **Python 3.11+**, **FastAPI** (`>=0.104.0,<1.0.0`), **Uvicorn** (`>=0.24.0,<1.0.0`), **Pydantic** (`>=2.5.0,<3.0.0`) — typed REST endpoints and RBAC dependencies.
- **XGBoost** (`>=2.0.0,<3.0.0`), **scikit-learn** (`>=1.3.0,<1.6.0`), **NumPy**, **Pandas**, **Joblib** — hybrid classification, anomaly detection, TF-IDF Legal RAG, model serialization.
- **NetworkX** (`>=3.1,<4.0`) — graph topology, shortest/simple paths, weighted PageRank, betweenness centrality, cycle detection.
- **pdfplumber** (`>=0.10.0,<1.0.0`), **pytesseract** — bank statement PDF table and OCR extraction.
- **ReportLab** (`4.4.6`), **pyHanko** (`0.38.2`), **pyhanko-certvalidator** (`0.33.0`), **qrcode** (`8.2`), **cryptography** (`50.0.2`), **PyMuPDF (`fitz`)**, **OpenCV (`cv2`)**, local **DejaVuSans** TTF font family — A4 vector PDF layout (`₹` embedding), ISO 18004 QR codes, PKCS#7/CMS signatures, automated verification.

### Frontend (`frontend/package.json`)
- **React 18** (`^18.3.1`), **TypeScript** (`^5.6.3`), **Vite** (`^5.4.11`), **Tailwind CSS** (`^3.4.15`) — air-gapped War Room SPA & glassmorphism design system.
- **Cytoscape.js** (`^3.30.2`) — interactive financial trail topology.
- **Axios** (`^1.7.7`), **Lucide React** (`^0.460.0`) — typed HTTP client with `X-Kautilya-Role` header injection & binary PDF Blob downloads.

### Quality Assurance & Deployment
- **Pytest** (`260` passing tests), **Vitest** + Testing Library (`12` suites, `49` passing tests), **Playwright** (`1.50.0`) Chromium E2E suite, **Docker & Nginx** (`docker/Dockerfile.backend`, `Dockerfile.frontend`, `nginx.conf`, `docker-compose.yml`).

---

## 7. Why Only Synthetic Data Is Used

1. **Statutory Privacy & Banking Secrecy (DPDP Act 2023):** Real bank statements, Aadhaar/PAN, IFSC/account numbers, phone numbers, and crypto wallet dossiers cannot be exposed in source control or public demonstrations.
2. **Exact Ground-Truth Labels for Evaluation:** Real-world fraud labels suffer from undetected false negatives. Synthetic typologies embed known `is_mule` labels alongside **Hard Negatives**, enabling verified cross-seed evaluation (`README.md` / `docs/evaluation_results.md`: **Precision `98.21% ± 2.25%`**, **Recall `100.00% ± 0.00%`**, **FPR `0.10% ± 0.13%`**, **ROC-AUC `0.9995 ± 0.0006`**, **Recoverable Amount Error `0.00%`**).
3. **Exact Conservation & Attribution Proofs:** Enables deterministic rupee verification across every graph hop without rounding drift.
4. **Clear Synthetic Guardrails:** Real exchange names were replaced with fictional VASPs (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`), UI footers display synthetic disclaimers, and every A4 PDF page carries **`"SYNTHETIC DEMO DATA"`**.

---

## 8. Top-to-Bottom Worked Example: *"Operation Golden Hour"*

Using the canonical dataset ([accounts.csv](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/data/sample/accounts.csv) & [transactions.csv](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/data/sample/transactions.csv)):

1. **Money Conservation (`T01`–`T14`):**
   - `10:05 IST` (UPI): `V1 -> A1 (₹8,00,000)`, `V2 -> A1 (₹7,50,000)`, `V3 -> A2 (₹6,00,000)`, `V4 -> A3 (₹5,50,000)`, `V5 -> A4 (₹4,00,000)` → **Victim Loss = `₹31,00,000`**.
   - `10:40`–`14:00 IST` (NEFT/RTGS): `A1` forwards `₹10,00,000` to `CO_X` and `₹5,00,000` to `CO_Y` (retaining `₹50,000`); `A2` forwards all `₹6,00,000` (`₹5,00,000` to `CO_X`, `₹1,00,000` to `Z`; leaving `₹0`); `A3` sends `₹5,00,000` to `CO_Y` (retaining `₹50,000`); `A4` sends `₹3,50,000` to `CO_Y` (retaining `₹50,000`); `CO_X` (`₹15L` in) sends `₹12,00,000` to `Z` (retaining `₹3,00,000`); `CO_Y` (`₹13.5L` in) sends `₹9,50,000` to `Z` (retaining `₹4,00,000`).
   - `16:30 IST` (`T14`, RTGS): Collector `Z` (`₹22,50,000` in) wires `₹18,00,000` to `OFFRAMP`, retaining **`₹4,50,000`**.
   - **Check:** `₹31,00,000 = ₹18,00,000 (OFFRAMP) + ₹13,00,000 (Z + CO_Y + CO_X + A1 + A3 + A4)`.

2. **Scoring Example (`A1` — *Rohit K. Yadav*):**
   - `inflow = ₹15,50,000`, `outflow = ₹15,00,000` → `PTR = 0.9677` (`96.8%`), `dwell = 35 min`, `speed = 0.747`, `fan_in = 0.4`.
   - Fires `many_to_one`, `fast_forwarding`, `high_pass_through` → **Risk Score = `96.1 / 100` (`HIGH`)**.

3. **Freeze Priority & What-If Leakage:**
   - Top freeze priority (`Balance × Risk / 100`): `Z` (`₹4,50,000`), `CO_Y` (`₹4,00,000`), `CO_X` (`₹3,00,000`), `A3` (`₹50,000`), `A4` (`₹50,000`), `A1` (`₹50,000`) → Total Held = **`₹13,00,000 (41.9%)`**. (`A2` has `₹0` balance and is excluded from freeze priority.)
   - **Crypto Watchlist:** Matches `OFFRAMP` to synthetic **`CoinHaven / P2P Settlement Escrow`** (`USDT TRC-20`, `₹18,00,000`) and prepares Draft STR.

4. **Victim-Wise Refund Attribution (`backend/kautilya/recovery/attribution.py`):**

   | Victim | Loss (₹) | Traced Pro-Rata (₹) | Share of Held Pool (%) | Share of Victim's Loss (%) | Loss Pro-Rata (₹) |
   |---|---|---|---|---|---|
   | **V1** (*Rakesh Menon*) | `₹8,00,000` | **`₹3,24,397`** | `24.95%` | `40.55%` | `₹3,35,484` |
   | **V2** (*Sunita Agarwal*) | `₹7,50,000` | **`₹3,04,122`** | `23.39%` | `40.55%` | `₹3,14,516` |
   | **V3** (*Dr. Imran Sheikh*) | `₹6,00,000` | **`₹2,00,000`** | `15.38%` | `33.33%` | `₹2,51,613` |
   | **V4** (*Lakshmi Narayanan*) | `₹5,50,000` | **`₹2,68,518`** | `20.66%` | `48.82%` | `₹2,30,645` |
   | **V5** (*Harpreet Gill*) | `₹4,00,000` | **`₹2,02,963`** | `15.61%` | `50.74%` | `₹1,67,742` |
   | **Total Reconciled** | **`₹31,00,000`** | **`₹13,00,000`** | **`100.00%`** | **`41.94%`** | **`₹13,00,000`** |

5. **Approval, Hold Clock & Signed A4 PDF:**
   - Supervisor approves freezes (starts 90-day BNSS hold + 15-day SHO notice alert) and clicks **Approve & Sign PDF** → downloads a cryptographically signed A4 PDF with QR seal, `KTY-...` report number, `Asia/Kolkata` timestamp, and SHA-256 audit log entry.

---

## 9. Jury / Panel Viva Questions & Model Answers

### Group 1: Architecture & Product Design
1. **Why did you build KAUTILYA when NCRP (1930) and CFCFRMS already exist?**
   - NCRP triggers immediate holds, creating the ~₹8,690 Cr frozen vs. ~₹167 Cr refunded gap. KAUTILYA bridges post-complaint tracing, cross-bank network visualization, commingled refund attribution, 90-day hold tracking, and signed court packets in one offline tool.
2. **Why is your system completely offline/air-gapped with no cloud LLMs?**
   - Police cyber cells and bank fraud units handle sensitive KYC and investigation trails under **DPDP Act 2023** restrictions. Zero external network/API dependencies guarantee zero data leakage and predictable CPU latency.
3. **How do you prevent AI/LLM hallucination in financial amounts or legal sections?**
   - Deterministic Python integer/`Fraction` math handles 100% of numbers; `LegalRAG` uses strict TF-IDF cosine retrieval (`>= 0.05` threshold) over bundled Indian statute texts; the `Copilot` accepts only 5 allow-listed read-only graph intents.

### Group 2: Machine Learning, Features & Accuracy
4. **Why combine Rules + Logistic Regression + XGBoost + Isolation Forest?**
   - Rules catch clear policy breaches immediately; Logistic Regression offers linear weights; XGBoost models non-linear combinations across behavioural and NetworkX centrality features; Isolation Forest catches novel anomalies. SHAP explains every score to investigators and courts.
5. **What prevents false positives against legitimate businesses (e.g., merchants/landlords)?**
   - Hard-negative synthetic classes during evaluation (`0.10%` measured FPR), multi-factor behaviour rules (combining fast dwell `<120m` + pass-through `>=85%` + fan-in), and mandatory human Supervisor sign-off before freeze execution.
6. **How is model retraining safeguarded?**
   - Investigator feedback is stored (`feedback/store.py`) and retrained offline (`scoring/retrain.py`) behind regression-guard checks comparing new metrics against baseline hold-out splits before deployment.

### Group 3: Forensic Accounting, Math & Crypto
7. **Why use `fractions.Fraction` + largest-remainder rounding for Victim Refunds?**
   - Standard IEEE-754 floats accumulate rupee rounding errors when splitting commingled pools across hops. Exact rational tracking + largest-remainder guarantees `sum(victim_shares) + unattributed == total_held` to the exact rupee (`₹13,00,000`).
8. **What happens if an account sends more money out than it received from tracked victims?**
   - Chronological replay caps traced attribution at available balance, classifies the unknown shortfall as `"unattributed"`, and emits an explicit warning in the API, UI, and PDF report.
9. **Why show both `Share of held pool` and `Share of victim's loss`?**
   - Showing only `24.95%` (share of the ₹13L pool) or only `40.55%` (recovery vs. V1's ₹8L loss) can confuse officers during restitution hearings. Showing both transparently prevents ambiguity.
10. **Is your crypto module tracing live blockchains?**
    - **No.** It performs deterministic offline matching against a synthetic VASP registry explicitly badged `"Synthetic watchlist, offline match"` (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`).

### Group 4: Law, RBAC, Cryptographic Signatures & Audit Proof
11. **Why do your Freeze Letters and agents cite BNSS 2023 (§106 & §94) instead of CrPC §91?**
    - Effective July 1, 2024, **BNSS 2023** replaced the CrPC (`Section 106` for seizure/freeze of suspected fraud property; `Section 94` for summoning bank/electronic records), alongside **BSA 2023 Section 63** (electronic evidence admissibility) and **PMLA 2002**.
12. **Why replace `window.print()` with backend ReportLab + `pyHanko` PDFs?**
    - Browser `window.print()` captured dark web chrome, clipped multi-page modals to 1 page, and had zero cryptographic proof. Backend ReportLab PDFs ensure crisp A4 white-paper typography, embedded `DejaVuSans` `₹` glyphs, `"Page X of Y"`, repeated headers, and real **PKCS#7 CMS cryptographic signatures (`pyHanko`)**.
13. **How do you prove a signed PDF or audit log wasn't tampered with?**
    - Audit actions form an append-only SHA-256 chain (`hash_chain.py`) + 5-leaf Merkle root (`merkle.py`); `pyHanko` signs the exact PDF `ByteRange`. Automated tests ([test_reports.py](file:///c:/Users/danni/OneDrive/Desktop/Kautilya/backend/tests/test_reports.py)) prove flipping even 1 byte in a signed PDF fails verification (`intact=False, valid=False`).
14. **Where are private keys stored, and what happens if a Viewer tries to sign or view unmasked PII?**
    - The local demo PKCS#12 keystore and passphrase are generated via `python -m kautilya.reports.setup_cert` inside gitignored `backend/kautilya/reports/certs/` and never exposed to the frontend. Server-side RBAC masks PII for `viewer` on every screen/PDF route and returns HTTP `403` if a `viewer` or `investigator` attempts freeze approval, hold extensions, signing, or downloading unmasked signed PDFs.

---

## 10. Current Verification Status

| Suite | Command | Latest Observed Result |
|---|---|---|
| **Backend Pytest** | `python -m pytest -q` (from `backend/`) | **260 passed** (covers formulas, ML, graph, agents, ingestion, attribution, deadlines, PDF layout, QR decode, RBAC & `pyHanko` signing) |
| **Frontend Vitest + Build** | `npm test -- --run; npx tsc --noEmit; npm run build` | **12 test files passed, 49 tests passed**; TypeScript & Vite build clean |
| **Playwright E2E** | `npx playwright test` (with local backend + frontend running) | Verified end-to-end flow including PDF downloads & Supervisor signing |
