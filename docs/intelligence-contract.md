# Intelligence Output Contract

This document specifies the **intelligence response schema** that
Kautilya will return to banks once a detection engine is integrated.

> **IMPORTANT:** The intelligence schema defined here is an **output
> contract only**. No detection logic, risk scoring, or alert generation
> exists in the current codebase. All fields in `IntelligenceResponse`
> will be populated by a **future detection engine** — Kautilya does
> NOT fabricate or hard-code risk assessments.

---

## 1. How Kautilya Will Return Intelligence

Once the detection engine is built, the flow will be:

1. Transactions are ingested via `POST /api/v1/transactions` (existing).
2. The detection engine analyzes stored transactions (graph analysis,
   ML models, rule-based scoring).
3. Intelligence results are made available through a future endpoint,
   e.g. `GET /api/v1/intelligence/{alert_id}`, returning the
   `IntelligenceResponse` schema below.
4. Banks poll or receive webhook notifications for new alerts.

```
Bank  ──POST──▶  Kautilya API  ──▶  Database
                                        │
                               Detection Engine (future)
                                        │
Bank  ◀──GET───  Kautilya API  ◀────────┘
                 (IntelligenceResponse)
```

---

## 2. IntelligenceResponse Schema

| Field | Type | Description |
|---|---|---|
| `alert_id` | string | Unique identifier for this alert. |
| `related_transaction_ids` | list[string] | Transaction IDs that contributed to this alert. |
| `risk_score` | Decimal (0–100) | Numeric risk score. 0 = no risk, 100 = highest risk. |
| `risk_level` | enum | `LOW` / `MEDIUM` / `HIGH` / `CRITICAL` |
| `suspicious_indicators` | list[string] | Machine-readable indicator codes (e.g. `RAPID_MOVEMENT`, `STRUCTURING`). |
| `explanations` | list[string] | Human-readable explanations for each indicator. |
| `related_accounts` | list[string] | Account IDs involved in the suspicious pattern. |
| `investigation_required` | boolean | Whether a human investigator should review this alert. |
| `recommended_actions` | list[string] | Suggested next steps for the compliance team. |
| `analyzed_at` | datetime | When the detection engine performed the analysis. |
| `engine_version` | string | Semantic version of the detection engine (e.g. `"1.0.0"`). |

### Example Response

```json
{
  "alert_id": "ALERT-2024-00142",
  "related_transaction_ids": [
    "TXN-20240115-001",
    "TXN-20240115-002",
    "TXN-20240115-003"
  ],
  "risk_score": "85.00",
  "risk_level": "HIGH",
  "suspicious_indicators": [
    "RAPID_MOVEMENT",
    "STRUCTURING",
    "UNUSUAL_DESTINATION"
  ],
  "explanations": [
    "Funds moved through 3 accounts within 15 minutes",
    "Multiple transactions just below reporting threshold",
    "Destination account in high-risk jurisdiction"
  ],
  "related_accounts": [
    "HDFC-ACCT-9001",
    "SBI-ACCT-4502",
    "OFFSHORE-ACCT-7788"
  ],
  "investigation_required": true,
  "recommended_actions": [
    "File Suspicious Transaction Report (STR)",
    "Escalate to AML compliance officer",
    "Request source-of-funds documentation"
  ],
  "analyzed_at": "2024-01-15T15:00:00+00:00",
  "engine_version": "1.0.0"
}
```

---

## 3. Risk Levels

| Level | Score Range | Meaning |
|---|---|---|
| `LOW` | 0 – 25 | Normal activity; no action needed. |
| `MEDIUM` | 26 – 50 | Mildly unusual; monitor closely. |
| `HIGH` | 51 – 75 | Strongly suspicious; investigation recommended. |
| `CRITICAL` | 76 – 100 | Severe risk; immediate escalation required. |

> These thresholds are illustrative. The detection engine will define
> the exact mapping between numeric scores and categorical levels.

---

## 4. Read-Only Operations

The intelligence API will be **entirely read-only** from the bank's
perspective:

- Banks can **retrieve** alerts and intelligence results.
- Banks **cannot modify** risk scores, indicators, or alert status
  through the API.
- Alert lifecycle management (acknowledge, dismiss, escalate) may be
  added in future tasks but will never alter the detection engine's
  original assessment.

---

## 5. Why Kautilya Cannot Directly Freeze Accounts

Kautilya provides **intelligence, not enforcement**:

1. **Separation of concerns** — Kautilya analyzes patterns; the bank's
   core system manages accounts. Mixing the two creates dangerous
   coupling.

2. **Legal authority** — Account freezes require regulatory and legal
   authority specific to each jurisdiction. An external intelligence
   layer has no such authority.

3. **False positive risk** — Even the best detection engines produce
   false positives. An automated freeze on a legitimate account would
   cause financial harm and regulatory liability.

4. **Bank autonomy** — Each bank must retain full control over its
   customer accounts. Kautilya recommends; the bank decides.

5. **Audit trail** — Regulatory frameworks (e.g. PMLA, BSA/AML, EU
   AMLD) require that account restriction decisions be made by
   authorized compliance officers with documented rationale — not by
   an external automated system.

---

## 6. Future Integration Points

| Integration | Description |
|---|---|
| **Webhook notifications** | Push new alerts to banks in near real-time. |
| **Batch reports** | Scheduled intelligence summaries (daily/weekly). |
| **Case management** | Link alerts to investigation workflows. |
| **Feedback loop** | Banks report false positives → detection engine retrains. |
