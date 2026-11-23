# Kautilya — Architecture Overview

## 1. What Is Kautilya?

Kautilya is a **modular financial crime intelligence layer** that integrates
with existing banking systems. It receives normalized transaction data from
banks, and — once a detection engine is connected — returns risk
intelligence (scores, alerts, recommended actions) back to those banks.

> **Kautilya does NOT replace a bank's core banking system.** It sits
> alongside the bank's existing infrastructure as a read-only analytical
> layer.

---

## 2. High-Level Architecture

```
┌──────────────┐      ┌───────────────────────────────────────────────┐
│   Bank A     │      │                 KAUTILYA                      │
│  (Core CBS)  │─────▶│                                               │
└──────────────┘      │  ┌─────────┐   ┌────────────┐   ┌─────────┐  │
                      │  │ Adapter │──▶│ Canonical  │──▶│   API   │  │
┌──────────────┐      │  │  Layer  │   │  Schema    │   │  Layer  │  │
│   Bank B     │─────▶│  │(future) │   │(Pydantic)  │   │(FastAPI)│  │
│  (Core CBS)  │      │  └─────────┘   └────────────┘   └────┬────┘  │
└──────────────┘      │                                      │        │
                      │                              ┌───────▼──────┐ │
┌──────────────┐      │                              │  PostgreSQL  │ │
│   Bank C     │─────▶│                              │  (Storage)   │ │
│  (Core CBS)  │      │                              └───────┬──────┘ │
└──────────────┘      │                                      │        │
                      │  ┌───────────────────────────────────▼──────┐ │
                      │  │  Detection Engine (FUTURE)               │ │
                      │  │  - Graph analysis                        │ │
                      │  │  - ML models                             │ │
                      │  │  - Rule engine                           │ │
                      │  └───────────────────────────────────┬──────┘ │
                      │                                      │        │
                      │  ┌───────────────────────────────────▼──────┐ │
                      │  │  Intelligence Response                   │ │
                      │  │  (risk_score, risk_level, alerts …)      │ │
                      │  └─────────────────────────────────────────┘ │
                      └───────────────────────────────────────────────┘
```

---

## 3. Design Principles

| Principle | Description |
|---|---|
| **Non-invasive** | Kautilya never modifies bank data, freezes accounts, or issues direct commands to a bank's CBS. |
| **Schema-first** | A canonical Pydantic schema defines the transaction contract. Banks map their formats to it. |
| **Decimal precision** | All monetary values use `Decimal` — never `float` — to avoid rounding errors. |
| **Fail-loud validation** | Invalid data is rejected with clear error messages; nothing is silently discarded. |
| **Modular** | The detection engine, graph analysis, and ML layers are separate concerns plugged in later. |
| **Config from environment** | No hardcoded credentials. All secrets come from environment variables. |

---

## 4. Data Flow

1. **Ingest** — A bank sends a transaction (or batch) to `POST /api/v1/transactions` in Kautilya's canonical JSON format.
2. **Validate** — Pydantic validates every field (amount > 0, valid currency, timezone-aware timestamp, etc.). Invalid payloads are rejected with HTTP 422.
3. **Persist** — Valid transactions are stored in PostgreSQL with a uniqueness constraint on `(transaction_id, bank_id)` to prevent duplicates.
4. **Analyze** *(future)* — A detection engine reads stored transactions, runs graph/ML/rule analysis, and produces intelligence results.
5. **Respond** *(future)* — Intelligence results are returned via the `IntelligenceResponse` schema (risk score, indicators, recommended actions).

---

## 5. Component Responsibilities

### 5.1 API Layer (`app/api/routes/`)
- Receives HTTP requests and returns JSON responses.
- Delegates business logic to services.
- Maps domain exceptions to HTTP status codes.

### 5.2 Schemas (`app/schemas/`)
- **`transaction.py`** — Input contract (`TransactionCreate`) and output contract (`TransactionResponse`).
- **`intelligence.py`** — Output contract for future detection results (`IntelligenceResponse`).
- **`common.py`** — Shared error and pagination schemas.

### 5.3 Services (`app/services/`)
- Contains business logic (create, retrieve, list transactions).
- Enforces domain rules (duplicate rejection).
- Database-agnostic interface (uses SQLAlchemy session).

### 5.4 Database (`app/db/`)
- SQLAlchemy 2.0 ORM models.
- Session management via FastAPI dependency injection.
- PostgreSQL for production; SQLite for tests.

### 5.5 Core (`app/core/`)
- Application configuration from environment variables.

---

## 6. Read-Only Guarantees

Kautilya is a **read-only intelligence layer** with respect to the bank's systems:

- It **receives** transaction data (write to Kautilya's own database).
- It **never sends commands** back to the bank's CBS.
- It **cannot freeze accounts**, block transactions, or modify balances.
- Intelligence responses are **advisory** — the bank's compliance team decides what action to take.

---

## 7. Why Kautilya Cannot Directly Freeze Accounts

1. **Separation of concerns** — Kautilya is an analytical layer, not an operational one. Freezing accounts is an action that belongs to the bank's core system.
2. **Legal jurisdiction** — Account freezes require legal authority that varies by jurisdiction. An external system must not unilaterally impose them.
3. **Liability** — If Kautilya froze a legitimate account based on a false positive, the bank and Kautilya would face regulatory and legal consequences.
4. **Bank autonomy** — Each bank retains full control over its accounts. Kautilya provides intelligence; the bank's compliance officers act on it.

---

## 8. Future Components (Not Built Yet)

| Component | Purpose |
|---|---|
| **Adapter Layer** | Bank-specific format mappers (ISO 20022, SWIFT MT, proprietary CSVs) → canonical schema. |
| **Detection Engine** | Graph analysis, ML models, and rule-based scoring. Populates `IntelligenceResponse`. |
| **Dashboard** | Web UI for investigators to review alerts and drill into transaction graphs. |
| **Notification Service** | Push alerts to bank compliance teams via webhooks or message queues. |
| **Batch Ingestion** | Bulk file-based transaction ingestion for banks that cannot call APIs in real time. |

---

## 9. Technology Stack

| Layer | Technology |
|---|---|
| Language | Python 3.12+ |
| API framework | FastAPI |
| Validation | Pydantic v2 |
| ORM | SQLAlchemy 2.0 |
| Database | PostgreSQL |
| Testing | pytest, httpx, TestClient |
| Config | pydantic-settings + `.env` |
