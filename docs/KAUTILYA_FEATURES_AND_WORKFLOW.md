# KAUTILYA: Complete Features, Workflow & Technical Truth Guide

> **Notice on Data & Legal Text:** All cases, people, banks, UPI handles, wallet addresses, and transactions in this repository are **100% synthetic demo data**. Legal citations and statutory workflows included in drafts are marked **`VERIFY WITH A LEGAL SOURCE`** wherever independent legal verification is required before live operational use.

![Kautilya banner](assets/kautilya-header.png)

---

## Table of Contents





1. [What Kautilya Is & The Problem in One Real Story](#1-what-kautilya-is--the-problem-in-one-real-story)
2. [End-to-End Walkthrough: "Operation Golden Hour"](#2-end-to-end-walkthrough-operation-golden-hour)
3. [System Workflow & Human Decision Sequence](#3-system-workflow--human-decision-sequence)
4. [Feature Guide (Plain English + Technical Detail)](#4-feature-guide-plain-english--technical-detail)
5. [Key Design Choices & Why They Were Made](#5-key-design-choices--why-they-were-made)
6. [Evaluation Results & Where the System Is Weak](#6-evaluation-results--where-the-system-is-weak)
7. [User Roles & Permissions](#7-user-roles--permissions)
8. [Implementation Status: Built vs. Partial vs. Planned](#8-implementation-status-built-vs-planned)
9. [Limitations & Honest Caveats](#9-limitations--honest-caveats)
10. [Plain-English Glossary](#10-plain-english-glossary)
11. [Jury & Officer FAQ (15 Questions)](#11-jury-officer-faq-15-questions)
12. [Corrections Found (Docs vs. Actual Code)](#12-corrections-found-docs-vs-actual-code)
13. [How to Run Kautilya & Reproduce Metrics](#13-how-to-run-kautilya--reproduce-metrics)
14. [Screenshot & Visual Asset Status](#14-screenshot--visual-asset-status)

---

## 1. What Kautilya Is & The Problem in One Real Story

**Kautilya** is an offline, human-in-the-loop cyber-financial forensics and asset-recovery workbench built for police cyber cells and bank fraud teams. It ingests synthetic transaction ledgers (CSV or bank statement PDFs) and complaint narratives, traces stolen money hop-by-hop across mule accounts and shell companies, ranks still-available balances for emergency debit freeze using deterministic math and machine learning, calculates exact rupee refund shares for victims, logs every step on a tamper-evident SHA-256 hash chain, and generates court-ready A4 PDF requisitions signed with a cryptographic PKCS#7 certificate—while strictly blocking any automated freeze without supervisor sign-off.

### The Problem in One Real Story

At **10:05 AM**, five citizens across five cities—Rakesh Menon in Hyderabad, Sunita Agarwal in Bengaluru, Dr. Imran Sheikh in Pune, Lakshmi Narayanan in Chennai, and Harpreet Gill in Ludhiana—are tricked into transferring **₹31,00,000** combined via instant UPI payments into four "mule" accounts. Within **35 to 70 minutes**, those mule accounts forward almost every rupee via NEFT to two shell-company accounts. By **14:00**, both shell companies wire **₹21,50,000** via RTGS into a single collector account, **Bluepeak Enterprises (`Z`)**. At **16:30**—just **6 hours and 25 minutes** after the first theft—the collector moves **₹18,00,000** out to a cryptocurrency off-ramp wallet. Once converted into USDT stablecoin, bank freeze orders cannot touch that ₹18,00,000. Without automated path tracing across banks and fast freeze prioritization, police officers spend hours or days manually reading spreadsheets across institutions; by the time freeze letters are typed and sent, the remaining **₹13,00,000** sits idle only if someone spots where it parked—and even then, officers must prove on paper who owns how much of that ₹13,00,000 and prove no evidence was altered.

**Key takeaway:** Fraud moves across multiple banks in minutes (`35–70 min` per hop); manual spreadsheet correlation loses the "golden hour" before money exits to an off-ramp.

---

## 2. End-to-End Walkthrough: "Operation Golden Hour"

All numbers below come directly from the canonical demo files ([`data/sample/accounts.csv`](../data/sample/accounts.csv), [`data/sample/transactions.csv`](../data/sample/transactions.csv), [`backend/kautilya/reports/entity_directory.json`](../backend/kautilya/reports/entity_directory.json)) and a verified live execution of the FastAPI app ([`backend/kautilya/api/main.py`](../backend/kautilya/api/main.py)).

### 2a. Stage-by-Stage Fraud Timeline (`data/sample/`)

All synthetic timestamps fall on `2024-01-15`:

| Stage & Time | Transfer (`txn_id`) | Channel | Amount | Synthetic Sender -> Synthetic Receiver | What Happens |
|---|---|---|---|---|---|
| **Stage 1: Victim Theft (10:05)** | `T01` | UPI | ₹8,00,000 | `V1` (Rakesh Menon, Deccan Union Bank) -> `A1` (Rohit K. Yadav, Pragati Small Finance Bank) | Instant UPI pull into minimum-KYC mule `A1` |
| | `T02` | UPI | ₹7,50,000 | `V2` (Sunita Agarwal, Kaveri Co-op) -> `A1` | Second victim pooled into `A1` (`₹15,50,000` total in `A1`) |
| | `T03` | UPI | ₹6,00,000 | `V3` (Dr. Imran Sheikh, Bharat Nagarik) -> `A2` (Mohd. Faizan Ali, Kaveri Co-op) | Victim 3 pays mule `A2` |
| | `T04` | UPI | ₹5,50,000 | `V4` (Lakshmi Narayanan, Deccan Union) -> `A3` (Pooja S. Rawat, Bharat Nagarik) | Victim 4 pays mule `A3` |
| | `T05` | UPI | ₹4,00,000 | `V5` (Harpreet Gill, Pragati SFB) -> `A4` (Anil Kumar Meena, Deccan Union) | Victim 5 pays mule `A4` |
| **Stage 2: Fast Mule Layering (10:40 – 11:15)** | `T06` (10:40) | NEFT | ₹10,00,000 | `A1` -> `CO_X` (Sri Venkata Traders, Pragati SFB) | `35 min` after receipt, `A1` moves most funds; leaves **₹50,000** behind |
| | `T07` (10:40) | NEFT | ₹5,00,000 | `A1` -> `CO_Y` (Nexora Global Solutions Pvt Ltd, Kaveri Co-op) | Split layering across two shell companies |
| | `T08` (11:15) | NEFT | ₹5,00,000 | `A2` -> `CO_X` | `70 min` dwell; leaves ₹1,00,000 before next line |
| | `T09` (11:15) | NEFT | ₹1,00,000 | `A2` -> `Z` (Bluepeak Enterprises, Bharat Nagarik) | Direct wire to collector `Z` (`A2` left at **₹0**) |
| | `T10` (11:15) | NEFT | ₹5,00,000 | `A3` -> `CO_Y` | `70 min` dwell; leaves **₹50,000** in `A3` |
| | `T11` (11:15) | NEFT | ₹3,50,000 | `A4` -> `CO_Y` | `70 min` dwell; leaves **₹50,000** in `A4` |
| **Stage 3: Shell Consolidation (14:00)** | `T12` | RTGS | ₹12,00,000 | `CO_X` (inflow ₹15,00,000) -> `Z` | `165 min` dwell; leaves **₹3,00,000** in `CO_X` |
| | `T13` | RTGS | ₹9,50,000 | `CO_Y` (inflow ₹13,50,000) -> `Z` | `165 min` dwell; leaves **₹4,00,000** in `CO_Y` |
| **Stage 4: Crypto Cash-Out (16:30)** | `T14` | RTGS | ₹18,00,000 | `Z` (inflow ₹22,50,000) -> `OFFRAMP` (CoinHaven Exchange, `0x71C...38f98A4` / `0x7a3f...c91e`) | **₹18,00,000** exits traditional banking; **₹4,50,000** remains in `Z` |

Notice the money trail total: the 14 transactions sum to **₹1,00,00,000** in gross turnover, representing **₹31,00,000** of initial victim principal bouncing across **13 accounts** (`V1–V5`, `A1–A4`, `CO_X`, `CO_Y`, `Z`, `OFFRAMP`). Of that ₹31,00,000, **₹18,00,000 (58.06%)** escapes at 16:30 and **₹13,00,000 (41.94%)** remains parked inside 6 Indian bank accounts.

---

### 2b. Without Kautilya vs. With Kautilya

| Investigation Step | Without Kautilya (Manual Workflow) | With Kautilya (Observed Automated Execution) |
|---|---|---|
| **1. Clean & reconcile ledgers** | Manually merge CSV/PDF statements from 4 banks (`DUNB`, `KCOB`, `BNGB`, `PSFB`); easy to miss missing rupees or duplicate UTR rows | Instant validation & conservation check (`POST /cases/demo/load`, sub-second) |
| **2. Spot who is a mule vs. merchant** | Eyeball timestamps and credit/debit ratios row-by-row across hours | Computes behavioural scores (`R` from 0 to 100) + fired rule explanations in milliseconds |
| **3. Map multi-hop graph & top collector** | Draw whiteboard boxes by hand; risk missing `A2 -> Z` bypass | Builds directed graph (`13 nodes, 14 edges`), computes PageRank (`Z = 0.2225`), communities, cycles (`0`) |
| **4. Decide which bank to call first** | Freeze largest account guessed first or draft letters ad hoc | Ranks accounts by `priority = balance × risk / 100` (`CO_Y`, `CO_X`, `Z`, `A1`, `A3`, `A4`) |
| **5. Compute fair victim refunds** | Hand-built Excel splits often disagree on partial hops (`₹1` rounding gaps) | Exact rational fractions (`fractions.Fraction`) + largest-remainder rounding guarantees exact rupee sum `₹13,00,000` |
| **6. Generate & sign bank/court papers** | Copy-paste templates into Word, screenshot graphs, manually timestamp (error-prone UTC/IST confusion) | Backend A4 ReportLab PDF with embedded `DejaVuSans` `₹`, IST timestamps, QR seal, pyHanko PKCS#7 digital signature |

---

### 2c. Step-by-Step With Kautilya (Screen, API Call, Input, Output)

1. **Case Ingestion (`POST /cases/demo/load` — Screen 1: Ingestion & Validation)**
   - **Input:** `accounts.csv` (13 rows), `transactions.csv` (14 rows), optional complaint/PDF via `/ingest/upload`.
   - **Output:** Case registered in memory; `num_accounts = 13`, `num_transactions = 14`. Zero duplicates dropped, zero negative amounts rejected.

2. **Money Conservation Check (`POST /cases/demo/load` — Screen 1)**
   - **Calculation:** Checks `victim_outflow == offramp_inflow + intermediary_balances`.
   - **Output:** `₹31,00,000 == ₹18,00,000 + ₹13,00,000` (`conserved = True`).

3. **Behavioural Feature Extraction (`POST /cases/demo/load` — Screen 2: Alert Queue & Inspector)**
   - Computes per-account `inflow`, `outflow`, pass-through ratio (`ptr`), dwell time (`dwell_minutes`), speed (`exp(-dwell/120)`), distinct senders (`unrelated_senders`), normalized `fan_in`, and `new_counterparty` flag (`1` when `account_type` is `"mule"` or `"company"`, otherwise `0` per `features/behaviour.py`). Live verified values for Operation Golden Hour:
     - `A1`: `inflow=₹15,50,000`, `outflow=₹15,00,000`, `ptr=0.968`, `dwell=35.0 min`, `unrelated_senders=2`.
     - `A2`: `ptr=1.000`, `dwell=70.0 min`; `A3`: `ptr=0.909`, `dwell=70.0 min`; `A4`: `ptr=0.875`, `dwell=70.0 min`.
     - `CO_X`: `ptr=0.800`, `dwell=165.0 min`; `CO_Y`: `ptr=0.704`, `dwell=165.0 min`.
     - `Z`: `inflow=₹22,50,000`, `outflow=₹18,00,000`, `ptr=0.800`, `dwell=150.0 min`, `unrelated_senders=3` (`A2`, `CO_X`, `CO_Y`).

4. **Risk Scoring & Explanations (`GET /cases/{id}/alerts` & `GET /cases/{id}/accounts/{aid}` — Screen 2)**
   - **Important runtime fact:** Live `/cases/demo/load` calls `run_case(..., use_ml=False)`, so runtime alerts come from the **deterministic logistic regression core** (not the offline ML blend):
     - `A1`: **96.10 (HIGH)** — rules: `many_to_one`, `fast_forwarding`, `high_pass_through`
     - `A2`: **93.18 (HIGH)** — rules: `fast_forwarding`, `high_pass_through`
     - `A3`: **91.09 (HIGH)** — rules: `fast_forwarding`, `high_pass_through`
     - `A4`: **90.16 (HIGH)** — rules: `fast_forwarding`, `high_pass_through`
     - `CO_X`: **80.72 (HIGH)** — rule: `many_to_one`
     - `CO_Y`: **79.31 (HIGH)** — rule: `many_to_one`
     - `Z`: **48.41 (MEDIUM)** — rules: `many_to_one`, `collector_node` (Notice `Z` is below the `50.0` `FLAG_THRESHOLD` in LR-only default!)
     - `OFFRAMP`: **2.23 (LOW)** (still flagged externally via Crypto Watchlist!)
     - `V1–V5`: **1.80 (LOW)**

5. **Money-Flow Graph & Timeline (`GET /cases/{id}/graph`, `GET /cases/{id}/replay` — Screens 3, 4, 12)**
   - Builds `13-node, 14-edge` directed graph (`GraphResponse`), top collector **`Z`** (highest weighted in-degree `₹22,50,000` & PageRank `0.2225`; betweenness centrality ties `CO_Y` and `Z` at `0.0833`), `0` cycles, and `3` Louvain communities (`[A1, V1, V2]`, `[A3, A4, CO_Y, V4, V5]`, `[A2, CO_X, OFFRAMP, V3, Z]`).
   - Fund Trail Replay walks chronologically (`10:05 -> 16:30`, 14 frames) across UPI, NEFT, and RTGS.

6. **Entity Resolution (`EntityResolverAgent` — Screen 7 & `GET /cases/{id}/entities`)**
   - Evaluates shared devices, phones, IPs, SIMs, VPAs, and shell company traits (recent incorporation, turnover vs volume). Note: canonical `data/sample/accounts.csv` has only `account_id` and `account_type` (no optional phone/device columns), so synthetic device syndicates demonstrate this when extended CSV/generated bundles are loaded (e.g. preset/synthetic generator cases).

7. **Freeze Priority Ranking & Human Gate (`GET /cases/{id}/freeze-list` — Screen 5: Freeze & Hold Timer)**
   - Ranks positive intermediary balances by `priority = balance × risk_score / 100`:
     1. **`CO_Y`**: held ₹4,00,000 × risk 79.31 / 100 = **317,255.56** (Kaveri Co-op)
     2. **`CO_X`**: held ₹3,00,000 × risk 80.72 / 100 = **242,168.45** (Pragati SFB)
     3. **`Z`**: held ₹4,50,000 × risk 48.41 / 100 = **217,831.90** (Bharat Nagarik Bank)
     4. **`A1`**: held ₹50,000 × risk 96.10 / 100 = **48,049.82** (Pragati SFB)
     5. **`A3`**: held ₹50,000 × risk 91.09 / 100 = **45,542.99** (Bharat Nagarik Bank)
     6. **`A4`**: held ₹50,000 × risk 90.16 / 100 = **45,079.81** (Deccan Union Bank)
   - `A2` has ₹0 balance so it is excluded from freeze requests. Total recommended hold = **₹13,00,000**.

8. **What-If Delay Simulation (`GET /cases/{id}/what-if?delay_hours=...` — Screen 5)**
   - Because `T01` starts at `10:05` and `T14` (`Z -> OFFRAMP`, ₹18,00,000) only hits at `16:30` (`385 min = 6.42 h` later), an investigator freezing **before 6.42 hours** (`delay_hours <= 6.4`) hypothetically retains **₹31,00,000** (`0%` off-ramp loss); at `delay_hours = 6.5` (and up to `8.0+`), recoverable drops immediately to **₹13,00,000** (`58.06%` loss). The UI panel scales this against current held funds cleanly (`WhatIfPanel.tsx`).

9. **Refund Attribution (`GET /cases/{id}/attribution?method=traced` — Screen 6: Victim Refunds)**
   - Exact hop-by-hop pro-rata flow splitting preserves exact rupee conservation (`sum(shares) == ₹13,00,000`) and lets officers compare **Traced pro-rata** vs. **Loss pro-rata** with per-victim deltas.

10. **Hold Deadlines (`GET /cases/{id}/freeze-list`, `POST /cases/{id}/holds/{aid}/extend`, `POST .../legal-direction` — Screen 5)**
    - Tracks a **90-day** statutory hold window (`HOLD_DAYS = 90`), triggers `notice due` **15 days** before expiry (`SHO_NOTICE_LEAD_DAYS = 15`), and allows supervisors to record up to `+90` extension days (`MAX_EXTENSION_DAYS = 90`) or mark an account `"covered by legal direction"`. (`VERIFY WITH A LEGAL SOURCE`)

11. **Crypto Watchlist (`GET /cases/{id}/crypto` — Screen 9: Crypto Watchlist)**
    - Flags `Z -> OFFRAMP` (`CoinHaven Exchange`, `0x71C...38f98A4`, USDT TRC-20, risk `CRITICAL`) with full path trace (`V1..V5 -> ... -> Z -> OFFRAMP`) and a draft Suspicious Transaction Report (STR).

12. **Legal Retrieval & Offline Copilot (`GET /cases/{id}/legal`, `POST /cases/{id}/copilot` — Screens 10, 11)**
    - `LegalRAG` searches local text files in `data/legal/` via `TfidfVectorizer` (zero internet/LLM); `Copilot` answers structured graph questions (such as *"Who is the top collector?"* or *"Who sent money to Z?"*) using 5 deterministic regex/keyword intents.

13. **7-Agent Pipeline & Human Approval (`POST /freeze/approve` — Screens 5 & 7)**
    - Agents 1–5 (`Triage -> Tracer -> Analyst -> EntityResolver -> Recovery`) run up to `AWAITING_APPROVAL`. Only an authenticated **`supervisor`** can click **Approve All Freezes**, unlocking Agents 6–7 (`LegalAgent -> ReportAgent`) and committing the approval block to the SHA-256 audit chain.

14. **Audit Hash Chain, Merkle Root, A4 PDFs & Digital Signing (`GET /cases/{id}/evidence`, `GET /audit/verify`, `GET /cases/{id}/reports/pdf`, `POST /cases/{id}/reports/sign` — Screens 5, 6, 8, 9)**
    - Verifies the SHA-256 chain + Merkle root (with UI-level tamper/restore demonstration), generates A4 ReportLab PDFs with selectable text, `₹` symbol (`DejaVuSans`), IST timestamps, QR verification block (`case_id`, `report_number`, `content_hash`), and optional **pyHanko** RSA-2048 PKCS#7 digital signature (restricted to `supervisor`).

---

### 2d. Operation Golden Hour: Final Result Summary Table

| Metric / Output | Live Verified Value |
|---|---|
| **Total Stolen from Victims (`V1–V5`)** | **₹31,00,000** |
| **Escaped to Crypto Off-Ramp (`T14` at 16:30)** | **₹18,00,000** (`58.06%`) |
| **Still Held & Recommended for Freeze (6 accounts)** | **₹13,00,000** (`41.94%`) |
| **Money Conservation (`V_out == Offramp + Held`)** | **Conserved (`0` rupee discrepancy)** |
| **Freeze Priority Queue (`balance × risk / 100`)** | `1. CO_Y (₹4L)` → `2. CO_X (₹3L)` → `3. Z (₹4.5L)` → `4. A1 (₹50k)` → `5. A3 (₹50k)` → `6. A4 (₹50k)` |

#### Proposed Victim Refund Attribution (`₹13,00,000` Held Pool)

| Victim | Loss | Traced Share (`method=traced`) | Share of Held Pool (Traced) | Share of Victim Loss (Traced) | Holding Accounts Traced | Loss Pro-Rata Share (`method=loss_pro_rata`) | Delta (Traced − Loss) |
|---|---|---|---|---|---|---|---|
| **`V1` (Rakesh Menon)** | ₹8,00,000 | **₹3,24,397** | 24.95% | 40.55% | `A1`, `CO_X`, `CO_Y`, `Z` | ₹3,35,484 | −₹11,087 |
| **`V2` (Sunita Agarwal)** | ₹7,50,000 | **₹3,04,122** | 23.39% | 40.55% | `A1`, `CO_X`, `CO_Y`, `Z` | ₹3,14,516 | −₹10,394 |
| **`V3` (Dr. Imran Sheikh)** | ₹6,00,000 | **₹2,00,000** | 15.38% | 33.33% | `CO_X`, `Z` | ₹2,51,613 | −₹51,613 |
| **`V4` (Lakshmi Narayanan)** | ₹5,50,000 | **₹2,68,518** | 20.66% | 48.82% | `A3`, `CO_Y`, `Z` | ₹2,30,645 | +₹37,873 |
| **`V5` (Harpreet Gill)** | ₹4,00,000 | **₹2,02,963** | 15.61% | 50.74% | `A4`, `CO_Y`, `Z` | ₹1,67,742 | +₹35,221 |
| **Total** | **₹31,00,000** | **₹13,00,000** | **99.99%\*** | **41.94% avg** | 6 accounts | **₹13,00,000** | **₹0** |

*\*Individual rounded display percentages (`round(..., 2)`) total 99.99% due to floating display rounding; exact rupee shares sum to **₹13,00,000** with zero rounding loss.*

**Key takeaway:** Using live Canonical Data, Kautilya isolates ₹13,00,000 across 4 banks, proves every rupee is accounted for, ranks freezes so the biggest shell/collector pools lock first, and proves why `V4` and `V5` retain ~49–51% of their money while `V3` retains 33.33% under traced paths.

---

## 3. System Workflow & Human Decision Sequence

### Architecture Flowchart

```mermaid
flowchart TD
    A["Intake: CSV, Bank PDF (pdfplumber), or Complaint Text (Regex)"] --> B["Validation & Money Conservation Check"]
    B --> C["Behavioural Feature Extraction (ptr, dwell, speed, fan_in)"]
    C --> D["Risk Scoring: Logistic Core (Runtime Default) / ML Blend + Rules"]
    D --> E["Directed Money-Flow Graph (NetworkX + Centrality + Communities)"]
    E --> F["Entity Resolution (Device/Phone/IP/Shell) & Crypto Watchlist Match"]
    F --> G["Recovery Engine: Freeze Priority + Refund Attribution + What-If + Hold Timer"]
    G --> H{"Human Approval Gate (Supervisor Role Required)"}
    H -- "Blocked (Viewer / Investigator)" --> I["Read-Only Masked / Draft Reports Only"]
    H -- "Approved by Supervisor" --> J["Legal Agent (BNSS Drafts) + Report Agent"]
    J --> K["SHA-256 Audit Hash Chain & Merkle Evidence Root"]
    K --> L["A4 ReportLab PDFs + pyHanko PKCS#7 Cryptographic Signature"]
```

### Numbered Human Steps (Who Clicks What, Role Required)

| Step | Screen / Tab | Human Action | Role Required | What System Does |
|---|---|---|---|---|
| 1 | Hero & Login Page (`HeroPage.tsx`, `LoginPage.tsx`) | Enter CLI-provisioned username & password; on first sign-in scan one-time offline QR code; enter 6-digit TOTP authenticator code | Any registered local user (`viewer`, `investigator`, `supervisor`) | Verifies Argon2id password + Fernet-encrypted TOTP (`±1` step drift, replay-guarded), sets 15m `HttpOnly` `SameSite=Strict` cookie + `kautilya_csrf` token (`X-Kautilya-Role` is ignored) |
| 2 | Screen 1 — Ingestion Studio | Click **Load Demo Case**, pick from 11 presets, generate synthetic typology, or upload CSV/PDF/complaint | Any (`viewer` sees masked accounts) | Runs parser, conservation check, scoring, graph, and Agents 1–5 up to gate |
| 3 | Screen 2 — Alert Queue | Inspect high-risk accounts, view 3-column `NodeInspector` (Evidence -> Reasoning -> Law) | Any | Displays rule flags, feature ratios, optional SHAP breakdown (`use_ml=True`), legal citations |
| 4 | Screens 3, 4, 12 — Graph, Replay, Timeline | Explore node paths, scrub hop-by-hop replay, inspect network timeline & PageRank | Any | Computes shortest paths to off-ramps and temporal inflow/outflow replay |
| 5 | Screen 9 — Crypto Watchlist | Review off-ramp matches, copy wallet hash (disabled for `viewer`), inspect Draft STR | `investigator` / `supervisor` for copy/unmasked | Matches VASP registry via `/cases/{id}/crypto` and downloads A4 Crypto STR draft PDF |
| 6 | Screen 6 — Victim Refunds | Toggle `Traced pro-rata` vs `Loss pro-rata`, inspect victim path hops, download attribution PDF | `investigator` / `supervisor` for unmasked/PDF | Runs exact `Fraction` allocation and returns per-victim or consolidated PDF |
| 7 | Screens 10, 11 — Copilot & Legal RAG | Ask one of 5 graph queries or search statutes (`BNSS`, `BNS`, `PMLA`, `IT Act`, `FIU`) | Any | Executes 5 allow-listed graph intents (`POST .../copilot`) and TF-IDF legal search (`GET .../legal`) |
| 8 | Screen 5 — Freeze & Hold Timer | Adjust delay simulator (`What-If`), review per-bank Freeze Letters, approve freezes | **`supervisor` only** for approval, signing & hold extension | Releases approval gate (`POST /freeze/approve`, Agents 6–7), appends audit block, creates signed A4 Freeze Letter |
| 9 | Screen 8 — Evidence & Audit | Verify SHA-256 hash chain, toggle UI tamper/restore check, download Evidence Dossier | **`supervisor`** to sign dossier; any to inspect masked/verify | Verifies `H_i = SHA256(H_{i-1} + digest(e_i) + t_i)` via `GET /audit/verify` and Merkle root via `GET .../evidence` |

**Key takeaway:** No computer model in Kautilya can freeze a bank account—execution halts unconditionally at Step 8 until an authenticated **`supervisor`** records approval.

---

## 4. Feature Guide (Plain English + Technical Detail)

Every implemented feature is documented below using the standard 8-part template.

---

### Feature 1: Multi-Format Case Ingestion (CSV, Bank Statement PDF, & Complaint Text)

- **Name and one-line purpose:** Case Ingestion Pipeline — turns raw bank CSVs, PDF statements, and written victim complaints into validated, structured account and transaction records.
- **What it does:** An officer can load a prepared CSV pair (`accounts.csv` + `transactions.csv`), upload a real-layout bank statement PDF, paste raw victim complaint text (including Indian currency notation like "8.5 lakh" or "Rs. 8,00,000"), or pick from 11 pre-built presets. Broken or unreadable lines inside a noisy PDF are separated into a row-level error list without crashing the rest of the statement. If `accounts.csv` is missing, the system automatically guesses which accounts are victims, mules, top collector, or off-ramp from money flow directions.
- **Why it matters:** Real cyber police stations rarely receive clean, standardized database dumps during the first hour; they receive mismatched CSV exports, PDF bank passbooks, and narrative FIR text.
- **Real-world example:** Preset `pdf_noisy_complaint` loads `statement_noisy.pdf` alongside a digital-arrest FIR narrative (`SAMPLE_COMPLAINT_1_DIGITAL_ARREST`), recovers the clean 14 transactions (`₹1,00,00,000` gross volume, `₹13,00,000` held), flags malformed rows with line numbers, and pulls victim/suspect hints from text with ambiguous fields marked `flagged_for_human=True`.
- **How it works (Technical detail):** [`parsers.py`](../backend/kautilya/ingestion/parsers.py) wraps CSV parsing with Pydantic row validation ([`validator.py`](../backend/kautilya/ingestion/validator.py)) and parses PDF tables via `pdfplumber`. [`extractor.py`](../backend/kautilya/ingestion/extractor.py) applies regex rules (`parse_indian_amount`) for lakh/crore/Indian commas, UPI handles, account tokens, and dates. [`ingestion_routes.py`](../backend/kautilya/api/ingestion_routes.py) infers roles in `_infer_account_types()` when accounts metadata is absent (`sources -> victim`, `sinks -> offramp`, highest fan-in intermediary `-> control`).
- **Inputs and outputs:** *Input:* CSV files, PDF statement bytes, or plain-text complaint string. *Output:* `CustomUploadResponse` with validated `Account[]`, `Transaction[]`, `IngestionErrorOut[]`, `ExtractedComplaintOut`, and `account_types_inferred` flag.
- **Safety and limits:** Does not perform OCR on scanned image-only PDFs (relies on selectable text tables in `pdfplumber`). Rule-based complaint extraction handles English narrative patterns, not free-form regional scripts or complex slang; unclear fields are flagged for human verification rather than guessed.
- **Proof:** `backend/tests/test_parsers.py`, `backend/tests/test_ingestion_pdf.py`, `backend/tests/test_custom_upload_and_cases.py`, `frontend/src/__tests__/LoginAndUpload.test.tsx`.

---

### Feature 2: 11-Preset Catalog & Synthetic Typology Generator (Plus Camouflage Stress-Tester)

- **Name and one-line purpose:** Synthetic Case Generator & Preset Library — creates realistic fraud rings across 10 typologies (traditional banking + UPI scams) and optional time/amount evasion tests.
- **What it does:** Investigators, trainers, and evaluators can pick from 11 pre-generated cases (including Golden Hour, multi-hop layering, circular wash loops, smurfing, dormant wakeups, and 5 modern UPI scams) or generate a brand-new synthetic case on demand by choosing typology, seed, and mule speed. It can also inject realistic legitimate "hard negatives" (high-volume merchants and landlords) and "camouflage" delays/noise to stress-test whether detectors still catch launderers without falsely flagging honest businesses.
- **Why it matters:** Banking transaction datasets cannot be shared publicly due to privacy laws; this lets judges test diverse fraud shapes interactively and benchmark model robustness offline.
- **Real-world example:** Selecting `fan_in_out` or `upi_digital_arrest` builds a complete synthetic ledger (`accounts.csv` + `transactions.csv`), computes exact recoveries, and exports downloadable bundle CSVs right from Screen 1.
- **How it works (Technical detail):** Five baseline generators in [`datagen/typologies.py`](../backend/kautilya/datagen/typologies.py) (`layering`, `fan_in_out`, `circular`, `structuring`, `dormant`), five UPI generators in [`datagen/upi_typologies.py`](../backend/kautilya/datagen/upi_typologies.py) (`upi_collect`, `upi_qr_swap`, `upi_digital_arrest`, `upi_refund`, `upi_mule_churn`), hard negatives in `typologies.py`, and three camouflage transformations (`slow`, `irregular`, `mixed`) in [`datagen/camouflage.py`](../backend/kautilya/datagen/camouflage.py). Exposed via `/cases/presets` and `/cases/generate` in [`ingestion_routes.py`](../backend/kautilya/api/ingestion_routes.py).
- **Inputs and outputs:** *Input:* `typology`, `seed`, `delay_profile`, optional count params. *Output:* Validated synthetic `Account[]` + `Transaction[]` + downloadable CSV bundle.
- **Safety and limits:** Purely synthetic topology templates; real-world fraud combines multiple typologies dynamically.
- **Proof:** `backend/tests/test_datagen.py`, `backend/tests/test_block_c.py` (`camouflage`), `backend/tests/test_custom_upload_and_cases.py`.

---

### Feature 3: Money Conservation Audit Check

- **Name and one-line purpose:** Conservation Check — mathematically verifies that every stolen rupee is accounted for across off-ramps and still-held bank balances.
- **What it does:** Before any analysis or refund calculation runs, Kautilya adds up total money leaving victim accounts, total money reaching exit off-ramps, and total positive balances sitting in middle accounts. It checks that `victim outflow == off-ramp inflow + held balances`. If even ₹1 goes missing or extra funds enter unexplained, the ledger discrepancy is flagged immediately.
- **Why it matters:** Incomplete bank statements or dropped transaction rows lead to wrong freeze amounts and unfair victim refund math.
- **Real-world example:** On Operation Golden Hour: Victim Outflow (`₹31,00,000`) == Off-Ramp Inflow (`₹18,00,000`) + Positive Intermediary Balances (`₹13,00,000`) -> `conserved = True`.
- **How it works (Technical detail):** `money_conservation()` in [`ingestion/validator.py`](../backend/kautilya/ingestion/validator.py) sums `victim_outflow`, `offramp_inflow`, and intermediary `max(0, credits - debits)` using exact Python integers (rupees). `remove_duplicates()` deduplicates `txn_id`s and `Transaction` validator rejects `amount <= 0`.
- **Inputs and outputs:** *Input:* `Transaction[]`, `victims` set, `offramps` set. *Output:* `ConservationResult(victim_outflow, offramp_inflow, intermediary_balances, conserved)`.
- **Safety and limits:** Assumes closed-world case boundaries (no outside legitimate background income mixed into victim-to-off-ramp graph unless modeled as non-victim inflow). Note that in datasets with legitimate merchant turnover on intermediary accounts, `conserved` compares victim-sent vs sink/held equations assuming zero pre-existing balances.
- **Proof:** `backend/tests/test_conservation.py`.

---

### Feature 4: Behavioural Feature Engineering

- **Name and one-line purpose:** Behavioural Feature Extractor — converts raw money transfers into 5 intuitive red-flag indicators per account.
- **What it does:** Instead of looking at individual rupees alone, Kautilya measures *how* an account behaves: what percentage of incoming money gets pushed right back out (`pass-through ratio`), how many minutes elapse before half the inflow vanishes (`dwell time` -> `speed score`), how many separate senders feed it (`fan-in`), and whether it transacts with brand-new counterparties.
- **Why it matters:** Legitimate businesses hold stock, pay varied expenses slowly, or buy from repeat suppliers; fraud mules pass incoming money forward in minutes to strangers.
- **Real-world example:** In Operation Golden Hour, `A1` receives `₹15,50,000` (`V1`, `V2`) at `10:05` and wires `₹15,00,000` at `10:40`: `ptr = 0.968`, `dwell_minutes = 35.0`, `speed = exp(-35/120) = 0.747`, `unrelated_senders = 2`, `fan_in = 0.4`. By comparison, victims (`V1–V5`) have `ptr = 0.0`, `speed = 0.0`.
- **How it works (Technical detail):** `compute_account_features()` in [`features/behaviour.py`](../backend/kautilya/features/behaviour.py) defines:
  - `ptr = outflow / inflow` (0 if `inflow == 0`)
  - `dwell_minutes = max(0, first_large_debit - last_credit)` where "large debit" `>= 0.5 * inflow`
  - `speed = exp(-dwell_minutes / 120.0)`
  - `fan_in = min(unrelated_senders / 5.0, 1.0)`
  - `new_counterparty = 1` if `account_type in ("mule", "company")` else `0`.
- **Inputs and outputs:** *Input:* `account_id`, `Transaction[]`, `account_types`. *Output:* `AccountFeatures` dataclass.
- **Safety and limits:** Dwell time becomes `None` (making `speed = 0.0`) if funds are split into dozens of small debits each under `50%` of total inflow ("smurfing out"), which partially hides urgency in simple thresholded dwell calculations.
- **Proof:** `backend/tests/test_features.py`, `backend/tests/test_formulas.py`.

---

### Feature 5: Deterministic Rules Engine

- **Name and one-line purpose:** Transparent Rule Flags — attaches plain-English fraud reasons (`many_to_one`, `fast_forwarding`, `high_pass_through`, `collector_node`) whenever clear thresholds trigger.
- **What it does:** Runs four fixed, auditable rules on every account's behavioural metrics and emits human-readable sentences such as `"A1 forwarded funds within 35 minutes"` and `"Z collects from 3 sources"`.
- **Why it matters:** Courts and bank compliance teams require clear factual reasons for freezing an account, not just an opaque probability percentage.
- **Real-world example:** `A1` triggers `many_to_one`, `fast_forwarding` (`35 min`), and `high_pass_through` (`96.77%`). `Z` triggers `many_to_one` and `collector_node` (`3` distinct senders: `A2`, `CO_X`, `CO_Y`).
- **How it works (Technical detail):** Evaluated in [`scoring/rules.py`](../backend/kautilya/scoring/rules.py):
  - `many_to_one`: `unrelated_senders >= 2`
  - `fast_forwarding`: `dwell_minutes is not None and dwell_minutes < 120`
  - `high_pass_through`: `ptr >= 0.85`
  - `collector_node`: `unrelated_senders >= 3`
- **Inputs and outputs:** *Input:* `AccountFeatures`. *Output:* `List[RuleFlag(name, reason)]`.
- **Safety and limits:** As standalone classifiers, rules have **very low precision (`6.91%`, FPR `84.25%`)** on synthetic benchmarks because busy honest merchants also receive payments from many senders. Rules are used for **explanation**, never as the sole freeze trigger.
- **Proof:** `backend/tests/test_scoring.py`, `backend/tests/test_formulas.py`, `backend/evaluation/metrics.json`.

---

### Feature 6: Logistic Risk Core, ML Blend (XGBoost + Isolation Forest), & SHAP Explanations

- **Name and one-line purpose:** Risk Scoring & Explainability Engine — assigns each account a 0–100 risk score and ranks which features pushed the score highest.
- **What it does:** Kautilya provides two scoring modes: a fast, transparent **logistic regression core** (enabled by default in the live API) and a **3-model ML blend** combining Logistic Regression, an **XGBoost** classifier, and an unsupervised **Isolation Forest** anomaly detector. When ML mode is used, SHAP values explain in plain language how much pass-through, speed, fan-in, or new-counterparty status drove each account's score.
- **Why it matters:** Prevents legitimate high-volume merchants ("hard negatives") from being falsely frozen while capturing subtle multi-hop launderers—and tells officers *why* an account scored `96.1`.
- **Real-world example:** In live default mode (`use_ml=False`), Operation Golden Hour scores `A1=96.10 (HIGH)`, `A2=93.18 (HIGH)`, `A3=91.09 (HIGH)`, `A4=90.16 (HIGH)`, `CO_X=80.72 (HIGH)`, `CO_Y=79.31 (HIGH)`, `Z=48.41 (MEDIUM)`, `OFFRAMP=2.23 (LOW)`. Notice that on the 5-seed evaluation suite with `use_ml=True`, Blend achieves **98.21% precision, 100% recall, and 0.10% FPR**.
- **How it works (Technical detail):**
  - Logistic core ([`scoring/logistic_core.py`](../backend/kautilya/scoring/logistic_core.py)): `z = bias + w_ptr·ptr + w_speed·speed + w_fan_in·fan_in + w_new_cp·new_counterparty`, `R = 100 / (1 + exp(-z))`.
  - Blend ([`scoring/ml_models.py`](../backend/kautilya/scoring/ml_models.py), [`config.py`](../backend/kautilya/config.py)): `S_final = alpha·S_LR + beta·S_XGB + gamma·S_IF` using shipped model metadata weights `alpha=0.25, beta=0.55, gamma=0.20` (`backend/models/metadata.json`; fallback in `pipeline.py`: `0.30/0.50/0.20`). Flag threshold: `R >= 50.0` (`FLAG_THRESHOLD`).
  - Explainability ([`scoring/explain.py`](../backend/kautilya/scoring/explain.py)): Computes exact SHAP values via `shap.TreeExplainer` or XGBoost native `pred_contribs`, returning human-readable descriptions per feature.
- **Inputs and outputs:** *Input:* `AccountFeatures` (6 features for ML: `ptr, speed, fan_in, new_counterparty, log_inflow, retention`). *Output:* `risk_score (0–100)`, `risk_tier` (`HIGH >= 75`, `MEDIUM >= 40`, `LOW < 40`), fired rules, and `ShapReason[]`.
- **Safety and limits:** Critical caveat verified by experiment: the pre-trained `xgboost_model.joblib` was trained only on the 5 baseline `typologies.py` classes (`1257` train / `759` test samples). In live API (`/cases/demo/load`), `use_ml=False` by default, so collector `Z` scores `48.41` (`MEDIUM`, just below the `50.0` flag line), whereas enabling `use_ml=True` improves `layering` & `hard_neg` recall/precision to 100% but drops recall on unseen `upi_collect` (`80.0%`) and `upi_mule_churn` (`95.65%`).
- **Proof:** `backend/tests/test_scoring.py`, `backend/tests/test_ml_scoring.py`, `backend/tests/test_block_a.py`, `backend/models/metadata.json`.

---

### Feature 7: Money-Flow Graph Builder & Collector Centrality Analysis

- **Name and one-line purpose:** Network Graph & Collector Identifier — maps every transfer as an interactive directed network and identifies the main collector hub mathematically.
- **What it does:** Turns flat transaction tables into a visual network diagram (Cytoscape graph on Screen 3) showing victims, mules, shell companies, collector hubs, and crypto off-ramps. It runs centrality math (PageRank, weighted in-degree, betweenness centrality), detects circular loops ("wash trading cycles"), and groups tightly linked accounts into syndicate communities.
- **Why it matters:** Investigators can spot in 3 seconds where dozens of dispersed scam lines merge into a single orchestrator account—even when multiple shell layers sit in between.
- **Real-world example:** On Operation Golden Hour, builds a **13-node, 14-edge** DAG (`0` cycles), automatically flags **`Z`** as `top_collector` (weighted in-degree **₹22,50,000**, PageRank **0.2225**; betweenness ties `CO_Y` and `Z` at `0.0833`), and clusters accounts into 3 Louvain communities (`[A1, V1, V2]`, `[A3, A4, CO_Y, V4, V5]`, `[A2, CO_X, OFFRAMP, V3, Z]`).
- **How it works (Technical detail):** [`graph/builder.py`](../backend/kautilya/graph/builder.py) constructs a `networkx.DiGraph` merging parallel transfers (`count`, `total_amount`, `transactions[]`, `channels[]`). [`graph/analysis.py`](../backend/kautilya/graph/analysis.py) computes PageRank (`nx.pagerank`), betweenness, degree centrality, Louvain communities (`nx.community.louvain_communities`), shortest/all simple paths to off-ramps, and `find_cycles` (`nx.simple_cycles`).
- **Inputs and outputs:** *Input:* `Account[]`, `Transaction[]`, optional crypto matches. *Output:* `GraphResponse` (`nodes`, `edges`, `top_collector`, `centrality`, `cycles`, `communities`, `paths_to_offramp`).
- **Safety and limits:** Very dense real-world ledgers can make browser canvas rendering slower; UI caps/simplifies visual state and supports Performance Mode (`reduced-transparency`).
- **Proof:** `backend/tests/test_graph.py`, `backend/tests/test_network_intelligence.py`, `frontend/src/__tests__/GraphAndReplay.test.tsx`.

---

### Feature 8: Fund Trail Replay & Network Timeline

- **Name and one-line purpose:** Chronological Fund Replay — animates transactions one by one in time order so officers can watch stolen rupees move and see balances accumulate or drain at each step.
- **What it does:** Plays back the case like a DVR across timestamps (`1x`, `2x`, `4x` speed, step forward/back), updating each account's running balance after every transfer so investigators see *when* a mule hit zero or *when* `Z` cashed out to crypto. Screen 12 provides a Network Timeline and entity risk leaderboard alongside.
- **Why it matters:** Static totals hide urgency; watching ₹18,00,000 leave `Z` at 16:30 proves exactly why freeze delays destroy recovery.
- **Real-world example:** Stepping to frame 14 (`T14`, `16:30:00`) shows `Z` drop from `₹22,50,000` to `₹4,50,000` while `OFFRAMP` jumps from `₹0` to `₹18,00,000`.
- **How it works (Technical detail):** `/cases/{case_id}/replay` in [`api/main.py`](../backend/kautilya/api/main.py) sorts transactions chronologically and emits `ReplayStep` snapshots containing `cumulative_balances` and cumulative `offramp_outflow`. Rendered in `FundTrailReplay.tsx` (Screen 4) and `NetworkTimelinePanel.tsx` (Screen 12).
- **Inputs and outputs:** *Input:* Case transactions. *Output:* Ordered `ReplayStep[]` frames.
- **Safety and limits:** Depends on accurate ISO-8601 bank timestamps; banks logging timezone-naive or batch-end-of-day timestamps can distort intra-hour ordering.
- **Proof:** `backend/tests/test_api.py`, `frontend/src/__tests__/replay.test.ts`, `frontend/src/__tests__/GraphAndReplay.test.tsx`.

---

### Feature 9: Freeze Priority Queue & Human Approval Gate

- **Name and one-line purpose:** Priority Recovery Queue & Human Gate — ranks still-frozen candidates by expected recoverable impact and blocks all freeze actions until a Supervisor explicitly approves.
- **What it does:** Excludes victims, off-ramps, and already-empty accounts (`A2 = ₹0`), ranks remaining positive-balance accounts by `priority = held_balance × risk_score / 100`, groups them by bank, and displays a strict approval barrier. No freeze order, statutory notice, or signed requisition is finalized without Supervisor confirmation.
- **Why it matters:** When police have only minutes before banking cutoffs, freezing a ₹4,00,000 shell company saves 8× more victim money than chasing a ₹50,000 tier-1 mule first; the gate prevents automated false-positive freezes.
- **Real-world example:** Operation Golden Hour queue order: `CO_Y` (`317,255.56`, ₹4L), `CO_X` (`242,168.45`, ₹3L), `Z` (`217,831.90`, ₹4.5L), `A1` (`48,049.82`, ₹50k), `A3` (`45,542.99`, ₹50k), `A4` (`45,079.81`, ₹50k) — totaling **₹13,00,000** across 4 banks.
- **How it works (Technical detail):** [`recovery/balances.py`](../backend/kautilya/recovery/balances.py) calculates positive intermediary balances; `compute_freeze_list()` in [`recovery/freeze_list.py`](../backend/kautilya/recovery/freeze_list.py) sorts descending by `balance * risk_score / 100`. Approval endpoint `POST /freeze/approve` enforces `Depends(require_supervisor)` ([`api/roles.py`](../backend/kautilya/api/roles.py)), transitions `Supervisor` through `APPROVED -> LEGAL_DRAFTED -> CLOSED`, and logs to `audit_log`.
- **Inputs and outputs:** *Input:* Held balances, account risk scores, Supervisor actor ID + selected account IDs. *Output:* Ordered `FreezeItem[]` queue and `FreezeApprovalResponse`.
- **Safety and limits:** Notice that collector `Z` ranks **3rd** (not 1st!) under default LR scoring because its `48.41` risk score pulls its priority (`217,831.90`) below `CO_Y` (`317,255.56`) and `CO_X` (`242,168.45`). (Older docs/mocks claimed `Z` was 1st with risk `94.0`; see [Section 12](#12-corrections-found-docs-vs-actual-code).)
- **Proof:** `backend/tests/test_freeze_list.py`, `backend/tests/test_agents.py`, `frontend/src/__tests__/FreezeAndAlerts.test.tsx`.

---

### Feature 10: Hold Deadline Clock (90-Day Statutory Hold Tracker)

- **Name and one-line purpose:** Hold Expiration Monitor — tracks provisional debit-hold deadlines (`90 days`), warns `15 days` early before expiry, and logs extensions or court/legal directions.
- **What it does:** Once an account is placed on lien/hold, police cannot leave funds frozen indefinitely without legal follow-up. Kautilya tracks each held account's start date, base 90-day expiry date, and 15-day SHO advance alert date, displaying color-coded badges (`active`, `notice due`, `extended`, `expired`, `covered by legal direction`) and letting Supervisors extend holds (`1–90` days) or attach a legal order reference.
- **Why it matters:** Prevents banks from automatically unfreezing recovered scam money after 90 days simply because an officer missed a calendar deadline.
- **Real-world example:** An account placed on hold on `2024-01-15` shows base expiry `2024-04-14` (`+90 days`), with an SHO warning starting `2024-03-30` (`15 days` ahead). Recording a `+30 day` extension pushes expiry to `2024-05-14`.
- **How it works (Technical detail):** [`recovery/deadlines.py`](../backend/kautilya/recovery/deadlines.py) defines constants `HOLD_DAYS = 90`, `SHO_NOTICE_LEAD_DAYS = 15`, `MAX_EXTENSION_DAYS = 90`, and `evaluate_hold_deadline()` state logic (`covered_by_legal_direction` > `expired` > `notice due` > `extended` > `active`). Routes `/cases/{id}/holds/{aid}/extend` and `/legal-direction` require `supervisor` role and log to `audit_log`.
- **Inputs and outputs:** *Input:* `start_date`, `as_of`, `extension_days`, optional `legal_direction_ref`. *Output:* `HoldDeadlineItem[]` with exact countdown days and status.
- **Safety and limits:** The 90-day hold rule, 15-day SHO notice lead, and +90-day extension policy are coded parameters representing operational practice — **`VERIFY WITH A LEGAL SOURCE`** against applicable RBI circulars, BNSS §106 court-reporting requirements, and bank lien policies before live deployment.
- **Proof:** `backend/tests/test_deadlines.py`, `frontend/src/__tests__/FreezeAndAlerts.test.tsx`.

---

### Feature 11: What-If Delay Simulator

- **Name and one-line purpose:** Delay Impact Simulator — shows in half-hour steps how much victim money stays recoverable if bank freeze execution is delayed.
- **What it does:** Uses a slider on Screen 5 from `0` to `8+` hours (`delay_hours`) to test a simple counterfactual: *"If we had frozen accounts `t` hours after the first fraud transfer, how many rupees had not yet leaked to the off-ramp?"* It plots the recoverable curve alongside exact rupees lost per minute of delay.
- **Why it matters:** Makes the "Golden Hour" concrete for command staff and bank nodal desks by translating delay hours directly into lost rupees.
- **Real-world example:** On Operation Golden Hour (`T01` at `10:05`, `T14` off-ramp at `16:30` = `6.42 h`): at `delay_hours = 0.0` to `6.4`, simulated recovery stays at **₹31,00,000** (`100%` — before `T14` executes); at `delay_hours = 6.5` through `8.0`, `T14` has executed so recoverable drops to **₹13,00,000** (`41.94%`). Note: On Screen 5 (`WhatIfPanel.tsx`), UI normalization caps displayed recovery at current available `total_recoverable` (`₹13,00,000`) when ratio-scaled so charts never over-promise reclaiming already-exited crypto.
- **How it works (Technical detail):** `what_if()` in [`recovery/freeze_list.py`](../backend/kautilya/recovery/freeze_list.py) computes `cutoff = first_txn_time + timedelta(hours=delay_hours)`, sums `offramp` inflows occurring at `<= cutoff`, and returns `max(0, victim_outflow - leaked_by_cutoff)`.
- **Inputs and outputs:** *Input:* Transactions + `delay_hours`. *Output:* `WhatIfResponse(delay_hours, recoverable, recovery_share, leakage)`.
- **Safety and limits:** Assumes instant simultaneous freeze across all banks at `t = cutoff` and assumes held funds were untouched until observed outflow timestamps. Does not model ATM cash-out latency vs RTGS cutoff windows.
- **Proof:** `backend/tests/test_freeze_list.py`, `frontend/src/__tests__/FreezeAndAlerts.test.tsx`.

---

### Feature 12: Victim Refund Attribution Engine (Traced vs. Loss Pro-Rata)

- **Name and one-line purpose:** Exact Refund Splitter — determines each victim's proposed rupee share of recovered money without rounding leaks, with path-traced proof and side-by-side method comparison.
- **What it does:** Screen 6 answers within seconds: *"How much is held, and how should it be divided among victims?"* It offers two transparent allocation methods: **Traced pro-rata** (traces exact victim rupees hop-by-hop through time order so victims whose path escaped to crypto don't unfairly dilute victims whose mule still holds cash) and **Loss pro-rata** (splits held pool proportionally by original loss). Every victim share is labeled **"Proposed share, for investigating officer review"** and shows both **"Share of held pool"** and **"Share of victim's loss"**.
- **Why it matters:** Multiple victims losing different amounts often collide inside shared mule/shell accounts (`A1` holds `V1 + V2`; `Z` holds `A2 + CO_X + CO_Y`). Hand division triggers disputes in magistrate refund proceedings unless every rupee sums cleanly and shows its exact transfer path.
- **Real-world example:** On Operation Golden Hour (`₹13,00,000` held): under `Traced pro-rata`, `V1=₹3,24,397`, `V2=₹3,04,122`, `V3=₹2,00,000`, `V4=₹2,68,518`, `V5=₹2,02,963` (sum = **₹13,00,000**). Under `Loss pro-rata`, `V3` would get `+₹51,613` more (`₹2,51,613`) at the expense of `V4` and `V5`, even though `A2` (`V3`'s mule) drained `100%` of its `₹6,00,000` inflow onward to `CO_X` and `Z` (`33.33%` traced survival vs `V5`'s `50.74%`).
- **How it works (Technical detail):** `attribute_victim_funds()` in [`recovery/attribution.py`](../backend/kautilya/recovery/attribution.py) maintains exact ownership ratios using Python `fractions.Fraction` (which stores exact numerator/denominator pairs like `800000/1550000` instead of imprecise decimal floats) per account in chronological transaction order (`_sort_key`), splitting proportional debits from an account's current victim-mix pool (`pool_snapshot[v] / total_pool`). Leftover fractional rupees are then turned into whole rupees via **largest-remainder rounding** (`largest_remainder_round`, also known as Hamilton's method: give each victim the whole-rupee floor of their exact share first, then award `₹1` each to the victims with the largest leftover fractions until `sum(shares) == total_held` exactly).
- **Inputs and outputs:** *Input:* `transactions`, `victims`, `offramps`, `method` (`"traced"` or `"loss_pro_rata"`). *Output:* `AttributionResult` with per-victim losses, proposed shares, percentages, per-holding-account breakdown, paths, warnings (e.g., non-victim deposits creating `unattributed_amount`), plus PDF report generation.
- **Safety and limits:** If an intermediary account mixes non-victim funds ("commingled clean funds"), non-victim contributions are tracked in `unattributed_amount` and surfaced as explicit warnings rather than silently given to victims. Traced attribution is purely chronological FIFO/pool-mix proportional, not legal LIFO/FIFO tracing doctrine—**`VERIFY WITH A LEGAL SOURCE`** (magistrate order required for final disbursement).
- **Proof:** `backend/tests/test_attribution.py`, `frontend/src/__tests__/VictimRefunds.test.tsx`.

---

### Feature 13: Crypto Off-Ramp Watchlist & Draft STR Generator

- **Name and one-line purpose:** VASP Exit Detector — spots bank transfers landing in known crypto gateways or P2P escrow desks, maps upstream victim trails, and generates a Draft Suspicious Transaction Report (STR).
- **What it does:** Enriches graph nodes and Screen 9 with watchlisted off-ramp gateways (exchange name, masked/full wallet address, blockchain asset such as `USDT (TRC-20)` or `BTC`, category, and `CRITICAL` risk indicator). Investigators can search, filter, sort matches, inspect transfer facts -> match reasons -> upstream victim trail -> suggested next step, copy wallet addresses (disabled for Viewers), and export a Draft STR PDF.
- **Why it matters:** Once INR hits a VASP deposit account or P2P desk, bank freeze orders stall; officers immediately need the wallet address, asset network, and FIU-ready STR details to freeze exchange accounts or trace on-chain.
- **Real-world example:** Flags `T14` (`Z -> OFFRAMP`, **₹18,00,000** RTGS at `16:30`) matching fictional watchlist entry **CoinHaven / P2P Settlement Escrow** (`0x71C...38f98A4`, `USDT (TRC-20)`, `CRITICAL`), connected upstream to `V1–V5` via `Z`.
- **How it works (Technical detail):** `CryptoWatchlist` in [`crypto/matcher.py`](../backend/kautilya/crypto/matcher.py) loads [`crypto/watchlist.json`](../backend/kautilya/crypto/watchlist.json) (`4` synthetic VASP accounts: `OFFRAMP` CoinHaven, `LAY_OFF_1` Vortexa, `LAY_OFF_2` IndusSwap, `CIRC_OFF_1` RupeeLedger). Matches on exact `account_id`, enriches graph/alerts, traces simple paths in `main.py`, and feeds `_build_crypto_str_payload()` in `reports/service.py`.
- **Inputs and outputs:** *Input:* Case graph/accounts/transactions + `watchlist.json`. *Output:* `CryptoWatchlistResponse` + Draft STR PDF marked `"Synthetic watchlist, offline match"` & `"DRAFT"`.
- **Safety and limits:** Watchlist contains only **4 synthetic account entries** matching on exact `account_id` strings (`OFFRAMP`, `LAY_OFF_1`, `LAY_OFF_2`, `CIRC_OFF_1`), NOT live fuzzy IFSC/VPA/blockchain analytics or real FIU-IND/VASP API feeds. Real exchange names were explicitly purged to prevent misidentifying real firms in demos.
- **Proof:** `backend/tests/test_crypto.py`, `backend/tests/test_reports.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 14: Entity Resolution, Syndicate Clustering, & Shell Company Flagging

- **Name and one-line purpose:** Syndicate Linker — clusters ostensibly unrelated accounts sharing a phone, device ID, IP, SIM, VPA, or director, and flags probable shell companies.
- **What it does:** Checks non-transactional KYC/telemetry fields across accounts in a case (and across past cases saved in memory) to expose hidden control links—such as three mules registered to the same handset ID or two companies controlled by one director. Also flags corporate accounts exhibiting shell-company anomalies (newly incorporated < 180 days, or annual transaction volume far exceeding declared turnover).
- **Why it matters:** Sophisticated fraud syndicates use unrelated account numbers that do not transact directly with each other until final layering; hardware/director clustering proves common command.
- **Real-world example:** On multi-typology synthetic cases that include phone/device/director columns (`datagen`), `EntityResolverAgent` surfaces shared device/IP clusters (`clusters > 0`) and flags shell companies; on minimal 2-column `data/sample/accounts.csv` (which lacks optional telemetry fields), it returns `0` hardware clusters cleanly without crashing.
- **How it works (Technical detail):** [`entities/resolution.py`](../backend/kautilya/entities/resolution.py) builds connected components across shared `phone`, `device_id`, `ip`, `vpa`, `sim_id`, and `director`; [`entities/shell_company.py`](../backend/kautilya/entities/shell_company.py) flags high volume-to-declared-turnover ratios and recent incorporation; [`entities/store.py`](../backend/kautilya/entities/store.py) keeps cross-case entity memory (`EntityMemoryStore`); [`entities/device_sim.py`](../backend/kautilya/entities/device_sim.py) simulates hardware telemetry for synthetic tests.
- **Inputs and outputs:** *Input:* `Account[]` with optional KYC/device metadata + `AccountFeatures`. *Output:* Syndicate `cluster[]` lists and shell flags.
- **Safety and limits:** Canonical `data/sample/accounts.csv` omits device/phone columns (`2` columns only), so Golden Hour relies on transaction graph/rules rather than device telemetry. `EntityMemoryStore` does not implement automatic DPDP Section 8(7) cryptographic erasure yet (`VERIFY WITH A LEGAL SOURCE`).
- **Proof:** `backend/tests/test_block_c.py`, `backend/tests/test_agents.py`.

---

### Feature 15: 7-Agent Investigation Pipeline & Supervisor Controller

- **Name and one-line purpose:** Structured Workflow State Machine — executes seven specialized forensic steps in strict sequence and enforces a mandatory pause before legal drafting and reporting.
- **What it does:** Orchestrates `TriageAgent` (validates & checks conservation) -> `TracerAgent` (builds graph & watchlist matches) -> `AnalystAgent` (computes features & risk scores) -> `EntityResolverAgent` (clusters hardware/shell links) -> `RecoveryAgent` (ranks freezes & **halts at `AWAITING_APPROVAL`**) -> **[Human Supervisor Approval]** -> `LegalAgent` (drafts BNSS §106/§94 requisitions & STR snippets) -> `ReportAgent` (compiles closed case summary). Every step is logged to the audit chain.
- **Why it matters:** Guarantees deterministic, reproducible ordering and prevents skipping triage, conservation, or human authorization under time pressure.
- **Real-world example:** Loading Operation Golden Hour stops cleanly at step 5 (`status = "awaiting_approval"`). Trying to execute `LegalAgent` prior to approval raises `PermissionError`. Clicking **Approve All Freezes** as `supervisor` unlocks Steps 6 and 7 (`LegalAgent` + `ReportAgent`), advancing `status` to `"closed"`.
- **How it works (Technical detail):** `Supervisor` in [`agents/supervisor.py`](../backend/kautilya/agents/supervisor.py) dispatches by `CaseStatus` enum in `agents/agents.py` (`step()`, `run_until_gate()`, `approve()`). Live API routes in `main.py` instantiate `Supervisor`, sync trace entries into `agentsTrace` for Screen 7 (`AgentPipelinePanel.tsx`), and preserve exact agent log timestamps.
- **Inputs and outputs:** *Input:* Case `accounts` + `transactions`. *Output:* `AgentsTraceResponse` with per-agent step status, summary, and timestamps.
- **Safety and limits:** Agents are **deterministic Python code modules**, not autonomous LLM agents making unscripted tool calls. That keeps outputs reproducible and zero-hallucination, though unexpected inputs outside defined stages require code updates rather than prompt edits.
- **Proof:** `backend/tests/test_agents.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 16: Offline Legal RAG (`TfidfVectorizer`)

- **Name and one-line purpose:** Local Statute Search — searches five locally stored Indian legal/regulatory text files by keyword relevance without touching the internet.
- **What it does:** Officers can query statutes by natural phrasing (e.g., *"bank account debit freeze power"* or *"crypto suspicious transaction reporting"*) or inspect legal grounds linked to a specific flagged account (`AccountDetailPanel` / Screen 11). It returns exact section headings, source document names, text excerpts, and relevance scores.
- **Why it matters:** Gives cyber investigators instant reference text inside an air-gapped police station without leaking sensitive case queries to external web search engines.
- **Real-world example:** Querying for freeze authority returns chunks from local files covering `BNSS 2023` (`Section 106` seizure / `Section 94` summons to produce documents), `PMLA 2002`, `BNS 2023`, `IT Act 2000`, and `FIU-IND` guidance.
- **How it works (Technical detail):** [`legal_rag/rag.py`](../backend/kautilya/legal_rag/rag.py) reads `.txt` files from `data/legal/` (`bnss_2023.txt`, `bns_2023.txt`, `pmla_2002.txt`, `it_act_2000.txt`, `fiu_ind_guidance.txt`), chunks them at section regex headers, and builds a `scikit-learn` `TfidfVectorizer` index returning top-`k` cosine-similarity matches (`GET /cases/{case_id}/legal`).
- **Inputs and outputs:** *Input:* Query text (`q`) and `top_k`. *Output:* `LegalRagResponse` with `LegalCitation[]` (`document`, `section`, `excerpt`, `score`).
- **Safety and limits:** As noted in [`data/legal/README.md`](../data/legal/README.md) and [`CLAIMS_VS_BUILT.md`](../docs/CLAIMS_VS_BUILT.md), the local `.txt` files are **hand-authored statutory summaries** rather than certified official Gazette PDFs—every statutory citation and interpretation is marked **`VERIFY WITH A LEGAL SOURCE`**. Also uses lexical TF-IDF, not dense semantic embeddings, so exact keywords outperform synonyms.
- **Proof:** `backend/tests/test_block_a.py`, `backend/tests/test_frontend_api.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 17: Natural-Language Investigation Copilot

- **Name and one-line purpose:** Deterministic Question Engine — translates five allow-listed graph/entity questions into read-only queries using safe keyword rules without an LLM.
- **What it does:** On Screen 10 (`CopilotPanel.tsx`), officers can type plain-English questions matching one of 5 supported read-only intents: `senders_to_node` (e.g., *"Who sent money to Z?"*), `accounts_connected_to` (*"Accounts connected to A1"*), `shared_directors` (*"Accounts with shared director"*), `shared_devices` (*"Accounts using shared device"*), and `top_collectors` (*"Who is the top collector?"*). It previews the generated query plan description, highlights matching nodes (`highlight_nodes`), and displays results grounded strictly in live case graph data. Write commands or unsupported questions are explicitly rejected (`accepted = false`).
- **Why it matters:** Non-technical police officers get quick direct answers without learning API endpoints or switching across 6 screens, while strict allow-listing guarantees zero SQL/prompt injection or hallucinated numbers.
- **Real-world example:** Asking `"Who sent money to Z?"` resolves intent `senders_to_node` (`node = "Z"`) and returns `A2` (`₹1,00,000`), `CO_X` (`₹12,00,000`), and `CO_Y` (`₹9,50,000`) directly from `case["nx_graph"]`. Asking `"Why was A1 flagged?"` or `"Freeze Z now"` is safely rejected (`accepted = false`) with `rejection_reason`.
- **How it works (Technical detail):** [`copilot/query_engine.py`](../backend/kautilya/copilot/query_engine.py) compiles keyword triggers (`INTENTS`) into a `QueryPlan` over the five allow-listed read-only intents (`senders_to_node`, `accounts_connected_to`, `shared_directors`, `shared_devices`, `top_collectors`) and executes deterministic graph traversal (`execute_query`) over `case["nx_graph"]`. Exposed via `POST /cases/{case_id}/copilot` (`main.py`); `viewer` receives `data={"masked": True}` and masked `highlight_nodes`.
- **Inputs and outputs:** *Input:* Natural-language `query` string. *Output:* `CopilotQueryResponse(case_id, query, accepted, intent, description, parameters, rejection_reason, data, highlight_nodes, error)`.
- **Safety and limits:** Uses **zero LLMs**—cannot explain ML SHAP weights or synthesize open-ended legal prose outside its 5 hardcoded graph intents (`senders_to_node`, `accounts_connected_to`, `shared_directors`, `shared_devices`, `top_collectors`). Any request outside those 5 intents returns `accepted=False`.
- **Proof:** `backend/tests/test_block_a.py`, `backend/tests/test_frontend_api.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 18: Template Narrative Guardrail & Hallucination Validator

- **Name and one-line purpose:** Numeric Integrity Shield — rejects any drafted notice or case summary if it contains even one digit or rupee figure not present in the verified case database.
- **What it does:** Any automated text notice passes through an automated numeric check (`OutputValidator`) that compares every numeric token inside the output text against an explicit whitelist of verified case numbers. If an unapproved figure ever appears, drafting throws an error immediately rather than printing invented numbers. (`OllamaDrafter` is currently a disabled stub that raises `NotConfigured`, so `TemplateDrafter` handles 100% of text.)
- **Why it matters:** Even if a local LLM (`Mistral-7B` via Ollama) is added later, an AI cannot accidentally invent a fake rupee balance, wrong section number, or hallucinated risk score inside police paperwork.
- **Real-world example:** Trying to draft a freeze notice with `₹9,99,999` when the `allowed_numbers` set only contains `{"400000", "79.31"}` raises `NumericViolation`.
- **How it works (Technical detail):** [`llm/base.py`](../backend/kautilya/llm/base.py) implements `validate_output(text, allowed_numbers)` using regex `\b\d[\d,]*\.?\d*\b`, `TemplateDrafter` (`freeze_notice`, `str_report`, `case_summary`), and `OllamaDrafter.draft()` raising `NotConfigured`. Note: legacy template stubs in `drafting/alert.py` (`1` line) and `drafting/templates/*.md` (`1` line each) are superseded by `reports/service.py` for real reports.
- **Inputs and outputs:** *Input:* `template_name`, `context` dict, `allowed_numbers` set. *Output:* Verified string or `NumericViolation` exception.
- **Safety and limits:** Validates numeric accuracy only (not grammar or legal phrasing); `OllamaDrafter` is **`Planned`** (disabled in production runtime and `docker-compose.yml`).
- **Proof:** `backend/tests/test_block_a.py`.

---

### Feature 19: Tamper-Evident SHA-256 Audit Hash Chain & Tamper Simulation

- **Name and one-line purpose:** Append-Only Forensic Log — seals every load, login/auth event, approval, report download, and hold extension into a linked SHA-256 chain where editing past logs breaks verification instantly.
- **What it does:** Every investigation or authentication action creates an immutable block hashed together with the previous block's hash (`H_i = SHA256(H_{i-1} + digest(e_i) + t_i)`). On Screen 8 (`EvidenceAuditPanel.tsx`), officers can inspect every logged block, click **Verify chain** (`GET /audit/verify`), or click **Simulate Tampering / Restore Chain** in the UI to see how altering one field flags `TAMPERED` immediately.
- **Why it matters:** Defense counsel can challenge digital logs in court (`Section 63 BSA / Section 65B IT Act` principles—`VERIFY WITH A LEGAL SOURCE`); chained hashes prove no officer edited timestamps or freeze approvals afterward.
- **Real-world example:** Approving freezes for Golden Hour creates an `"approve"` block linking back to earlier `"auth_*"` and `"demo_load"` blocks starting from the genesis 64-zero hash -> `block_hash`. Real integrity checks run at `GET /audit/verify` and `GET /cases/{id}/evidence`, while Screen 8's tamper toggle demonstrates mismatch detection locally in the React client without mutating backend records.
- **How it works (Technical detail):** [`evidence/hash_chain.py`](../backend/kautilya/evidence/hash_chain.py) builds deterministic canonical JSON digests (`sort_keys=True`), wrapped by [`audit/log.py`](../backend/kautilya/audit/log.py) (`AuditLog`). Exposed via `GET /audit/verify` and `GET /cases/{id}/evidence` in [`api/main.py`](../backend/kautilya/api/main.py); UI tamper preview state is managed client-side in `EvidenceAuditPanel.tsx`.
- **Inputs and outputs:** *Input:* Action type, actor, case ID, details payload (never passwords, TOTP secrets, or 6-digit codes). *Output:* `EvidenceBlock[]` chain and `AuditVerifyResponse(valid, tampered_index, total_blocks)`.
- **Safety and limits:** Audit logs live **in process memory** (`audit_log = AuditLog()`), meaning restarting the FastAPI server clears the chain unless exported into signed PDFs or evidence dossiers first.
- **Proof:** `backend/tests/test_trust_layer.py`, `backend/tests/test_auth.py`, `backend/tests/test_api.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 20: Merkle Tree Evidence Bundler & Offline CLI Verifier

- **Name and one-line purpose:** Compact Evidence Seal & Verifier — combines all case artifacts (transactions, scores, freeze recommendations, approvals) into one short Merkle root hash with per-item inclusion proofs.
- **What it does:** Builds a binary SHA-256 Merkle tree over a case's artifacts so a small printed Merkle root + QR payload can verify the entire case folder offline. A standalone command-line script (`verify_bundle.py`) can verify an exported evidence JSON bundle on any computer without running the server.
- **Why it matters:** Officers can verify whether even a single transaction inside a 1,000-row bundle was changed without loading the full database online.
- **Real-world example:** On Screen 8 (`EvidenceAuditPanel`), a truncated Merkle root with a one-click `CopyHash` button summarizes all case evidence items, and each leaf item displays its inclusion digest.
- **How it works (Technical detail):** [`evidence/merkle.py`](../backend/kautilya/evidence/merkle.py) builds binary levels bottom-up from canonical JSON leaf hashes (`MerkleTree`, `get_proof`, `verify_bundle`, `generate_qr_data`), while [`backend/scripts/verify_bundle.py`](../backend/scripts/verify_bundle.py) executes independent offline verification from disk.
- **Inputs and outputs:** *Input:* List of case evidence items. *Output:* `root_hash`, `MerkleLeaf[]`, `MerkleProof(siblings)`, and JSON QR data.
- **Safety and limits:** The Merkle CLI verifier (`verify_bundle.py`) runs via terminal script; no standalone browser upload verifier page exists yet for raw `.json` Merkle bundles (unlike `/reports/verify`, which verifies signed PDFs).
- **Proof:** `backend/tests/test_trust_layer.py`, `frontend/src/__tests__/Screens6To11.test.tsx`.

---

### Feature 21: Offline Two-Step TOTP Authentication, Session RBAC, CSRF & Server-Side PII Masking

- **Name and one-line purpose:** Offline 2FA & Least-Privilege Guard — verifies local operator passwords plus authenticator-app 6-digit TOTP codes completely offline, binds roles strictly to server sessions (`HttpOnly` cookies + CSRF), and redacts PII for `viewer` accounts.
- **What it does:** Replaces client header trust with real two-step authentication that works with zero internet. Local operators are created strictly via CLI (`python -m kautilya.auth.cli create-user`, zero public sign-up and zero default passwords). Step 1 checks an Argon2id password hash and issues a single-use `pending` token (`5 min`); first-time login shows an offline QR code once and activates 2FA only after verifying a valid 6-digit code (`±1` 30s drift step, anti-replay protected, temporary 15-minute lockout after 5 failures). Step 2 exchanges the code for a 15-minute `HttpOnly`, `SameSite=Strict` session cookie plus double-submit CSRF protection. Every API route except `/health` and login/enrolment requires a valid active session, `X-Kautilya-Role` headers are completely ignored, and `viewer` accounts receive masked IDs, phones, PANs, and initials in both JSON and PDF downloads.
- **Why it matters:** Prevents spoofed role headers, browser CSRF attacks, stale sessions, unauthorized freezes, and accidental leakage of victim/suspect PII to audit observers in an offline police cyber station.
- **Real-world example:** If an observer signs in as `viewer` and sends a spoofed `X-Kautilya-Role: supervisor` header, `/freeze/approve` and `/cases/{id}/reports/sign` still return HTTP `403`, `/cases/{id}/alerts` renders `A1` (`Rohit K. Yadav`) as `****A1` / `R. K. Y.` (`masked=true`), and `POST /auth/logout` revokes the cookie server-side immediately.
- **How it works (Technical detail):** [`auth/config.py`](../backend/kautilya/auth/config.py), [`auth/crypto.py`](../backend/kautilya/auth/crypto.py), [`auth/store.py`](../backend/kautilya/auth/store.py), [`auth/service.py`](../backend/kautilya/auth/service.py), [`auth/cli.py`](../backend/kautilya/auth/cli.py), and [`api/auth_routes.py`](../backend/kautilya/api/auth_routes.py) use `argon2-cffi`, `cryptography.fernet.Fernet` (keys supplied outside git in `auth_data/.totp.key` & `.jwt.key` or `KAUTILYA_TOTP_KEY`/`KAUTILYA_JWT_SECRET`), `PyJWT`, `pyotp`, and `qrcode`. [`api/roles.py`](../backend/kautilya/api/roles.py) enforces `get_current_user()`, `require_csrf()` (`X-CSRF-Token` == `kautilya_csrf` == session DB token), `require_supervisor()`, and `mask_account()`/`mask_phone()`/`mask_pan()`, while [`reports/formatting.py`](../backend/kautilya/reports/formatting.py) applies `mask_initials()`. Frontend transport uses `withCredentials: true` + CSRF interceptor in [`api/client.ts`](../frontend/src/api/client.ts).
- **Inputs and outputs:** *Input:* Username, password, 6-digit TOTP code (plus `kautilya_session` HttpOnly cookie & `X-CSRF-Token` header on mutating routes). *Output:* `AuthSessionResponse`, 200/401/403/423 enforcement, and server-masked responses/PDFs.
- **Safety and limits:** Requires the server host clock and phone authenticator clock to remain accurate within **±30 seconds** (`TOTP_VALID_WINDOW = 1`). Lost phones/lockouts require local CLI admin commands (`reset-totp`, `unlock-user`). Still a standalone local workstation identity store (no enterprise LDAP/SAML SSO yet — `Planned`).
- **Proof:** `backend/tests/test_auth.py`, `backend/tests/test_trust_layer.py`, `backend/tests/test_reports.py`, `frontend/src/__tests__/LoginAndUpload.test.tsx`, `frontend/src/__tests__/AppShell.test.tsx`, `frontend/src/__tests__/rbac.test.ts`, `frontend/e2e/smoke.spec.ts`.

---

### Feature 22: Offline A4 Print-Ready PDF Report System (4 Official Reports)

- **Name and one-line purpose:** Court-Ready PDF Generator — builds crisp A4 black-on-white multi-page PDF documents entirely on the backend with embedded Unicode rupee (`₹`) fonts, IST timestamps, repeating headers/footers, and scannable QR codes.
- **What it does:** Replaces unreliable browser-screenshot printing with four dedicated A4 PDF generators: (1) **Per-Bank Freeze Request Letter**, (2) **Victim Refund Attribution Report** (consolidated case or single victim), (3) **Draft Suspicious Transaction Report (STR)** from Crypto Watchlist, and (4) **Evidence & Audit Dossier**. Every page includes `"SYNTHETIC DEMO DATA"`, `"Draft request prepared with KAUTILYA"`, `"Page X of Y"`, IST (`Asia/Kolkata`) timestamp conversion, and a QR verification seal.
- **Why it matters:** Browser `window.print()` cuts off multi-page tables, leaves sidebars/blank gaps, and prints illegible translucent dark-mode UI boxes; banks and courts require crisp black-on-white A4 records with unbroken table rows and scannable verification metadata.
- **Real-world example:** Generating the Pragati Small Finance Bank Freeze Request Letter for Golden Hour combines `CO_X` (`₹3,00,000`) and `A1` (`₹50,000`) into a clean per-bank table totaling `₹3,50,000`, marked `Draft request prepared with KAUTILYA` (never falsely branded as RBI or CERT-In) with an embedded QR code encoding `case_id`, `report_number`, and `content_hash`.
- **How it works (Technical detail):** [`reports/pdf_builder.py`](../backend/kautilya/reports/pdf_builder.py) uses ReportLab (`SimpleDocTemplate` + `_NumberedCanvas`), embeds `DejaVuSans` / `DejaVuSansMono` TTFs (`reports/fonts/`), sets `repeatRows=1` + `NOSPLIT` + `KeepTogether` around the signature block. [`reports/formatting.py`](../backend/kautilya/reports/formatting.py) formats Indian integer grouping (`format_inr`), converts UTC->`Asia/Kolkata` (`format_ist_timestamp`), and generates QR PNG/SVG bytes via `qrcode`. Routes live in [`api/report_routes.py`](../backend/kautilya/api/report_routes.py).
- **Inputs and outputs:** *Input:* `report_type`, `case_id`, filter params (`bank_name`, `method`, `victim_id`, `account_id`), caller role. *Output:* Binary A4 PDF (`application/pdf`) + SHA-256 headers + QR preview JSON.
- **Safety and limits:** Currently, `1` pre-existing test in `backend/tests/test_reports.py` fails (`test_all_four_draft_pdfs_a4_fonts_text_and_disclaimers`) because `pdfplumber` text extraction does not pick up the rotated `"DRAFT - UNSIGNED"` diagonal watermark text cleanly on page parsing; `test_multipage_evidence_dossier_and_signature_context` passes—see [Section 6](#6-evaluation-results--where-the-system-is-weak).
- **Proof:** `backend/tests/test_reports.py`, `backend/kautilya/reports/service.py`.

---

### Feature 23: Cryptographic PDF Digital Signatures (pyHanko PKCS#7)

- **Name and one-line purpose:** Real PDF Signing & Tamper Verification — embeds an industry-standard cryptographic CMS/PKCS#7 digital signature inside approved PDFs using a locally generated RSA-2048 certificate.
- **What it does:** A **`supervisor`** can execute **Approve & Sign** on any of the four report types, stamping a real pyHanko cryptographic signature (`KautilyaSignature`) into the PDF structure (not a pasted image badge). Anyone can later upload the signed PDF to `POST /reports/verify` to verify whether a single byte was altered after signing.
- **Why it matters:** Distinguishes unverified investigator drafts from supervisor-authorized bank/court submissions that fail validation immediately if edited in a PDF editor.
- **Real-world example:** Running `python -m kautilya.reports.setup_cert` creates an offline RSA-2048 `.p12` demo signing key + separate passphrase file outside git. After a supervisor signs a Freeze Letter, modifying 1 byte of the PDF makes `/reports/verify` report `intact: false, valid: false`.
- **How it works (Technical detail):** [`reports/setup_cert.py`](../backend/kautilya/reports/setup_cert.py) generates a self-signed 2048-bit RSA PKCS#12 bundle (`kautilya_demo_signer.p12`, kept out of git & frontend). [`reports/signing.py`](../backend/kautilya/reports/signing.py) uses `pyhanko.sign.signers.SimpleSigner` + `IncrementalPdfFileWriter` to append `KautilyaSignature`, and `validation.async_validate_pdf_signature` in `/reports/verify` validates byte integrity and certificate trust.
- **Inputs and outputs:** *Input:* Draft PDF bytes + Supervisor sign request (`POST /cases/{id}/reports/sign`). *Output:* Signed PDF bytes + `cert_fingerprint` + `pdf_sha256`; verification endpoint returns `ReportVerifyResponse(signed, valid, intact, trusted, signer_name, summary)`.
- **Safety and limits:** Uses a **self-signed demo CA certificate**, not an Indian eMudhra/CCA-licensed Aadhaar eSign or DSC token (`VERIFY WITH A LEGAL SOURCE` before legal equivalence under Information Technology Act, 2000).
- **Proof:** `backend/tests/test_reports.py` (`test_rbac_viewer_masking_and_supervisor_signing_and_tamper`, `test_ist_timestamp_and_qr_payload_content`), `backend/kautilya/reports/signing.py`.

---

### Feature 24: Federated Cross-Bank Simulation & GNN Comparison Benchmark

- **Name and one-line purpose:** Research Prototypes for Cross-Bank Collaboration & Graph Neural Nets — tests privacy-preserving federated training across simulated bank silos and compares XGBoost/Tabular models against a synthetic GraphSAGE-style message-passing benchmark.
- **What it does:** Simulates 3 separate banks training local risk models on private account subsets and averaging weights via FedAvg (`federated/simulation.py`) without sharing raw customer ledgers. Separately, [`federated/gnn_comparison.py`](../backend/kautilya/federated/gnn_comparison.py) benchmarks neighbor-aggregated graph features (GraphSAGE-style propagation) against standard tabular XGBoost/LR scores.
- **Why it matters:** In practice, no single bank sees all 4 hops (`Bank A -> Bank B -> Bank C`); this evaluates whether cross-bank weight sharing improves recall without moving raw PII across bank firewalls.
- **Real-world example:** Offline benchmarks evaluate local bank silos vs pooled global vs FedAvg models using synthetic multi-bank graph splits.
- **How it works (Technical detail):** [`federated/simulation.py`](../backend/kautilya/federated/simulation.py) splits synthetic ledgers by bank silo, runs iterative federated averaging rounds on logistic/ML parameters, and reports accuracy/recall retention. [`federated/gnn_comparison.py`](../backend/kautilya/federated/gnn_comparison.py) computes neighborhood mean/max message-passing embeddings alongside XGBoost.
- **Inputs and outputs:** *Input:* Synthetic dataset splits across simulated banks. *Output:* Local vs FedAvg vs Pooled comparison metrics and runtime benchmarks.
- **Safety and limits:** **Offline evaluation/research modules only**—not wired into the live web UI or cross-institution network API. Moreover, FedAvg uses **un-noised gradient/weight averaging** (no formal Differential Privacy epsilon/delta guarantee against gradient inversion—noted in [`CLAIMS_VS_BUILT.md`](../docs/CLAIMS_VS_BUILT.md)).
- **Proof:** `backend/tests/test_block_d.py`, `backend/kautilya/federated/`.

---

### Feature 25: Drift Check & Auto-Retrain Pipeline

- **Name and one-line purpose:** Offline Model Retrainer — lets teams retrain the hybrid models on updated labelled data and deploys new `.joblib` weights only if F1 improves without breaking metrics.
- **What it does:** Evaluates fresh labelled data, compares F1 against the deployed production bundle (`metadata.json`), and refuses to overwrite model weights if performance degrades past a safety tolerance (`tolerance = 0.01`).
- **Why it matters:** Fraud typologies evolve rapidly (e.g., new UPI churn patterns); automated regression gating avoids shipping broken weights.
- **Real-world example:** Running `python backend/scripts/retrain.py` tests candidate XGBoost + Isolation Forest models against `metadata.json` (`F1 = 0.9825` on baseline split).
- **How it works (Technical detail):** [`scoring/retrain.py`](../backend/kautilya/scoring/retrain.py) runs `retrain_model_pipeline()`, evaluates precision/recall/F1, verifies `candidate_f1 >= baseline_f1 - 0.01`, and atomically writes `.joblib` + `metadata.json`.
- **Inputs and outputs:** *Input:* Training CSV/synthetic set + baseline path. *Output:* Promotion status (`promoted: bool`) and delta metrics.
- **Safety and limits:** CLI script only (`backend/scripts/retrain.py`); not automated via live feedback buttons in the frontend.
- **Proof:** `backend/tests/test_ml_scoring.py`, `backend/tests/test_block_d.py`.

---

### Feature 26: Operator Workspace Chrome, Command Palette, Performance Mode & All 12 Dashboard Screens

- **Name and one-line purpose:** 12-Screen React Investigator UI — delivers two-step offline TOTP sign-in, keyboard navigation (`Ctrl/Cmd+K`), glassmorphism/reduced-transparency toggle, and an alternate Streamlit backup UI.
- **What it does:** Opens with `HeroPage` and a two-step offline TOTP `LoginPage` (no role selector or demo bypass), then displays a signed-in user/role badge (`TopHeader`), 4-step progress bar (`WorkflowStepper`: `1 Ingest -> 2 Trace -> 3 Freeze -> 4 Audit`), `KpiRow`, `NavSidebar`, `Ctrl/Cmd+K` Command Palette, Guided Demo tour, live Golden-Hour leakage clock, and **Performance Mode**. Inside the workspace are **12 full screens**:
  1. `Ingestion Studio` (11 presets, CSV/PDF/FIR upload, synthetic generator)
  2. `Alert Queue` (+ 3-column `NodeInspector`)
  3. `Money-Flow Graph` (Cytoscape network & paths)
  4. `Fund-Trail Replay` (chronological transfer DVR)
  5. `Freeze & What-If` (priority freeze queue, bank grouping, What-If delay curves, 90-day hold clock, Freeze Letters & approval)
  6. `Victim Refunds` (3-column `Traced` vs `Loss` pro-rata attribution & PDF)
  7. `Agent Pipeline` (7-agent execution log & gate)
  8. `Evidence & Audit` (SHA-256 chain, Merkle root, tamper/restore demo, Dossier PDF)
  9. `Crypto Watchlist` (4 synthetic VASPs, upstream path, Draft STR & PDF)
  10. `Copilot` (5 allow-listed graph query intents)
  11. `Legal RAG` (TF-IDF local statute search)
  12. `Network Timeline` (temporal bursts & centrality leaderboard)
- **Why it matters:** Cyber desks run on varied hardware (including low-RAM terminals where heavy CSS backdrop-blur lags); Performance Mode preserves 100% of functionality cleanly while isolating every investigation phase into focused screens.
- **Real-world example:** Pressing `Ctrl+K` and typing `"Bluepeak"` or `"Z"` jumps directly to Collector `Z`'s full 3-column forensic inspector; toggling Performance Mode adds `.k-perf-mode` on `<html>`.
- **How it works (Technical detail):** [`frontend/src/App.tsx`](../frontend/src/App.tsx) manages `/auth/me` session verification, `401` expiry redirect notices, `/auth/logout`, and [`frontend/src/hooks/useCaseData.ts`](../frontend/src/hooks/useCaseData.ts) across all 12 `ScreenTab` views (`ingest`, `alerts`, `graph`, `replay`, `freeze`, `refunds`, `agents`, `evidence`, `crypto`, `copilot`, `legal`, `timeline`). Tokens live in `tokens.css`; Performance Mode in [`utils/performanceMode.ts`](../frontend/src/utils/performanceMode.ts) skips auto-FPS triggers under unit tests and `navigator.webdriver`.
- **Inputs and outputs:** *Input:* Operator login, keyboard shortcuts, screen clicks, theme toggles. *Output:* Responsive dark-glass workstation UI or reduced-transparency layout.
- **Safety and limits:** Streamlit fallback (`streamlit_fallback/app.py`) covers core case loading/demo inspection only, not the full 12-screen redesigned React UX or two-step TOTP login shell.
- **Proof:** `frontend/src/__tests__/AppShell.test.tsx`, `frontend/src/__tests__/WowFeatures.test.tsx`, `frontend/src/__tests__/LogoAndSplash.test.tsx`, `frontend/src/__tests__/LoginAndUpload.test.tsx`, `frontend/e2e/smoke.spec.ts`.

---

### Feature 27: Docker Compose Stack, GitHub CI & Demo Scripts

- **Name and one-line purpose:** Containerized Deployment, Automated Testing & Scripts — packages the FastAPI backend, Nginx-proxied React frontend, and Streamlit dashboard into offline containers alongside GitHub CI checks and local runner scripts.
- **What it does:** Lets teams spin up the full CPU-only stack with `docker compose up --build` (mounting external `auth_data/` keys/DB cleanly and stripping any client `X-Kautilya-Role` header in Nginx), runs GitHub Actions checks across Python `3.11/3.12/3.13`, and provides `Makefile`, `scripts/demo.sh`, and `scripts/demo.ps1` convenience runners.
- **Why it matters:** Ensures repeatable deployment in isolated on-premise cyber lab servers without manual dependency wrangling.
- **Real-world example:** `docker-compose.yml` mounts `./data:/app/data`, `./backend/models:/app/models`, and `./auth_data:/app/auth`, injects optional `KAUTILYA_TOTP_KEY` and `KAUTILYA_JWT_SECRET`, serves React via Nginx on port `8080` (`proxy_pass` to backend `:8000` with `X-Forwarded-Proto`), and exposes FastAPI on `:8000` and Streamlit on `:8501`.
- **How it works (Technical detail):** [`docker/Dockerfile.backend`](../docker/Dockerfile.backend), [`docker/Dockerfile.frontend`](../docker/Dockerfile.frontend), [`docker/Dockerfile.streamlit`](../docker/Dockerfile.streamlit), [`docker/nginx.conf`](../docker/nginx.conf), [`docker-compose.yml`](../docker-compose.yml), and [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (`ruff check backend/kautilya/ --select E,F,W --ignore E501` + `pytest backend/tests/`). Automation helpers live in [`Makefile`](../Makefile), [`scripts/demo.sh`](../scripts/demo.sh), and [`scripts/demo.ps1`](../scripts/demo.ps1).
- **Inputs and outputs:** *Input:* Repo source, `auth_data/` keys/certs, Docker engine or CI runner. *Output:* Running multi-service containers or pass/fail CI reports.
- **Safety and limits:** GitHub CI currently runs backend Ruff lint + pytest only (does not run frontend Vitest or Playwright E2E). Older convenience scripts (`Makefile`, `scripts/demo.sh`, `scripts/demo.ps1`) invoke `python -m evaluation.evaluate` instead of `python -m kautilya.evaluation.evaluate` and launch Streamlit rather than the React dashboard—see [Section 12](#12-corrections-found-docs-vs-actual-code).
- **Proof:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), [`docker-compose.yml`](../docker-compose.yml), [`docker/nginx.conf`](../docker/nginx.conf).

**Key takeaway:** Every active screen is powered by deterministic, inspectable math or local indexed rules—with zero external cloud APIs and mandatory human gating on freezes and signatures.

---

## 5. Key Design Choices & Why They Were Made

| Design Choice | Plain-English Reason | Code Evidence |
|---|---|---|
| **100% Synthetic Data** | Real victim accounts, Aadhaar/KYC details, and bank ledgers cannot be stored or demonstrated due to DPDP / banking confidentiality laws. Synthetic rings prove the exact math safely. | [`data/sample/`](../data/sample), [`entity_directory.json`](../backend/kautilya/reports/entity_directory.json), [`watchlist.json`](../backend/kautilya/crypto/watchlist.json) |
| **Fully Offline / Air-Gapped** | Police cyber cells often operate on restricted networks. Bundled Python packages, local `.txt` statutes, bundled `DejaVuSans` fonts, and local QR/PDF rendering guarantee zero outbound internet calls. | [`legal_rag/rag.py`](../backend/kautilya/legal_rag/rag.py), [`reports/pdf_builder.py`](../backend/kautilya/reports/pdf_builder.py) |
| **No LLM Computing Money or Scores** | LLMs invent or round numbers ("hallucination"). Keeping all risk scores, rupee math, and freeze totals strictly in deterministic code + `OutputValidator` guarantees 100% repeatable forensic evidence. | [`llm/base.py`](../backend/kautilya/llm/base.py), [`copilot/query_engine.py`](../backend/kautilya/copilot/query_engine.py) |
| **Mandatory Human Approval Gate** | Automated account freezing risks violating due process and disrupting innocent businesses if a model makes one false positive. Only a `supervisor` can unlock legal notices and sign freeze PDFs. | [`agents/supervisor.py`](../backend/kautilya/agents/supervisor.py), [`api/roles.py`](../backend/kautilya/api/roles.py) |
| **Exact Rational Fractions (`Fraction`)** | Floating-point refund division (`0.3333...`) routinely gains or loses ₹1–₹5 on totals. Rational fractions + largest-remainder rounding guarantees exact conservation down to ₹1. | [`recovery/attribution.py`](../backend/kautilya/recovery/attribution.py) |

**Key takeaway:** Every architectural boundary optimizes for **courtroom defensibility and zero hallucination** over black-box automation.

---

## 6. Evaluation Results & Where the System Is Weak

> All benchmark metrics below come directly from [`backend/evaluation/metrics.json`](../backend/evaluation/metrics.json), [`docs/evaluation_results.md`](../docs/evaluation_results.md), and direct execution of the evaluation suite across **5 fixed random seeds (`42, 101, 777, 1337, 2024`)** on synthetic multi-typology test suites (`data/synthetic/` — `2,016` accounts and `30,000` transactions per seed).

### Table 6a: Headline 5-Seed Synthetic Benchmark (`backend/evaluation/metrics.json`)

| Detector | Precision (Mean ± SD) | Recall (Mean ± SD) | F1 Score (Mean ± SD) | False Positive Rate (Mean ± SD) | Target Status |
|---|---|---|---|---|---|
| **Rules Only** (baseline) | 6.91% ± 1.13% | 95.30% ± 3.59% | 0.1287 ± 0.0201 | 84.25% ± 14.71% | Too noisy alone |
| **Logistic Hand-Set** | 94.55% ± 10.91% | 93.76% ± 2.81% | 0.9393 ± 0.0701 | 0.21% ± 0.42% | Strong interpretable baseline |
| **Logistic Fitted** | 95.00% ± 10.00% | 100.00% ± 0.00% | 0.9714 ± 0.0572 | 0.21% ± 0.42% | Zero misses on baseline split |
| **XGBoost Only** | 95.65% ± 8.70% | 100.00% ± 0.00% | 0.9756 ± 0.0488 | 0.17% ± 0.35% | High accuracy |
| **Isolation Forest Only** | 79.64% ± 10.08% | 48.71% ± 9.67% | 0.5942 ± 0.0776 | 0.76% ± 0.33% | Best as anomaly complement |
| **Hybrid Blend (LR + XGB + IF)** | **98.21% ± 2.25%** | **100.00% ± 0.00%** | **0.9908 ± 0.0115** | **0.10% ± 0.13%** | **PASS (>85% P, >90% R, <5% FPR)** |

*Notes:* Held-out single-split test accuracy reported during model export ([`backend/models/metadata.json`](../backend/models/metadata.json)) on `1,257` train / `759` test synthetic accounts: **Precision 96.55%, Recall 100.0%, F1 98.25%, ROC-AUC 1.000** using blend weights `alpha=0.25, beta=0.55, gamma=0.20`. However, per-seed validation tuning inside `metrics.json` selected higher Isolation Forest weights (`gamma = 0.55–0.70`) — see [Section 12](#12-corrections-found-docs-vs-actual-code).

### Table 6b: Per-Typology & Hard-Negative Stress Test (Direct Run, 5 Seeds: `42, 101, 777, 1337, 2024`)

We benchmarked both runtime **LR-Only** (`use_ml=False`, the current live API default) and **ML Blend (`0.25/0.55/0.20`)** (`use_ml=True`) across all 10 fraud typologies plus 4 hard negatives per seed (`2` aggregators + `2` landlords):

| Typology / Scenario | LR-Only (Live Default) Recall / FP | ML Blend (`0.25, 0.55, 0.20`) Recall / FP | Plain-English Reason for Difference |
|---|---|---|---|
| `layering` | **84.38%** (5 FN missed) | **100.00%** (0 missed) | Slow shell layers (`CO_X`, `CO_Y`) and collector `Z` score ~48 in LR; XGBoost catches them |
| `fan_in_out`, `circular`, `structuring`, `dormant` | **100.00%** | **100.00%** | Both detect classic banking patterns cleanly |
| `upi_qr_swap`, `upi_digital_arrest`, `upi_refund` | **100.00%** | **100.00%** | Fast UPI pass-through behaves like classic mules |
| `upi_collect` (collect-request scam) | **100.00%** | **80.00%** (**2 FN missed**) | **Weakness:** `xgboost_model.joblib` was never trained on UPI-only classes |
| `upi_mule_churn` (high-frequency VPA churn) | **78.26%** (5 FN missed) | **95.65%** (1 FN missed) | Splitting below 50% inflow makes `dwell = None`, hurting LR speed score |
| `hard_neg` (legit aggregators + landlords, `343` non-fraud accts) | **10 FP (FPR 2.92%)** | **0 FP (FPR 0.00%)** | ML Blend suppresses false positives on busy honest accounts completely |

### Where It Is Weak

1. **Camouflage on Layering (`clean`, `slow`, `irregular`, `mixed`):** Across 5 seeds on layering evasion tests (`camouflage.py`), ML Blend retained **100% Precision, 100% Recall (`32 TP, 0 FN, 0 FP`)** across all four noise profiles; however, slower multi-day camouflage on unseen UPI structures remains dependent on retraining XGBoost with UPI classes included.
2. **Unseen UPI Distribution Gap in ML Model:** Because `train_models.py` trained `xgboost_model.joblib` on the 5 baseline `typologies.py` datasets rather than `upi_typologies.py`, turning on ML lowers `upi_collect` recall from `100%` to `80%`, while leaving ML off (`use_ml=False`, live default) misses slow layering collectors like `Z` (`score = 48.41 < 50.0`) and gives a `2.92%` hard-negative FPR.
3. **Evaluation Balance-Check Mismatch (`metrics.json:419–441`):** Three layering evaluation runs (`case_layering_002`, `007`, `008`) show **177.66%–273.19% error** on `independent_held_balances_check`, because the evaluation script ([`evaluate.py`](../backend/kautilya/evaluation/evaluate.py)) compared **mule-only** positive balances against `compute_freeze_list` across **all flagged/collector accounts**—a test-script definition mismatch, NOT a bug in runtime `recovery_summary`.
4. **Live Backend Test Failures (`262 passed, 1 failed` out of `263` pytest tests):** Currently `1` pre-existing test in [`backend/tests/test_reports.py`](../backend/tests/test_reports.py) fails (`test_all_four_draft_pdfs_a4_fonts_text_and_disclaimers`) due to rotated watermark extraction in `pdfplumber` not reading `"DRAFT - UNSIGNED"` cleanly. All auth, RBAC, scoring, graph, attribution, conservation, deadline, and multi-page signing tests pass.

**Key takeaway:** Hybrid ML eliminates false positives (`0.10%` FPR vs `2.92%` LR / `84.25%` rules) and catches slow layering (`100%`), *provided* it is retrained to include new UPI scam classes; today's live API defaults to LR-only.

---

## 7. User Roles & Permissions

Enforced on the backend strictly via the server-verified `kautilya_session` HttpOnly cookie + CSRF token ([`api/roles.py`](../backend/kautilya/api/roles.py), [`api/auth_routes.py`](../backend/kautilya/api/auth_routes.py), [`api/report_routes.py`](../backend/kautilya/api/report_routes.py), [`api/main.py`](../backend/kautilya/api/main.py)). Any `X-Kautilya-Role` header is ignored, and unauthenticated callers receive `401` on all endpoints except `/health` and `/auth/{login,enroll/*,verify-totp}`:

| Capability / Action | `viewer` (Observer / Audit Desk) | `investigator` (Cyber Cell Officer) | `supervisor` (Senior Authorizing Officer) |
|---|---|---|---|
| **Authentication Required** | CLI account + Argon2 password + TOTP | CLI account + Argon2 password + TOTP | CLI account + Argon2 password + TOTP |
| **Account IDs, Phones, PANs & Victim Names** | Masked (`****5527`, `R. K. Y.`) | Full unmasked IDs & names | Full unmasked IDs & names |
| **Load Demo / Presets / Upload Statements** | Yes (receives masked view) | Yes | Yes |
| **Inspect Graph, Replay, Alerts, SHAP, Legal RAG, Copilot** | Yes (masked PII) | Yes | Yes |
| **Copy Entity IDs & Crypto Wallet Hashes in UI** | Disabled | Allowed | Allowed |
| **Download Draft A4 PDFs (`/reports/pdf`)** | Yes (server-masked PII, `DRAFT`) | Yes (unmasked `DRAFT`) | Yes (unmasked `DRAFT`) |
| **Approve Freeze Orders (`/freeze/approve`)** | Blocked (`403`) | Blocked (`403`) | **Allowed** (unlocks Agents 6–7) |
| **Extend Hold (+90d) or Attach Legal Direction** | Blocked (`403`) | Blocked (`403`) | **Allowed** |
| **Sign A4 PDFs with PKCS#7 (`/reports/sign`)** | Blocked (`403`) | Blocked (`403`) | **Allowed** |
| **Download Signed Unmasked PDF (`/reports/signed/{no}`)** | Blocked (`403`) | **Allowed** | **Allowed** |
| **Verify SHA-256 Chain (`/audit/verify`) & Tamper UI Toggle** | Allowed | Allowed | Allowed |

**Key takeaway:** PII redaction happens **on the server** before JSON or PDF bytes leave FastAPI, so simply modifying browser CSS cannot expose victim names to a `viewer`.

---

## 8. Implementation Status: Built vs. Partial vs. Planned

| Capability | Status | Proof File / Notes |
|---|---|---|
| CSV & PDF Statement Ingestion + Regex Complaint Extractor | **Built** | [`ingestion/parsers.py`](../backend/kautilya/ingestion/parsers.py), [`extractor.py`](../backend/kautilya/ingestion/extractor.py), `test_ingestion_pdf.py` |
| Money Conservation Audit (`V_out == Offramp + Held`) | **Built** | [`ingestion/validator.py`](../backend/kautilya/ingestion/validator.py), `test_conservation.py` |
| 10 Fraud Typology Generators + 11 UI Presets + Camouflage | **Built** | [`datagen/`](../backend/kautilya/datagen), [`ingestion_routes.py`](../backend/kautilya/api/ingestion_routes.py) |
| Behavioural Features, Rules, Logistic Core, XGBoost + IF + SHAP | **Built** (Live default uses LR-only) | [`scoring/`](../backend/kautilya/scoring), [`features/behaviour.py`](../backend/kautilya/features/behaviour.py) |
| Graph Analytics, Fund Trail Replay, Network Timeline | **Built** | [`graph/`](../backend/kautilya/graph), `Replay`, `NetworkTimelinePanel.tsx` |
| Freeze Priority Queue, What-If Delay Simulator, Hold Deadlines | **Built** (`Hold days` marked `VERIFY`) | [`recovery/freeze_list.py`](../backend/kautilya/recovery/freeze_list.py), [`deadlines.py`](../backend/kautilya/recovery/deadlines.py) |
| Victim Refund Attribution (Exact `Fraction`, Traced vs. Loss) | **Built** | [`recovery/attribution.py`](../backend/kautilya/recovery/attribution.py), `VictimRefundsPanel.tsx` |
| Crypto Watchlist & Draft STR Preview | **Built** (`4` synthetic VASPs) | [`crypto/matcher.py`](../backend/kautilya/crypto/matcher.py), [`watchlist.json`](../backend/kautilya/crypto/watchlist.json) |
| 7-Agent Supervisor Gate, Server RBAC & PII Masking | **Built** (Session-bound roles) | [`agents/supervisor.py`](../backend/kautilya/agents/supervisor.py), [`api/roles.py`](../backend/kautilya/api/roles.py), `test_auth.py` |
| Offline Two-Step TOTP Auth, CSRF Cookies & CLI User Admin | **Built** (SQLite + Argon2 + Fernet + PyJWT) | [`auth/`](../backend/kautilya/auth), [`api/auth_routes.py`](../backend/kautilya/api/auth_routes.py), `test_auth.py`, `smoke.spec.ts` |
| Offline A4 ReportLab PDFs + pyHanko PKCS#7 Signing & Verify | **Built** (`1` pre-existing pdfplumber test failing) | [`reports/`](../backend/kautilya/reports), `test_reports.py` |
| SHA-256 Audit Hash Chain & Merkle Tree + CLI Verifier | **Built** | [`evidence/`](../backend/kautilya/evidence), `backend/scripts/verify_bundle.py` |
| Offline Legal RAG (`TfidfVectorizer`) & Copilot (5 intents) | **Built** | [`legal_rag/rag.py`](../backend/kautilya/legal_rag/rag.py), [`copilot/query_engine.py`](../backend/kautilya/copilot/query_engine.py) |
| Docker Compose Stack & GitHub Actions Backend CI | **Built** | [`docker-compose.yml`](../docker-compose.yml), [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) |
| Federated Cross-Bank Sim & GNN Comparison | **Partial** (Research / CLI only, no UI or Diff-Privacy noise) | [`federated/`](../backend/kautilya/federated), `test_block_d.py` |
| Auto-Retrain Drift Pipeline | **Partial** (CLI script only) | [`scoring/retrain.py`](../backend/kautilya/scoring/retrain.py), `backend/scripts/retrain.py` |
| Persistent Case Database (PostgreSQL / SQLite case storage) | **Planned** (auth persists in SQLite; `_cases` still in RAM) | Comment in [`api/main.py`](../backend/kautilya/api/main.py) |
| Local Ollama / Mistral Narrative Drafting | **Planned** (`OllamaDrafter` raises `NotConfigured`) | [`llm/base.py`](../backend/kautilya/llm/base.py), [`drafting/llm_client.py`](../backend/kautilya/drafting/llm_client.py) |
| Real Bank CBS / I4C / NPCI API Integration & Live Blockchain Trace | **Planned** (explicitly outside offline hackathon scope) | [`docs/CLAIMS_VS_BUILT.md`](../docs/CLAIMS_VS_BUILT.md) |
| DPDP Section 8(7) Automated Erasure & eMudhra/CCA Signing Certs | **Planned** (`VERIFY WITH A LEGAL SOURCE`) | [`docs/DPDP_DESIGN_NOTE.md`](../docs/DPDP_DESIGN_NOTE.md), [`reports/setup_cert.py`](../backend/kautilya/reports/setup_cert.py) |

**Key takeaway:** Every core security, forensics, scoring, graph, freeze, attribution, crypto watchlist, audit chain, and signed A4 PDF feature runs offline today (`auth` persists in SQLite); database persistence for loaded cases, live LLMs, and bank/blockchain APIs remain **Planned**.

---

## 9. Limitations & Honest Caveats

- **In-Memory Case & Audit Storage:** Operator users, lockouts, and active sessions persist in `auth_data/kautilya_auth.sqlite3`, whereas loaded cases (`_cases`), signed PDFs (`_signed_reports`), and the audit hash chain (`audit_log`) remain in FastAPI RAM (`main.py`). Stopping or restarting the backend clears active cases and log blocks unless PDFs were downloaded first.
- **Standalone Local Auth Store & Clock Requirement:** Offline TOTP 2FA validates strictly against a local SQLite database (`auth/cli.py`) rather than an institutional LDAP/SAML/police SSO directory (`Planned`), and requires host computer and authenticator clocks to match within `±30 seconds`.
- **No OCR for Scanned Images:** `pdfplumber` reads selectable digital PDFs cleanly but cannot extract text from photographed or scanned-as-image passbooks.
- **Synthetic Watchlist & Entity Directory:** The 4 VASP entries (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`) and 13 Golden Hour bank names (`Deccan Union Bank`, `Pragati Small Finance Bank`, `Kaveri Co-operative Bank`, `Bharat Nagarik Bank`) are fictional; only exact ID matches fire (`account_id`), not fuzzy VPA/address matching.
- **Legal Caveats Requiring Verification (`VERIFY WITH A LEGAL SOURCE`):**
  1. **DPDP Act, 2023 §7(c)/(f) Law-Enforcement Exemption:** Assumes state fraud tracing qualifies; exact exemption scope and retention alignment with **PMLA 5-year** recordkeeping must be vetted (`VERIFY WITH A LEGAL SOURCE`).
  2. **DPDP §12 & §8(7) Erasure vs. Immutable Audit Chain:** Storing zero PII or salted hashes vs. erasing linked log payloads needs legal review (`VERIFY WITH A LEGAL SOURCE`).
  3. **Statute Text Accuracy (`data/legal/*.txt`):** Files contain author-written summaries of **BNSS 2023 (§106 & §94)**, **BNS 2023**, **PMLA 2002**, **IT Act 2000**, and **FIU-IND circulars**—not verified official Gazette publications (`VERIFY WITH A LEGAL SOURCE`).
  4. **90-Day Hold Window & 15-Day SHO Notice:** Coded hold timers (`HOLD_DAYS = 90`) reflect workflow modeling (`deadlines.py`) and require verification against operative RBI/MHA/BNSS rules (`VERIFY WITH A LEGAL SOURCE`).
  5. **Refund Priority & Pro-Rata Splits:** Traced pro-rata is mathematically conserved (`Fraction`), not a binding judicial distribution rule without a magistrate order (`VERIFY WITH A LEGAL SOURCE`).
  6. **Self-Signed PKCS#7 Certificate:** `setup_cert.py` signs with a self-signed demo key, NOT a Controller of Certifying Authorities (CCA) / eSign trusted Indian certificate under IT Act 2000 (`VERIFY WITH A LEGAL SOURCE`).

**Key takeaway:** Kautilya is a complete, rigorous forensic prototype and hackathon system—never present it as carrying live bank API access, CCA-accredited DSC legal validity, or live police SSO.

---

## 10. Plain-English Glossary

| Term | Plain One-Sentence Meaning |
|---|---|
| **Mule Account (`A1–A4`)** | A bank account (often rented, tricked, or opened with minimal ID) used by fraudsters to quickly pass stolen money onward. |
| **Shell Company (`CO_X`, `CO_Y`)** | A business account with little real commercial activity used to layer and disguise large scam transfers as business payments. |
| **Collector Node (`Z`)** | The central funnel account where money from many mules and shells merges before being cashed out. |
| **Off-Ramp (`OFFRAMP`)** | An account or gateway—often a crypto exchange or P2P desk—where bank rupees leave the regulated banking system. |
| **Pass-Through Ratio (`ptr`)** | The percentage of incoming money an account immediately sends back out (`outflow ÷ inflow`); mules run near `90–100%`. |
| **Dwell Time & Speed** | How many minutes money rests in an account before at least half of it moves again; faster turnarounds raise the fraud speed score. |
| **Conservation Check** | The sanity check verifying that every stolen rupee equals the sum of what escaped to off-ramps plus what is still sitting in bank accounts. |
| **Hold / Debit Freeze** | A bank restriction blocking outgoing withdrawals from an account while leaving incoming funds intact during investigation. |
| **Traced Pro-Rata vs. Loss Pro-Rata** | Splitting leftover money strictly along where each victim's exact rupee trail ended (`Traced`), versus splitting purely by how much each victim originally lost (`Loss`). |
| **SHAP Explanation** | A math breakdown showing exactly which clue (`ptr`, `speed`, `fan-in`) raised or lowered an account's machine-learning score. |
| **Hash Chain & Merkle Root** | Tamper-proof digital fingerprints linking every investigative action and evidence file so any secret edit breaks verification instantly. |
| **PKCS#7 / pyHanko Signature** | A cryptographic seal embedded directly inside a PDF file proving who approved it and that not a single character was changed afterward. |

---

## 11. Jury & Officer FAQ (15 Questions)

1. **Q: Does Kautilya use ChatGPT or an external cloud LLM?**
   No. Zero cloud or local LLM runs during scoring or reporting. Copilot queries use safe regex/template routing (`copilot/query_engine.py`), Legal RAG uses offline `TfidfVectorizer`, and `OllamaDrafter` is an unconfigured stub guarded by `OutputValidator` (`llm/base.py`).
2. **Q: Can an AI accidentally freeze an innocent person's bank account?**
   No. Execution halts unconditionally inside `RecoveryAgent` at status `AWAITING_APPROVAL`. Only an authenticated `supervisor` can unlock legal notices, approve freezes, or digitally sign PDF requisitions.
3. **Q: Why does collector `Z` rank 3rd in the live freeze queue (`CO_Y`, `CO_X`, `Z`) instead of 1st?**
   Because live `/cases/demo/load` uses LR-only scoring (`use_ml=False`), giving `Z` a risk score of `48.41` (`₹4,50,000 × 48.41 / 100 = 217,831.90`), behind `CO_Y` (`317,255.56`) and `CO_X` (`242,168.45`). Enabling `use_ml=True` raises `Z`'s score because XGBoost captures slow collectors better.
4. **Q: How do you guarantee refund math never creates or loses ₹1?**
   `attribute_victim_funds()` computes every split with Python exact rational `fractions.Fraction` and converts to integer rupees via largest-remainder rounding (`largest_remainder_round`), mathematically enforcing `sum(shares) == ₹13,00,000`.
5. **Q: What happens when you benchmark against realistic honest businesses (e.g., busy aggregators/landlords)?**
   Pure rule thresholds fail badly (`84.25%` FPR). Logistic Core cuts FPR to `2.92%`, and Hybrid ML Blend cuts hard-negative FPR to **`0.00%`** in our 5-seed benchmark (`0` false alarms out of `343` non-fraud accounts, `0.10%` overall FPR across `data/synthetic`).
6. **Q: Wait—if Hybrid ML is better on Golden Hour and hard negatives, why does live API run `use_ml=False`?**
   `main.py:275` calls `run_case(..., use_ml=False)` as a fast, deterministic default so every explanation maps cleanly to 4 logistic weights—plus our benchmark found `xgboost_model.joblib` was not yet trained on the newer `upi_typologies.py` classes (dropping `upi_collect` recall to `80%`).
7. **Q: How does Kautilya prove PDFs haven't been photoshopped or backdated?**
   Drafts carry a QR seal encoding `case_id`, `report_number`, and SHA-256 `content_hash`, while approved reports receive a real **pyHanko RSA-2048 PKCS#7** PDF byte signature verifiable offline at `/reports/verify`.
8. **Q: Why did you build a separate backend PDF system instead of browser printing?**
   Browser `window.print()` captured dark glass panels, navigation bars, cut-off pages, and blank margins. Backend ReportLab generates crisp A4 black-on-white documents with repeating `"Page X of Y"`, `NOSPLIT` table rows, `DejaVuSans` rupee (`₹`) glyphs, and `Asia/Kolkata` IST timestamps.
9. **Q: Why did timestamps previously show wrong times, and how was it fixed?**
   UTC timestamps were previously stamped with an `"IST"` string without timezone conversion; `format_ist_timestamp()` (`reports/formatting.py`) now converts explicitly using `ZoneInfo("Asia/Kolkata")` and is verified by `test_ist_timestamp_and_qr_payload_content`.
10. **Q: How does an officer know whether legal citations like BNSS §106 or the 90-day hold timer are reliable?**
    Every report carries the header `Draft request prepared with KAUTILYA` (never impersonating RBI or CERT-In), legal texts in `data/legal/` are disclosed as summaries, and every uncertain legal item is flagged `VERIFY WITH A LEGAL SOURCE` for officer/prosecutor verification.
11. **Q: How does RBAC stop a Viewer from spoofing a Supervisor role or inspecting full names via API or Downloads?**
    All trust in client headers (`X-Kautilya-Role`) has been removed (`roles.py`). Every request requires an authenticated `HttpOnly`, `SameSite=Strict` session cookie plus double-submit CSRF validation on mutating routes (`POST /auth/login` -> 6-digit TOTP -> `kautilya_session`), assigning role solely from the server DB. For `viewer`, FastAPI enforces server-side masking (`****5527`, `R. K. Y.`) across API JSON responses and generated draft PDFs, disables copy UI controls, and returns HTTP `403` on freeze approvals, hold extensions, signing, and signed-PDF downloads (`test_auth.py`).
12. **Q: What happens when bank statements contain corrupted rows or informal FIR complaints?**
    `parse_statement_pdf()` and CSV parsers record failing lines into `parse_errors` while keeping valid transfers intact; `extract_from_complaint()` flags uncertain dates/amounts (`flagged_for_human=True`) for officer review.
13. **Q: Can fraudsters fool the system by slowing transfers down or splitting payments ("camouflage")?**
    Tested in `camouflage.py` (`clean`, `slow`, `irregular`, `mixed`) on layering rings: ML Blend maintained **100% Precision and 100% Recall (`32 TP, 0 FN`)** across 5 seeds. However, multi-hop sub-50% outbound splits (`upi_mule_churn`) drop LR recall to `78.26%` because `dwell` becomes `None`.
14. **Q: What happens in Federated Learning without Differential Privacy?**
   `federated/simulation.py` proves FedAvg shares learned fraud signal across 3 bank silos without pooling raw transaction CSVs, but we honestly disclose it uses **un-noised weights** (`No DP epsilon/delta guarantee yet`).
15. **Q: Can this run inside an air-gapped cyber cell lab with no internet?**
    Yes. Every Python library, font (`DejaVuSans.ttf`), QR generator, TF-IDF legal corpus, signing key generator, and React Vite bundle runs cleanly on `localhost` with zero external network calls or CDNs.

---

## 12. Corrections Found (Docs vs. Actual Code)

Auditing project documentation and earlier snapshots against the live code, data, and runtime verification surfaced **12 factual discrepancies**:

| Area | Claim in Earlier Docs / UI Mocks | Actual Code / Live Run Truth | Source Location |
|---|---|---|---|
| **1. Test Counts** | `README.md` / `STATUS.md`: `243` backend tests (`27` files), `44` or `31` Vitest tests (`demo.sh`: `116`); earlier draft noted `260`/`49`/`2` fails | **`263` backend pytest tests** across `26` files (`262 passed, 1 pre-existing failure` in `test_reports.py`), **`50` frontend Vitest tests** across `12` files (`50 passed`), **`1` Playwright E2E spec (`1 passed`)** | [`backend/tests/`](../backend/tests), [`frontend/src/__tests__/`](../frontend/src/__tests__), [`smoke.spec.ts`](../frontend/e2e/smoke.spec.ts) |
| **2. Blend Weights (Shipped vs. Tuned vs. Default)** | `STATUS.md`: `α=0.3333, β=0.6667, γ=0.0000`; `CLAIMS_VS_BUILT.md`: `γ → 0.0` | `config.py` / `models/metadata.json` ship **`0.25, 0.55, 0.20`** (`pipeline.py` fallback `0.30, 0.50, 0.20`); 5-seed validation in `evaluation/metrics.json` actually tuned **`γ = 0.55 to 0.70`**; and live `/cases/demo/load` passes **`use_ml=False` (100% LR)**! | [`config.py:39`](../backend/kautilya/config.py), [`metrics.json`](../backend/evaluation/metrics.json), [`main.py:275`](../backend/kautilya/api/main.py) |
| **3. Freeze-Priority Order & `Z`'s Risk Score** | `README.md` & mock UI test: `Z` has risk `94.0` (`priority 4,23,000`) and order **`Z, CO_Y, CO_X, A1, A3, A4`** | Live backend (`use_ml=False`, `priority = balance × risk / 100`) ranks **`CO_Y (317,255.56) -> CO_X (242,168.45) -> Z (217,831.90, risk 48.41 MEDIUM) -> A1 -> A3 -> A4`** | [`freeze_list.py`](../backend/kautilya/recovery/freeze_list.py), live `/cases/{id}/freeze-list` |
| **4. What-If 6-Hour Delay Leak** | `README.md`: implies `6.0 hours` shows partial leakage | Because `T01=10:05` and `T14=16:30` (`385 min = 6.42 h`), `what_if(6.0h)` returns **`₹31,00,000`**; the drop to **`₹13,00,000`** happens at **`delay_hours >= 6.42` (`6.5h`)** | [`freeze_list.py`](../backend/kautilya/recovery/freeze_list.py), live `/cases/{id}/what-if` |
| **5. Node & Edge Count** | `13 nodes, 14 edges` (plus one earlier report listed `6` high-risk accounts + `Z` inconsistently) | Confirmed **`13 nodes, 14 edges`** (`5` victims, `4` mules, `2` companies, `1` collector `Z`, `1` `OFFRAMP`). Under `use_ml=False`, **`6` accounts score HIGH (`A1–A4`, `CO_X`, `CO_Y`)**, `Z` scores `MEDIUM` (`48.41`) | [`accounts.csv`](../data/sample/accounts.csv), [`transactions.csv`](../data/sample/transactions.csv) |
| **6. Agent Execution Order** | `README.md` diagram places `Legal (5) -> Recovery (6) -> Report (7) -> Gate` | Actual `Supervisor` runs `Triage (1) -> Tracer (2) -> Analyst (3) -> EntityResolver (4) -> Recovery (5) -> GATE -> Legal (6) -> Report (7)` | [`agents/supervisor.py:56–74`](../backend/kautilya/agents/supervisor.py) |
| **7. LLM Usage ("AI Copilot")** | Project titles/commented Ollama compose service imply live AI LLM generation | **Zero LLMs used at runtime:** `OllamaDrafter` raises `NotConfigured`, `drafting/llm_client.py` is 1 comment line, Copilot uses regex intents, Legal RAG uses `TfidfVectorizer` | [`llm/base.py`](../backend/kautilya/llm/base.py), [`copilot/query_engine.py`](../backend/kautilya/copilot/query_engine.py) |
| **8. Copilot Allowed Intents** | Earlier draft described `"collector, account explanation, freeze priority, recovery summary, crypto off-ramps"` & `Why was A1 flagged?` | Actual `copilot/query_engine.py` allows **only 5 graph intents**: `senders_to_node`, `accounts_connected_to`, `shared_directors`, `shared_devices`, `top_collectors` | [`copilot/query_engine.py:39–70`](../backend/kautilya/copilot/query_engine.py) |
| **9. Screens, Law Citations, & Watchlist Names** | Older docs cite `11` screens, `Section 91 CrPC`, and real exchanges (`Binance`, `WazirX`, `ZebPay`) | Repo now has **`12` screens** (adds Victim Refunds), **`BNSS 2023 (§106 & §94)`** wording, and strictly **fictional VASPs** (`CoinHaven`, `Vortexa`, `IndusSwap`, `RupeeLedger`) | [`useCaseData.ts:56–68`](../frontend/src/hooks/useCaseData.ts), [`watchlist.json`](../backend/kautilya/crypto/watchlist.json) |
| **10. Auth & Exact API Routes** | Earlier docs/draft cited `X-Kautilya-Role` header, `KAUTILYA-2026` passkey, `/cases/{id}/freeze/approve`, `/crypto-watchlist`, `/legal-rag`, `/audit/tamper` | Replaced with **offline TOTP 2FA + `HttpOnly` cookie + CSRF (`auth_routes.py`, `roles.py`)**. Live routes are **`POST /freeze/approve`**, **`GET /cases/{id}/crypto`**, **`GET /cases/{id}/legal`**, **`GET /cases/{id}/evidence`**; tamper demo is frontend-only UI state | [`auth_routes.py`](../backend/kautilya/api/auth_routes.py), [`roles.py`](../backend/kautilya/api/roles.py), [`main.py`](../backend/kautilya/api/main.py) |
| **11. Recoverable Balance Benchmark Error** | `README.md` & `STATUS.md`: report `0.00%` balance error | Actual [`evaluation/metrics.json:419–441`](../backend/evaluation/metrics.json) shows **`177.66%–273.19%` error** on `case_layering_002/007/008` due to `evaluate.py` comparing mule-only vs all-account freeze sums | [`evaluation/evaluate.py:251–262`](../backend/kautilya/evaluation/evaluate.py) |
| **12. Broken Eval Command & Missing Ruff/CI Scope** | `Makefile`, `demo.sh`, `demo.ps1` run `python -m evaluation.evaluate`; `ci.yml` mentions global lint | `python -m evaluation.evaluate` fails from `backend/`; working invocation is **`python -m kautilya.evaluation.evaluate`**. `.github/workflows/ci.yml` covers backend lint + pytest only, not Vitest/Playwright | [`Makefile`](../Makefile), [`scripts/demo.sh`](../scripts/demo.sh), [`scripts/demo.ps1`](../scripts/demo.ps1) |

**Key takeaway:** Every headline number and API route in this document was re-verified directly against live code, files, and tests—superseding earlier documentation drafts where they drifted.

---

## 13. How to Run Kautilya & Reproduce Metrics

### 1. First-Time Setup, Signing Key, Auth Keys & Operator Creation

```powershell
# Backend dependencies (from repo root)
cd backend
pip install -r requirements.txt

# Generate local self-signed PKCS#12 demo certificate (required to sign PDFs)
python -m kautilya.reports.setup_cert

# Initialize external TOTP encryption & JWT signing keys (stored outside git in auth_data/)
python -m kautilya.auth.cli init-keys

# Create local operators cleanly with strong passwords (no public sign-up, no default passwords)
python -m kautilya.auth.cli create-user --username sp_verma --role supervisor --display-name "SP. Arjun Verma" --badge-id "SUP-IN-01"
python -m kautilya.auth.cli create-user --username insp_nair --role investigator --display-name "Insp. Priya Nair" --badge-id "INV-CYB-14"
python -m kautilya.auth.cli create-user --username audit_desk --role viewer --display-name "Observer Audit Desk" --badge-id "AUD-EXT-09"

# Admin recovery commands if an authenticator is lost or 5-attempt lockout occurs:
python -m kautilya.auth.cli reset-totp --username insp_nair
python -m kautilya.auth.cli unlock-user --username insp_nair

# Frontend dependencies
cd ..\frontend
npm install
```

> **Clock Accuracy Required for Offline TOTP:** TOTP 6-digit codes accept **±1 time step (±30 seconds)** of clock drift (`TOTP_VALID_WINDOW = 1`). Ensure both the server/computer clock and authenticator phone clock are accurate (e.g., via local NTP) before enrolling or logging in.  
> **Optional External Key Env Vars:** `KAUTILYA_TOTP_KEY`, `KAUTILYA_JWT_SECRET`, `KAUTILYA_AUTH_DB`, and `KAUTILYA_COOKIE_SECURE=1` (when terminating TLS/HTTPS).

### 2. Run the Application Locally (Two Terminals)

```powershell
# Terminal 1 — FastAPI Backend (port 8000)
cd backend
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — React + Vite Frontend (port 5173)
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`, sign in with your CLI-created username and password, scan the one-time QR code into an offline authenticator app (first login only), enter the 6-digit code, and load **Operation Golden Hour**.

*(Optional alternate Streamlit demo UI: `cd backend && streamlit run ../streamlit_fallback/app.py`; or containerized stack: `docker compose up --build`.)*

### 3. Run Tests & Reproduce Headline Benchmarks

```powershell
# Backend unit & API suite (263 tests across 26 files; 262 passed, 1 pre-existing test_reports.py failure)
cd backend
python -m pytest -q

# Reproduce 5-seed evaluation benchmark (use full kautilya.evaluation.evaluate module path)
python -m kautilya.evaluation.evaluate

# Frontend Vitest suite (50 tests across 12 files) & production build
cd ..\frontend
npx vitest run --reporter=basic
npm run build

# End-to-end Playwright smoke check (with backend + frontend running; provisions CLI user + completes QR/TOTP enrolment)
npx playwright test --reporter=list
```

---

## 14. Screenshot & Visual Asset Status

All UI and PDF screenshots have been captured from the live KAUTILYA stack (`1440×900` headless Chrome) and stored inside [`docs/screenshots/`](screenshots/):

- **Header Banner (`docs/assets/`):** `docs/assets/kautilya-header.png`
- **Captured Screens (`docs/screenshots/`):**
  - `docs/screenshots/00-hero-page.png` — HeroPage landing screen (`Dashboard`)
  - `docs/screenshots/01-hero-and-login.png` — Two-step Seal Press LoginPage (username + password, zero role picker)
  - `docs/screenshots/01b-totp-enrolment.png` — First-time Offline Authenticator QR & Base32 Setup Key
  - `docs/screenshots/02-ingestion-studio.png` — Screen 1: Cases & Intake (11 Presets uniform grid, FilterPopover, ImportTile & Demo Tools)
  - `docs/screenshots/03-alert-queue-inspector.png` — Screen 2: Ranked Alert Queue & Plain-English XAI Spotlight
  - `docs/screenshots/04-money-flow-graph.png` — Screen 3: 13-Node Cytoscape Money-Flow Graph
  - `docs/screenshots/14-geo-flow-map.png` — Screen 4: Offline India Inter-State & Global Exit Geo-Flow Map
  - `docs/screenshots/15-kautilya-nexus.png` — Screen 5: Kautilya Nexus Multi-State Federated Correlation
  - `docs/screenshots/05-fund-trail-replay.png` — Screen 6: Hop-by-Hop Chronological Fund-Trail Replay
  - `docs/screenshots/06-freeze-and-what-if.png` — Screen 7: Freeze Queue, Maker-Checker Governance & What-If Simulator
  - `docs/screenshots/07-victim-refunds.png` — Screen 8: 3-Column Victim Refunds (`Traced` vs `Loss`)
  - `docs/screenshots/08-agents-pipeline.png` — Screen 9: 7-Agent Trace & Supervisor Approval Gate
  - `docs/screenshots/09-evidence-audit.png` — Screen 10: SHA-256 Audit Hash Chain & Merkle Root
  - `docs/screenshots/10-crypto-watchlist.png` — Screen 11: Crypto Watchlist (`CoinHaven`) & Draft STR
  - `docs/screenshots/11-copilot-and-legal-rag.png` — Screen 12: Deterministic 5-Intent Graph Copilot
  - `docs/screenshots/11b-legal-rag.png` — Screen 13: Offline TF-IDF Legal RAG
  - `docs/screenshots/12-network-timeline.png` — Screen 14: Network Timeline & Centrality
  - `docs/screenshots/13-a4-signed-pdf-sample.png` — Freeze Request Letter & Nodal Dispatch Modal (A4 PDF + QR + pyHanko)
