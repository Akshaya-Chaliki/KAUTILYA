# KAUTILYA — Offline Financial Cyber-Forensics War Room

> **Case file under a running clock.** An air-gapped, court-ready cyber-forensics workbench built for police cyber cells to trace mule networks, prioritize Golden-Hour account freezes, compute pro-rata victim refunds, and generate cryptographically verifiable evidence dossiers.

![Kautilya Header](docs/assets/kautilya-header.png)

---

## 1. Executive Summary

Financial cybercrime in India operates at UPI/IMPS speed: stolen funds are split across layered mule accounts, consolidated into shell entities, and exited through crypto/VASP off-ramps within hours. **Kautilya** equips **Investigators (Makers)** and **Supervisors (Checkers)** with a deterministic, 100% offline forensic platform that:

- **Ingests** bank statements (CSV & offline `pdfplumber`/OCR PDFs) and multilingual FIRs (English, Hindi, Telugu).
- **Traces** multi-hop money flows (`Victims → Mules → Shells → Collector → Off-ramp`) with **Pass-Through Ratio (PTR)** and **Dwell-Time** scoring.
- **Enforces** human-in-the-loop **Maker-Checker** governance before any bank freeze order (Section 94 BNSS / Section 102 CrPC) or PKCS#7 signature is issued.
- **Verifies** every action in a **SHA-256 hash-chained audit ledger** and **Merkle evidence bundle** for court admissibility.

---

## 2. Canonical Benchmark Invariants (*Operation Golden Hour*)

| Metric | Verified Value |
| :--- | :--- |
| **Traced Remaining (Recoverable)** | `₹13,00,000` |
| **Golden-Hour Share** | `41.9%` (`₹13,00,000` still in bank accounts vs `₹18,00,000` exited) |
| **Network Topology** | `13` nodes / `14` edges |
| **Primary Collector** | `Z` — **Bluepeak Enterprises** |
| **Top Flagged Mule (`A1`)** | Risk Score `96.1` · **PTR** `0.968` |

---

## 3. System Architecture & Workflows

### 3.1 End-to-End Forensic Pipeline

```mermaid
flowchart LR
    A["1. Intake<br/>CSV / PDF / FIR"] --> B["2. Graph Engine<br/>13 Nodes / 14 Edges"]
    B --> C["3. Risk & XAI<br/>PTR + Dwell + Velocity"]
    C --> D["4. Maker-Checker<br/>Investigator -> Supervisor"]
    D --> E["5. Court Outputs<br/>Signed PDFs + Merkle Ledger"]
```

### 3.2 Maker-Checker Freeze Approval Sequence

```mermaid
sequenceDiagram
    participant Inv as Investigator (Maker)
    participant UI as Kautilya War Room
    participant Sup as Supervisor (Checker)
    participant Audit as SHA-256 Audit Ledger

    Inv->>UI: Select flagged accounts & submit Freeze Request
    UI->>Audit: Log FREEZE_REQUESTED (hash-chained)
    Sup->>UI: Review path, risk & Section 94 BNSS draft
    Sup->>UI: Approve & Sign (PKCS#7)
    UI->>Audit: Log FREEZE_APPROVED + Signed PDF hash
    UI-->>Sup: Download Signed Bank Freeze Order (.pdf)
```

---

## 4. Complete UI Walkthrough

### 4.1 Hero, Login & Offline TOTP Enrolment
Two-step local authentication with password verification followed by offline QR/TOTP 6-digit MFA.

| Hero Landing | Operator Sign-In | Offline TOTP Enrolment |
| :---: | :---: | :---: |
| ![Hero Page](docs/screenshots/00-hero-page.png) | ![Login Page](docs/screenshots/01-hero-and-login.png) | ![TOTP Enrolment](docs/screenshots/01b-totp-enrolment.png) |

---

### 4.2 Intake & Investigation
Dense `Cases & intake` table with pinned **Operation Golden Hour** money line, ranked **Alert Queue** with plain-English XAI bars, **Money-Flow Graph** swim-lanes, **Geo-Flow Map**, and cross-case **Kautilya Nexus** correlation.

| Cases & Intake | Alert Queue & XAI | Money-Flow Graph |
| :---: | :---: | :---: |
| ![Cases and Intake](docs/screenshots/02-ingestion-studio.png) | ![Alert Queue](docs/screenshots/03-alert-queue-inspector.png) | ![Money Flow Graph](docs/screenshots/04-money-flow-graph.png) |

| Geo-Flow Map | Kautilya Nexus |
| :---: | :---: |
| ![Geo Flow Map](docs/screenshots/14-geo-flow-map.png) | ![Kautilya Nexus](docs/screenshots/15-kautilya-nexus.png) |

---

### 4.3 Temporal Replay & Recovery
Chronological **Fund-Trail Replay**, **Network Timeline**, **Freeze & What-If** counterfactual decay analysis, **Victim Refunds** pro-rata attribution, and **Crypto Watchlist** off-ramp matching.

| Fund-Trail Replay | Network Timeline | Freeze & What-If |
| :---: | :---: | :---: |
| ![Fund Trail Replay](docs/screenshots/05-fund-trail-replay.png) | ![Network Timeline](docs/screenshots/12-network-timeline.png) | ![Freeze and What-If](docs/screenshots/06-freeze-and-what-if.png) |

| Victim Refunds | Crypto Watchlist |
| :---: | :---: |
| ![Victim Refunds](docs/screenshots/07-victim-refunds.png) | ![Crypto Watchlist](docs/screenshots/10-crypto-watchlist.png) |

---

### 4.4 Governance, Copilot, Legal RAG & Audit
Read-only **Copilot** query console, **Checks & approvals** pipeline, **Legal RAG** statute retrieval, and **Evidence & Audit** SHA-256 hash-chain verification.

| Copilot Query Console | Checks & Approvals | Legal RAG | Evidence & Audit |
| :---: | :---: | :---: | :---: |
| ![Copilot](docs/screenshots/11-copilot-and-legal-rag.png) | ![Agents Pipeline](docs/screenshots/08-agents-pipeline.png) | ![Legal RAG](docs/screenshots/11b-legal-rag.png) | ![Evidence Audit](docs/screenshots/09-evidence-audit.png) |

---

## 5. Court-Ready PDF Reports

Kautilya's backend (`backend/kautilya/reports/pdf_builder.py`) generates four A4 forensic PDFs with **DRAFT — UNSIGNED** watermarks prior to supervisor approval and **PKCS#7** digital signature blocks upon sign-off:

1. **Bank Freeze Order** (`freeze_letter`) — Section 94 BNSS / Section 102 CrPC notice.
2. **Victim Refund Attribution** (`refund_attribution`) — Pro-rata vs traced-share breakdown.
3. **Crypto Suspicious Transaction Report** (`crypto_str`) — Offline VASP watchlist match.
4. **Chain-of-Custody Evidence Dossier** (`evidence_dossier`) — Multi-page audit log + Merkle seal.

![Signed A4 PDF Sample](docs/screenshots/13-a4-signed-pdf-sample.png)

---

## 6. Tech Stack & Quick Start

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Cytoscape.js, self-hosted `IBM Plex Sans` / `IBM Plex Mono` / `Noto Sans Devanagari` / `Noto Sans Telugu` (`.woff2`).
- **Backend:** Python 3.13, FastAPI, Uvicorn, NetworkX, `pdfplumber`, ReportLab, PyOTP, Cryptography.
- **Testing:** `pytest` (backend), Vitest (frontend unit), Playwright (E2E).

```powershell
# 1. Start Backend (Port 8000)
cd backend
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000

# 2. Start Frontend (Port 5173)
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```
