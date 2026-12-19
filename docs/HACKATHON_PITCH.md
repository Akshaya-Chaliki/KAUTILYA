# KAUTILYA — Hackathon Pitch & Live Demo Guide

> **Positioning:** KAUTILYA is an AI-powered banking investigation assistant that helps investigators analyze suspicious transactions, trace money movement across accounts, connect evidence, and prepare investigation reports—without replacing human judgment or auto-freezing accounts.

## 1. Storyline (Problem-First, 6-Minute Flow)

1. **The Scammer & Layering (0:00–0:45):** A scammer tricks victims into transferring ₹31,00,000 (`V1`–`V5`). Because keeping funds in one account risks an immediate freeze, the proceeds are split across mule accounts (`A1`–`A4`), routed through shell entities (`CO_X`, `CO_Y`), merged into a collector (`Z`), and partially exited (`₹18,00,000` to `OFFRAMP`), leaving `₹13,00,000` in intermediate accounts.
2. **The Investigator's Bottleneck (0:45–1:30):** Investigators receive fragmented CSVs, PDF statements, and complaints. Adding every transfer double-counts the same rupee across hops; tracing manually wastes critical hours while remaining funds can still be withdrawn.
3. **Scale in India — Verified Statistics (1:30–2:15):**
   - **Citizen Cyber Fraud Losses (2024):** **₹22,848 crore** across **19,18,835** financial fraud complaints (MHA / I4C via [PIB PRID 2226441](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2226441), official statistic).
   - **Citizen Cyber Fraud Losses (2025):** **₹22,495 crore** across **24,02,579** financial fraud complaints (MHA / I4C via [PIB PRID 2226441](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2226441), official statistic).
   - **Funds Saved via 1930 / CFCFRMS:** **₹8,189+ crore** across **23.61+ lakh** complaints up to Dec 31, 2025 (MHA / I4C via [PIB PRID 2226441](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2226441), official statistic).
   - **Mule Accounts (Suspect Registry):** **32.08 lakh** Layer-1 mule accounts & **30.48 lakh** suspect identifiers shared, with **₹25,698 crore** in transactions declined up to Jun 30, 2026 (MHA / I4C via [PIB PRID 2287674](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2287674), official statistic).
   - **RBI Bank Fraud Reporting (FY 2024–25, ≥₹1 lakh):** **23,953 cases** involving **₹36,014 crore** (RBI Annual Report 2024–25 via [Business Standard](https://www.business-standard.com/finance/news/bank-fraud-amount-triples-in-fy25-despite-drop-in-number-of-cases-rbi-125052900696_1.html)).
   - **RBI SOP on Suspected Money Mule Accounts (2026):** Draft Amendment Directions & SOP for time-bound temporary debit freezes ([RBI PRID 63587](https://m.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=63587)).
   - **Compliance Cost Inflation:** Global financial crime compliance costs exceed **$206B+** with **98%** of institutions reporting rising costs (LexisNexis Risk Solutions via [FutureCFO](https://futurecfo.net/financial-crime-compliance-costs-rise-in-last-12-months-lexisnexis-report-says/), industry survey).
   - *Note:* Citizen cybercrime losses reported on NCRP reflect victim losses across the banking/payments ecosystem, not direct balance-sheet losses of the RBI.
4. **Introducing KAUTILYA (2:15–2:55):** Intake & validation → Visual graph & transparent scoring → Maker-checker 7-check freeze workflow → Signed evidence & victim restitution.
5. **Live Demo — Operation Golden Hour (2:55–4:45):** See Section 3 below.
6. **Before vs. After & Benchmark Plan (4:45–5:15):** See Section 2 below.
7. **Responsible AI & Trust Architecture (5:15–5:40):** Deterministic SQLite ledger owns financial figures; optional LLM (`Qwen3 4B` / Colab) is read-only and falls back cleanly to ledger/source answers; `pyHanko` signed PDFs + SHA-256 hash chain + Merkle tree.
8. **Closing (5:40–6:00):** Speed without proof fails in court; proof without speed loses the money. KAUTILYA gives investigators both.

---

## 2. Before vs. After Comparison & Controlled Benchmark Proposal

| Dimension | Without KAUTILYA | With KAUTILYA | Defensible Metric (Proposed 10-Case Study) |
|---|---|---|---|
| **Transaction Analysis** | Manual CSV/PDF cross-checking; risk of double-counting layered transfers | Automated duplicate/non-positive checks and money-conservation reconciliation | Time (seconds/minutes) to validate 14–1,000 transfers and separate exited vs. remaining funds |
| **Money Trail Tracing** | Manual hop-by-hop tracking across statements | Cytoscape money-flow graph, chronological replay, and ranked alert queue | Minutes to identify top collector (`Z`) and cite incoming transfers (`T09`, `T12`, `T13`) |
| **Evidence Organization** | Scattered screenshots, emails, and unsigned documents | Hash-chained audit log, Merkle proofs, `.eml` outbox, and signed PDFs | % of discrepancies caught between requested vs. confirmed holds and tampered vs. original bundles |
| **Report & Freeze Prep** | Manual drafting of freeze letters and restitution spreadsheets | 7-check maker-checker approval, narrative review, and `traced` / `loss_pro_rata` tables | Minutes from case load to supervisor-signed freeze packet and victim restitution summary |

---

## 3. Live Demo Sequence (2 Minutes)

Run both servers (`127.0.0.1:8000` backend, `127.0.0.1:5173` frontend) with separate browser profiles for `investigator` and `supervisor`:

1. **Intake (`ingest`):** Load **Operation Golden Hour** (`₹31,00,000` loss, `₹18,00,000` exited to `OFFRAMP`, `₹13,00,000` remaining).
2. **Graph (`graph`):** Select **Account `Z`** (`₹22,50,000` in, `₹18,00,000` out, `₹4,50,000` remaining) and show transparent behavioral risk features.
3. **Copilot (`copilot`):** Run a read-only query/brief, click a source citation, and note the deterministic ledger fallback.
4. **Maker-Checker (`freeze`):** Submit a freeze request as `investigator`, switch to `supervisor`, complete the 7-check review, and approve/sign.
5. **Bank Portal & Restitution (`#bank/<token>` + `refunds`):** Submit a **Partial Hold** in the simulated bank portal, then show `VictimRefundsPanel` recalculating `traced` vs. `loss_pro_rata` shares.
6. **Evidence (`evidence`):** Show hash-chain / Merkle verification and signed bundle export.

---

## 4. Judge Q&A Cheat Sheet

- **Q: How is KAUTILYA different from RBI's MuleHunter.AI or I4C's CFCFRMS?**
  - **A:** MuleHunter.AI and I4C's Suspect Registry detect mule accounts at the ecosystem level. KAUTILYA operates at the **investigator's desk** after a complaint/alert arrives—reconstructing the exact rupee-for-rupee trail, preventing double-counting, enforcing 7-check maker-checker approval before signing freeze letters, and reconciling partial bank holds to victim restitution.
- **Q: What if the AI hallucinates a transaction or falsely freezes an innocent account?**
  - **A:** The LLM never owns financial numbers and cannot freeze accounts. All balances, transfers, and hold states come deterministically from SQLite and typed backend fields, and every freeze request requires an independent supervisor's 7-check sign-off.
- **Q: Does KAUTILYA connect to live bank core-banking APIs?**
  - **A:** Not yet. Bank responses are simulated via `#bank/<token>` for two demo banks and optional Gmail demo dispatch; the signed `.eml`/PDF packet format is designed for future institutional integration.

## 5. Claims to Avoid (Accuracy Guardrails)

- Do **not** claim automatic real-time fraud detection or automatic bank freezing.
- Do **not** attribute citizen-reported NCRP cyber-fraud losses (`₹22,495 crore` in 2025) as direct losses of the RBI.
- Do **not** cite `evaluation/metrics.json` synthetic evaluation numbers as live production accuracy, and do **not** invent unmeasured time-savings percentages.
