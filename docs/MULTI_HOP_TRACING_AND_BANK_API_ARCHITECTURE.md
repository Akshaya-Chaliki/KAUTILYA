# Multi-Hop Money-Trail Acquisition & Bank API Architecture

> **Purpose:** Explains (1) how cyber-crime investigators obtain Hop 2+ transactions, shell-company metadata, and collector details when a victim only submits their Hop 1 receipt, (2) how **Kautilya** processes those records today, and (3) how automatic bank-ledger fetching works in India using **RBI Account Aggregator (AA)**, **I4C CFCFRMS / Bank Nodal APIs**, and **MCA21** without sacrificing offline forensic integrity.

---

## 1. The Core Investigative Problem: Victim Only Sees Hop 1

When a scam victim (`V1`) files a complaint or uploads their bank statement:
- They **only** possess **Hop 1** (`Victim V1 → Mule A1`, UTR reference, amount, timestamp).
- Because banking ledgers are private per bank and account, **neither the victim nor an offline forensic tool can see where `A1` sent the money 35 minutes later (`A1 → CO_X → Collector Z → OFFRAMP`).**

Therefore, tracing downstream mule hops and shell companies happens in an **iterative legal-technical "follow-the-ledger" loop**.

---

## 2. How Police & Kautilya Uncover Hop 2+ and Shell Entities Today

```mermaid
flowchart LR
    S1["Step 1: Victim FIR / PDF<br/>Only shows Hop 1:<br/>Victim → Mule A1"] --> S2["Step 2: BNSS §94 Order<br/>Police compel A1's statement<br/>& KYC from Bank 1"]
    S2 --> S3["Step 3: Bank 1 Replies<br/>Reveals Hop 2 (A1 → CO_X)<br/>+ Phone / IP / Device ID"]
    S3 --> S4["Step 4: Repeat on Bank 2 + MCA<br/>Reveals CO_X → Collector Z → OFFRAMP<br/>+ Directors & Incorporation Date"]
    S4 --> S5["Step 5: Ingest into Kautilya<br/>Graph + Entity Resolution + Shell Flags<br/>trace all nodes & held ₹"]
```

### Step-by-Step Operational Workflow

1. **Stage 1 — Start from Victim Hop 1 (`IngestionStudio` + `Legal RAG`):**
   - Victim uploads bank statement CSV/PDF or English FIR narrative.
   - `backend/kautilya/ingestion/extractor.py` parses account IDs, VPAs, phone numbers, channels, and amounts from FIR text, while `backend/kautilya/api/ingestion_routes.py` (`_infer_account_types` with `auto_generate_accounts=True`) infers initial source/mule roles even if `accounts.csv` is not supplied yet.
   - Using Kautilya's **Legal RAG** (`data/legal/bnss_2023.txt`) and priority freeze output, the investigator identifies Bank 1's nodal officer holding `A1` and issues a statutory written order under **BNSS 2023 §94** (*Summons / written order to produce document or other thing*) alongside an emergency debit-freeze/lien notice.

2. **Stage 2 — Bank 1 Supplies Mule `A1`'s Statement & KYC (Exposes Hop 2):**
   - Compelled under **BNSS §94** and **PMLA** KYC retention mandates, Bank 1 produces:
     - **`A1`'s ledger (CSV/PDF):** Exposes outgoing transfers `A1 → Shell Firm CO_X` and `CO_Y` (**Hop 2**).
     - **KYC & Digital Footprint:** Registered `phone`, `device_id`, login `ip`, and linked `vpa`.

3. **Stage 3 — Repeat BNSS §94 on `CO_X` / `CO_Y` + Query Corporate Registry (MCA):**
   - Police issue the next **BNSS §94** order to `CO_X`/`CO_Y`'s bank (revealing `CO_X → Collector Z` and `CO_X → OFFRAMP`) and query **MCA / ROC** corporate filings for `director`, registered `address`, `incorporation_date`, and `declared_turnover`.
   - When transfers terminate at a virtual asset provider (`OFFRAMP`), FIU-IND / PMLA notices target the VASP exchange KYC & destination wallet.

4. **Stage 4 — Kautilya Automatically Links Hidden Syndicates & Shell Vehicles:**
   Once the expanded transaction CSV/PDF and account attributes are uploaded into Kautilya (`Cases & Intake → Import Case Data`), three core modules connect the dots:
   - **Graph Builder & Centrality (`graph/builder.py`, `graph/analysis.py`):** Reconstructs multi-hop paths `V1–V5 → A1–A4 → CO_X/CO_Y → Z → OFFRAMP` and isolates collector `Z` via PageRank/betweenness.
   - **Entity Resolution (`entities/resolution.py`):** Clusters seemingly independent accounts sharing exact **`phone`**, **`device_id`**, or **`ip`**, or exact/fuzzy (`≥ 0.85` sequence similarity) **`director`** names or registered **`address`** values.
   - **Shell Company Detector (`entities/shell_company.py`):** Flags corporate layering vehicles across 4 checks:
     1. **Recent incorporation** (`< 90` days prior to transaction activity)
     2. **Shared director** across multiple entities
     3. **Shared registered address** across multiple entities
     4. **Turnover mismatch** (actual inflow vastly above `declared_turnover`) and high pass-through ratio (`PTR ≥ 0.90`).
   - **Cross-Victim / Multi-State Federation (`Kautilya Nexus` — `nexus/linker.py`):** Even if Victim 1 only reported `V1 → A1` in Telangana and Victim 2 only reported `V2 → A2` in Karnataka, Kautilya Nexus matches **salted SHA-256 hashes** of `phone`, `device_id`, `vpa`, and `sim_id` across separate FIRs without exchanging raw PII.

---

## 3. Automatic Bank API Integration Architecture (How Real Fetching Works)

### Critical Banking Accuracy Note (Avoid the "RBI API" Misconception)

> **Important for Judges & Stakeholders:** The **Reserve Bank of India (RBI)** is the regulator — RBI itself does **not** operate a central API holding or serving individual retail bank-to-bank ledgers.

Instead, India uses **three distinct statutory/technical rails** depending on which hop is being fetched:

| Trace Stage | Target Account | Correct Indian API / Rail | Why This Rail Applies |
| :--- | :--- | :--- | :--- |
| **Hop 1 (`Victim → Mule A1`)** | Victim's own bank account | **RBI-Regulated Account Aggregator (AA / ReBIT Framework)** | **Consent-based:** The victim gives 1-click OTP consent at the cyber desk or NCRP portal, pulling verified transaction JSON in seconds without scanning PDFs. |
| **Hop 2+ (`Mule → Shell → Collector → Off-Ramp`)** | Suspect mules, shell companies, collector hubs | **I4C CFCFRMS (NCRP 1930) + Bank Nodal / NPCI Switch API + BNSS §94** *(and FIU-IND FINnet for crypto VASPs)* | **Non-consensual:** Scammers will *never* approve an Account Aggregator consent prompt. Hop 2+ requires **legal compulsion (`BNSS §94`)** routed via I4C's CFCFRMS / Bank Nodal gateways. |
| **Corporate Enrichment** | Shell entities (`CO_X`, `CO_Y`, `Z`) | **MCA21 / GSTN Registry API** | Automatically fetches `director`, `incorporation_date`, registered `address`, and `declared_turnover` as soon as a company beneficiary appears in Hop 2. |

---

### End-to-End Automated Recursive Trace Pipeline

```mermaid
flowchart TD
    V["1. Victim grants RBI Account Aggregator Consent<br/>(Hop 1 pulled automatically: V1 → A1)"] --> K["Kautilya Ingestion Sync Adapter<br/>Detects unseen target A1"]
    K -->|"Signed FIR + BNSS §94 Token"| N1["2. I4C CFCFRMS / Bank 1 Nodal API<br/>Pulls A1 ledger + KYC (Phone / Device / IP)"]
    N1 -->|"Finds Hop 2: A1 → CO_X, CO_Y"| N2["3. Recursive Bank 2 Nodal + MCA21 Pull<br/>Pulls CO_X ledger + Directors & Inc. Date"]
    N2 -->|"Finds Hop 3: CO_X → Z → OFFRAMP"| E["4. Kautilya Offline Forensic Core<br/>Recomputes Graph, ML Risk, Shell Flags,<br/>Exact Fraction Refunds & Maker-Checker Queue"]
```

### How Recursive Hop Expansion Works (`depth = 1..4`)

1. **Hop 1 Auto-Intake (Consent-Based AA):** Victim approves consent via ReBIT Account Aggregator → adapter extracts `V1 → A1` transaction + UTR.
2. **Authorised Recursive Nodal Pull (Statute-Gated):** Investigator binds an active FIR reference + **BNSS §94** order. The Edge Sync Gateway sends mTLS-signed requests to **CFCFRMS / Bank Nodal APIs** to retrieve `A1`'s outgoing transactions within the Golden-Hour window plus KYC attributes (`phone`, `device_id`, `ip`).
3. **Corporate & VASP Enrichment:** Whenever a destination account is flagged as corporate (`CO_X`, `CO_Y`) or a registered VASP (`OFFRAMP`), the adapter automatically pulls **MCA21** corporate records (to feed `shell_company.py`) and matches VASP identifiers against `crypto/watchlist.json`.
4. **Incremental Re-Evaluation in Offline Core:** Newly fetched transactions append into the case graph and re-run Kautilya's deterministic pipeline (`conservation`, `scoring`, `resolution`, `attribution`, `hash_chain`), refreshing the **Alert Queue**, **Money-Flow Graph**, and **Maker-Checker Freeze Queue** in seconds.

---

## 4. Why Keep Kautilya's Core Offline Behind an Edge Gateway?

Separating **data acquisition** from **forensic analysis** gives the best of both worlds:
- **Edge Sync Adapter (Networked only on Authorized Police Terminals):** Handles Victim AA consent and mTLS **I4C CFCFRMS / Bank Nodal** calls strictly under logged FIR + **BNSS §94** tokens.
- **Kautilya Core Engine (100% Air-Gapped & Deterministic):** All ML risk scoring, SHAP explanations, NetworkX graph math, `fractions.Fraction` refund apportionment, SQLite Maker-Checker state, SHA-256 hash chaining, Merkle tree proofs, and RSA-2048 PKCS#7 PDF signing execute **locally with zero cloud LLMs or external SaaS calls** — preserving DPDP privacy and strict court chain-of-custody.

---

## 5. Current Scope vs. Phase-2 Roadmap (Honest Status)

- **Built & Verified Today:** Kautilya operates **100% offline** with manual/batch ingestion (CSV, `pdfplumber` bank PDFs, FIR narrative regex extraction, and 11 catalog presets). All tracing, entity resolution, shell detection, Maker-Checker governance, SHA-256/Merkle sealing, and PKCS#7 PDF signing work end-to-end offline.
- **Not Yet Implemented (Phase-2 Integration):**
  1. Incremental *"Merge / Append Bank Reply to Open Case"* endpoint & UI control (currently each upload creates a new case snapshot).
  2. Live **RBI Account Aggregator** (Hop 1) and **I4C CFCFRMS / Bank Nodal + MCA21** (Hop 2+) API connectors.

---

## 6. Ready-to-Use Answer for Hackathon Judges

> *"A victim's receipt only shows Hop 1—the transfer into Mule Account A1—because private bank ledgers aren't public. In real operations, Kautilya bridges two Indian rails: **RBI's Account Aggregator framework** with victim consent to fetch Hop 1 automatically, and an **authorized I4C CFCFRMS / BNSS §94 Bank Nodal + MCA21 Gateway** to recursively pull Hop-2+ mule statements, device/IP KYC, and shell director filings. Every pulled ledger then runs inside our 100% offline, deterministic forensic core—connecting shared devices and shell firms, sealing every step in a SHA-256 hash chain, and requiring human Supervisor sign-off before any bank freeze."*
