# KAUTILYA — Complete Project Book & Technical Documentation

> **Case file under a running clock.** An offline, air-gapped financial cyber-forensics workbench for police cyber cells to trace mule networks, freeze stolen funds inside the Golden Hour, compute pro-rata victim refunds, and produce court-admissible evidence dossiers.

![Kautilya Header](docs/assets/kautilya-header.png)

---

## Table of Contents
1. [Executive Summary & Problem Statement](#1-executive-summary--problem-statement)
2. [Canonical Demo Invariants (*Operation Golden Hour*)](#2-canonical-demo-invariants-operation-golden-hour)
3. [System Architecture & Flowcharts](#3-system-architecture--flowcharts)
   - [3.1 High-Level System Architecture](#31-high-level-system-architecture)
   - [3.2 End-to-End Investigation Workflow](#32-end-to-end-investigation-workflow)
   - [3.3 Multi-Hop Money-Flow & PTR Tracing](#33-multi-hop-money-flow--ptr-tracing)
   - [3.4 Authentication & TOTP 2FA State Machine](#34-authentication--totp-2fa-state-machine)
   - [3.5 Maker-Checker Freeze Approval Sequence](#35-maker-checker-freeze-approval-sequence)
   - [3.6 Court-Ready PDF & Merkle Evidence Pipeline](#36-court-ready-pdf--merkle-evidence-pipeline)
4. [Complete UI Walkthrough (All 17 Screens)](#4-complete-ui-walkthrough-all-17-screens)
5. [Court-Ready PDF Reports](#5-court-ready-pdf-reports)
6. [Tech Stack & Quick Start](#6-tech-stack--quick-start)

---

## 1. Executive Summary & Problem Statement

In Indian cyber-financial fraud (UPI/IMPS/RTGS), stolen funds move through **3–5 mule hops** into shell companies and crypto/VASP off-ramps within **1–6 hours** (the **Golden Hour**). Manual spreadsheet reconciliation is too slow and lacks cryptographic chain-of-custody.

**Kautilya** solves this in a 100% offline, CPU-only workbench with:
- **Zero external network calls** (self-hosted fonts, offline `pdfplumber`/OCR PDF parsing, local TOTP 2FA).
- **Explainable AI (XAI)** using **Pass-Through Ratio (PTR)**, **Dwell Time**, and **Velocity** rather than black-box scores.
- **Strict Maker-Checker Governance**: Investigators (*Makers*) propose freezes; Supervisors (*Checkers*) review and **PKCS#7-sign** legal orders.
- **Tamper-Evident Audit**: Every action is appended to a **SHA-256 hash-chained ledger** with a **Merkle root**.

---

## 2. Canonical Demo Invariants (*Operation Golden Hour*)

| Metric | Verified Value | Meaning |
| :--- | :--- | :--- |
| **Traced Remaining** | `₹13,00,000` | Victim-attributed estimate from the supplied synthetic ledger; bank confirmation pending |
| **Golden-Hour Share** | `41.9%` | `₹13,00,000` recoverable vs `₹18,00,000` exited |
| **Network Topology** | `13` nodes / `14` edges | Entities and directed fund transfers |
| **Primary Collector** | `Z` — **Bluepeak Enterprises** | Final domestic consolidation shell |
| **Top Flagged Mule (`A1`)** | Risk `96.1` · **PTR** `0.968` | High-velocity pass-through mule |

---

## 3. System Architecture & Flowcharts

### 3.1 High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend (React 18 + Vite + TypeScript + Cytoscape.js)"]
        UI["17 Forensic Screens<br/>(Self-hosted IBM Plex Sans/Mono)"]
        State["useCaseData Hook + RBAC Masking"]
    end

    subgraph API["Backend (FastAPI + Uvicorn — Port 8000)"]
        Auth["Auth & TOTP 2FA<br/>(PyOTP + JWT)"]
        Ingest["Ingestion Engine<br/>(CSV + pdfplumber + FIR NLP)"]
        Graph["Graph & Risk Engine<br/>(NetworkX + PTR + Dwell)"]
        MC["Maker-Checker & PDF<br/>(ReportLab + PKCS#7)"]
        Audit["SHA-256 Hash Chain<br/>& Merkle Seal"]
    end

    UI <-->|"REST JSON + Blob PDF"| API
    State --> UI
    Auth --> Audit
    Ingest --> Graph
    Graph --> MC
    MC --> Audit
```

### 3.2 End-to-End Investigation Workflow

```mermaid
flowchart LR
    S1["1. Intake<br/>Upload CSV / PDF / FIR"] --> S2["2. Alert Queue<br/>Rank Mules by Risk & PTR"]
    S2 --> S3["3. Money-Flow Graph<br/>Trace Hops to Collector Z"]
    S3 --> S4["4. Freeze & What-If<br/>Simulate Delay & Request Hold"]
    S4 --> S5["5. Supervisor Gate<br/>Approve & PKCS#7 Sign"]
    S5 --> S6["6. Refunds & Dossier<br/>Pro-Rata Split + Merkle PDF"]
```

### 3.3 Multi-Hop Money-Flow & PTR Tracing

```mermaid
flowchart LR
    V["Victims (V1..Vn)<br/>₹31,00,000 Stolen"] -->|"UPI / IMPS"| M["Mule Layer (A1: Risk 96.1, PTR 0.968)<br/>Rapid Forward"]
    M -->|"Layering"| S["Shell Entities (CO_X)<br/>Split & Consolidate"]
    S -->|"₹13,00,000 Held"| Z["Collector Z<br/>Bluepeak Enterprises"]
    Z -->|"₹18,00,000 Exited"| O["Off-Ramp / VASP<br/>Crypto Watchlist Match"]
```

### 3.4 Authentication & TOTP 2FA State Machine

```mermaid
stateDiagram-v2
    [*] --> PasswordStep: Enter username & password
    PasswordStep --> TOTPEnrol: First-time login (QR + Secret)
    PasswordStep --> TOTPVerify: Existing user
    TOTPEnrol --> Authenticated: Valid 6-digit TOTP
    TOTPVerify --> Authenticated: Valid 6-digit TOTP
    TOTPVerify --> LockedOut: 5 failed attempts
    Authenticated --> [*]: Role-scoped session (Investigator / Supervisor / Viewer)
```

### 3.5 Maker-Checker Freeze Approval Sequence

```mermaid
sequenceDiagram
    participant Inv as Investigator (Maker)
    participant UI as Kautilya War Room
    participant Sup as Supervisor (Checker)
    participant Ledger as SHA-256 Audit Ledger

    Inv->>UI: Select accounts in Alert Queue / Freeze List
    Inv->>UI: Submit Freeze Request (Section 94 BNSS)
    UI->>Ledger: Append FREEZE_REQUESTED (prev_hash -> curr_hash)
    Sup->>UI: Open Checks & Approvals / Freeze Queue
    Sup->>UI: Inspect XAI bars, path & draft PDF
    Sup->>UI: Click Approve & Sign (PKCS#7)
    UI->>Ledger: Append FREEZE_APPROVED + cert_fingerprint
    UI-->>Sup: Unlock Signed Bank Freeze Order (.pdf)
```

### 3.6 Court-Ready PDF & Merkle Evidence Pipeline

```mermaid
flowchart TD
    Req["Report Request<br/>(freeze_letter / refund / crypto_str / evidence_dossier)"] --> Check{"Supervisor<br/>Signed?"}
    Check -- "No" --> Draft["Render A4 PDF<br/>Watermark: DRAFT - UNSIGNED"]
    Check -- "Yes" --> Sign["Render A4 PDF<br/>PKCS#7 Block + SHA-256 Hash"]
    Sign --> Merkle["Bundle into Merkle Tree<br/>QR Verification Payload"]
```

---

## 4. Complete UI Walkthrough (All 17 Screens)

### 4.1 Hero, Login & Offline TOTP Enrolment
Two-step local authentication with password verification followed by offline QR/TOTP 6-digit MFA.

| Hero Landing | Operator Sign-In | Offline TOTP Enrolment |
| :---: | :---: | :---: |
| ![Hero Page](docs/screenshots/00-hero-page.png) | ![Login Page](docs/screenshots/01-hero-and-login.png) | ![TOTP Enrolment](docs/screenshots/01b-totp-enrolment.png) |

### 4.2 Intake, Triage & Network Investigation
Dense `Cases & intake` table with pinned **Operation Golden Hour** money line, ranked **Alert Queue** with plain-English XAI bars, **Money-Flow Graph** swim-lanes, **Geo-Flow Map**, and cross-case **Kautilya Nexus** correlation.

| Cases & Intake | Alert Queue & XAI | Money-Flow Graph |
| :---: | :---: | :---: |
| ![Cases and Intake](docs/screenshots/02-ingestion-studio.png) | ![Alert Queue](docs/screenshots/03-alert-queue-inspector.png) | ![Money Flow Graph](docs/screenshots/04-money-flow-graph.png) |

| Geo-Flow Map | Kautilya Nexus |
| :---: | :---: |
| ![Geo Flow Map](docs/screenshots/14-geo-flow-map.png) | ![Kautilya Nexus](docs/screenshots/15-kautilya-nexus.png) |

### 4.3 Temporal Replay & Recovery
Chronological **Fund-Trail Replay**, **Network Timeline**, **Freeze & What-If** counterfactual decay analysis, **Victim Refunds** pro-rata attribution, and **Crypto Watchlist** off-ramp matching.

| Fund-Trail Replay | Network Timeline | Freeze & What-If |
| :---: | :---: | :---: |
| ![Fund Trail Replay](docs/screenshots/05-fund-trail-replay.png) | ![Network Timeline](docs/screenshots/12-network-timeline.png) | ![Freeze and What-If](docs/screenshots/06-freeze-and-what-if.png) |

| Victim Refunds | Crypto Watchlist |
| :---: | :---: |
| ![Victim Refunds](docs/screenshots/07-victim-refunds.png) | ![Crypto Watchlist](docs/screenshots/10-crypto-watchlist.png) |

### 4.4 Governance, Copilot, Legal RAG & Audit
Read-only **Copilot** query console, **Checks & approvals** pipeline, **Legal RAG** statute retrieval, and **Evidence & Audit** SHA-256 hash-chain verification.

| Copilot Query Console | Checks & Approvals | Legal RAG | Evidence & Audit |
| :---: | :---: | :---: | :---: |
| ![Copilot](docs/screenshots/11-copilot-and-legal-rag.png) | ![Agents Pipeline](docs/screenshots/08-agents-pipeline.png) | ![Legal RAG](docs/screenshots/11b-legal-rag.png) | ![Evidence Audit](docs/screenshots/09-evidence-audit.png) |

---

## 5. Court-Ready PDF Reports

Kautilya's backend (`backend/kautilya/reports/pdf_builder.py`) generates four A4 forensic PDFs:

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

Local setup from the repository root (Python 3.11?3.13 and Node 22):

```powershell
python -m venv .venv
.venv/Scripts/Activate.ps1
python -m pip install -r backend/requirements.txt
$env:PYTHONPATH = "backend"
python -m kautilya.auth.cli init-keys
python -m kautilya.auth.cli create-user --username investigator --role investigator --display-name "Investigating Officer" --badge-id INV-01
python -m kautilya.auth.cli create-user --username supervisor --role supervisor --display-name "Reviewing Supervisor" --badge-id SUP-01
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Passwords are prompted; enroll each user's authenticator on first sign-in. Keep generated keys and certificates private and backed up. Use two separate users for maker?checker approval. Environment variables must be exported in the server shell; the Python app does not automatically load this example file.

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Verification from the repository root:

```powershell
python backend/scripts/run_checks.py
cd frontend
npm test
npm run build
```

See [Engineering update](docs/ENGINEERING_UPDATE.md) for corrected scoring, bank confirmation, evidence provenance, benchmark scope, and deployment limits. Older screenshots show the earlier demonstration and are not evidence of the current scoring values.
