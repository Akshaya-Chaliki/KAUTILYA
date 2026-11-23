# Kautilya

> **Modular financial crime intelligence layer for banking systems.**

> [!IMPORTANT]
> This project is currently a **prototype** (Task 01 — Bank Integration Contract). The transaction ingestion API and schema contracts are functional, but the detection engine, ML models, graph analysis, dashboard, and adapter layer are **not yet implemented**.

---

## What Is Kautilya?

Kautilya is a backend service that integrates with existing banking systems to receive normalized transaction data and — once a detection engine is connected — return financial crime intelligence (risk scores, alerts, recommended actions) to those banks.

**Kautilya does NOT:**
- Replace a bank's core banking system
- Freeze accounts or block transactions
- Fabricate risk scores or pretend detection logic exists

It is an **advisory, read-only intelligence layer**.

---

## Architecture

```
┌──────────────┐      ┌───────────────────────────────────────────┐
│   Bank A     │      │               KAUTILYA                    │
│  (Core CBS)  │─────▶│                                           │
└──────────────┘      │  Adapter ──▶ Canonical ──▶ API ──▶ DB     │
                      │  (future)    Schema       Layer   (Pg)    │
┌──────────────┐      │                                    │      │
│   Bank B     │─────▶│                           Detection Engine│
│  (Core CBS)  │      │                           (future) │      │
└──────────────┘      │                                    ▼      │
                      │                     IntelligenceResponse   │
┌──────────────┐      │                     (risk scores, alerts)  │
│   Bank C     │◀─────│                                           │
│  (Core CBS)  │      └───────────────────────────────────────────┘
└──────────────┘
```

See [`docs/architecture.md`](docs/architecture.md) for the full design document.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Python 3.12+ |
| API Framework | FastAPI |
| Validation | Pydantic v2 |
| ORM | SQLAlchemy 2.0 |
| Database | PostgreSQL |
| Testing | pytest |
| Config | pydantic-settings + `.env` |

---

## Project Structure

```
kautilya/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entry point
│   │   ├── core/
│   │   │   └── config.py            # Environment-based settings
│   │   ├── schemas/
│   │   │   ├── transaction.py       # Input contract (TransactionCreate)
│   │   │   ├── intelligence.py      # Output contract (IntelligenceResponse)
│   │   │   └── common.py            # Shared error/pagination schemas
│   │   ├── api/routes/
│   │   │   ├── transactions.py      # Transaction CRUD endpoints
│   │   │   └── health.py            # Health check
│   │   ├── services/
│   │   │   └── transaction_service.py  # Business logic
│   │   └── db/
│   │       ├── base.py              # SQLAlchemy declarative base
│   │       ├── session.py           # Engine factory + session dependency
│   │       └── models/
│   │           └── transaction.py   # TransactionRecord ORM model
│   ├── tests/
│   │   ├── conftest.py              # In-memory SQLite fixtures
│   │   ├── test_schemas.py          # 12 schema validation tests
│   │   └── test_transactions.py     # 11 service/API tests
│   ├── requirements.txt
│   ├── pyproject.toml
│   └── .env.example
└── docs/
    ├── architecture.md
    ├── transaction-contract.md
    └── intelligence-contract.md
```

---

## Setup

### Prerequisites

- Python 3.12+
- PostgreSQL (for production)

### Installation

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate    # Linux/macOS
venv\Scripts\activate       # Windows

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env with your actual database credentials
```

### Run the Server

```bash
cd backend
uvicorn app.main:app --reload
```

The API will be available at `http://localhost:8000`. Interactive docs at `http://localhost:8000/docs`.

### Run Tests

```bash
cd backend
python -m pytest tests/ -v
```

Tests use an in-memory SQLite database — no PostgreSQL required.

---

## API Endpoints

| Method | Endpoint | Description | Status |
|---|---|---|---|
| `GET` | `/api/v1/health` | Health check | ✅ |
| `POST` | `/api/v1/transactions` | Ingest a transaction | ✅ |
| `GET` | `/api/v1/transactions/{transaction_id}` | Retrieve a transaction | ✅ |
| `GET` | `/api/v1/transactions?page=1&page_size=20` | List transactions (paginated) | ✅ |

### Example: Ingest a Transaction

```bash
curl -X POST http://localhost:8000/api/v1/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "transaction_id": "TXN-20240115-001",
    "bank_id": "BANK-HDFC",
    "sender_account_id": "HDFC-9001",
    "receiver_account_id": "SBI-4502",
    "amount": "250000.00",
    "currency": "INR",
    "timestamp": "2024-01-15T14:30:00+05:30",
    "transaction_type": "WIRE",
    "transaction_status": "COMPLETED"
  }'
```

### Response Codes

| Code | Meaning |
|---|---|
| `201` | Transaction created |
| `200` | Transaction(s) retrieved |
| `404` | Transaction not found |
| `409` | Duplicate transaction (same `transaction_id` + `bank_id`) |
| `422` | Validation error |

---

## Schema Contracts

### Input: TransactionCreate

All monetary values use `Decimal` — never `float`. See [`docs/transaction-contract.md`](docs/transaction-contract.md).

### Output: IntelligenceResponse

Defines risk scores, indicators, and recommended actions. **Schema only** — actual scores will be supplied by a future detection engine. See [`docs/intelligence-contract.md`](docs/intelligence-contract.md).

---

## Current Progress

- [x] **Task 01** — Bank Integration Contract
  - [x] Canonical transaction schema with full validation
  - [x] Transaction ingestion API (POST, GET, GET list)
  - [x] PostgreSQL storage with duplicate rejection
  - [x] Intelligence response schema (contract only)
  - [x] 23 passing tests
  - [x] Architecture and contract documentation
- [ ] **Future** — Bank-specific format adapters
- [ ] **Future** — Detection engine (graph analysis, ML, rules)
- [ ] **Future** — Intelligence API endpoints
- [ ] **Future** — Dashboard and notification service

---

## Documentation

| Document | Description |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | System design, data flow, read-only guarantees |
| [`docs/transaction-contract.md`](docs/transaction-contract.md) | Input schema, validation rules, adapter pattern |
| [`docs/intelligence-contract.md`](docs/intelligence-contract.md) | Output schema, risk levels, why Kautilya can't freeze accounts |

---

## License

*To be determined.*
