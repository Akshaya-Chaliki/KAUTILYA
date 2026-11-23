# Bank Integration Guide

This document explains how a bank connects to Kautilya, how its data
is transformed, and how the API request/response cycle works.

---

## 1. Overview

Kautilya receives transaction data from banks through a **REST API**.
Because every bank uses its own proprietary data format, Kautilya
requires a **bank-specific adapter** that transforms the source format
into Kautilya's canonical schema before submission.

```
┌─────────────┐     ┌───────────┐     ┌──────────────┐     ┌──────────┐
│  Bank Core  │────▶│  Adapter  │────▶│  HTTP Client │────▶│ Kautilya │
│  System     │     │ (mapping) │     │  (requests)  │     │   API    │
└─────────────┘     └───────────┘     └──────────────┘     └──────────┘
     Bank-specific      Canonical            POST               DB
     format             schema          /api/v1/transactions
```

---

## 2. Bank-Specific Format (SimBank Example)

Each bank exports transactions in its own format.  SimBank uses:

| Source Field | Type   | Description |
|---|---|---|
| `txn_ref`    | string | Transaction reference number |
| `debit_ac`   | string | Debit (sender) account |
| `credit_ac`  | string | Credit (receiver) account |
| `txn_amt`    | float  | Transaction amount |
| `txn_time`   | string | Timestamp (may lack timezone) |
| `channel`    | string | Payment channel: UPI, IMPS, NEFT, RTGS |
| `txn_status` | string | Status code: S, F, P |
| `bank_code`  | string | Originating bank code |
| `remarks`    | string | Optional remarks |

### Differences from Kautilya's Schema

| Aspect | SimBank | Kautilya |
|---|---|---|
| Field names | `txn_ref`, `debit_ac` | `transaction_id`, `sender_account_id` |
| Amount type | `float` | `Decimal` |
| Timestamp | No timezone | Timezone required |
| Status codes | `S`, `F`, `P` | `COMPLETED`, `FAILED`, `PENDING` |
| Currency | Implicit (INR) | Explicit field |

---

## 3. How Data Is Transformed (Adapter)

The adapter (`simulator/adapter.py`) performs these transformations:

### 3.1 Field Mapping

```
txn_ref      →  transaction_id
bank_code    →  bank_id
debit_ac     →  sender_account_id
credit_ac    →  receiver_account_id
txn_amt      →  amount          (float → Decimal via str)
(implicit)   →  currency        ("INR")
txn_time     →  timestamp       (+ IST timezone)
channel      →  transaction_type
txn_status   →  transaction_status (S→COMPLETED, F→FAILED, P→PENDING)
remarks      →  reference_id
```

### 3.2 Amount Conversion

```python
# WRONG: Decimal(0.1 + 0.2) → Decimal('0.3000000000000000444...')
# RIGHT: Decimal(str(0.1 + 0.2)) → Decimal('0.30000000000000004')
amount = Decimal(str(txn.txn_amt))
```

The adapter converts `float → str → Decimal` to avoid IEEE 754 artifacts.

### 3.3 Timestamp Normalization

SimBank timestamps lack timezone info.  The adapter adds IST (UTC+05:30):

```python
dt = datetime.strptime(txn.txn_time, "%Y-%m-%d %H:%M:%S")
dt = dt.replace(tzinfo=timezone(timedelta(hours=5, minutes=30)))
```

### 3.4 Validation

The adapter rejects records with:
- Empty `txn_ref`, `debit_ac`, `credit_ac`, or `bank_code`
- Same sender and receiver account
- Negative or zero amount
- Unknown channel or status code
- Malformed timestamp

**The adapter never silently invents missing values.**  Invalid records
raise `AdapterError` with a descriptive message.

---

## 4. API Requests and Responses

### 4.1 Submitting a Transaction

```
POST /api/v1/transactions
Content-Type: application/json

{
  "transaction_id": "SIMBANK-TXN-0001",
  "bank_id": "SIMBANK-001",
  "sender_account_id": "SIM-AC-1001",
  "receiver_account_id": "SIM-AC-2001",
  "amount": "1500.50",
  "currency": "INR",
  "timestamp": "2024-06-01T14:30:00+05:30",
  "transaction_type": "NEFT",
  "transaction_status": "COMPLETED",
  "reference_id": "Salary credit"
}
```

### 4.2 Response Codes

| Code | Meaning | Client Action |
|---|---|---|
| `201` | Created | Log success, continue |
| `409` | Duplicate (`transaction_id` + `bank_id` already exists) | Log, skip — not an error |
| `422` | Validation error (invalid fields) | Log error details, skip |
| `5xx` | Server error | Retry with backoff |

### 4.3 Error Response Format

```json
{
  "detail": "Transaction 'SIMBANK-TXN-0001' already exists for bank 'SIMBANK-001'"
}
```

---

## 5. Error Handling and Retries

The HTTP client (`simulator/client.py`) implements:

| Scenario | Behaviour |
|---|---|
| Connection refused | Retry up to 3 times with exponential backoff |
| Timeout | Retry up to 3 times |
| HTTP 5xx | Retry up to 3 times |
| HTTP 409 (duplicate) | Log and continue — no retry needed |
| HTTP 422 (validation) | Log and continue — retrying won't help |
| All retries exhausted | Log as connection failure, continue batch |

### Idempotent Retries

Retrying a `POST` that already succeeded returns `409` (duplicate),
which the client treats as a successful no-op.  This means retries
**never create duplicate transactions** in the database.

---

## 6. How to Add a New Bank Adapter

To integrate a new bank (e.g. "AlphaBank"):

### Step 1: Define the Bank Format

Create `simulator/alphabank_format.py` with a Pydantic model matching
the bank's export schema.

### Step 2: Write the Adapter

Create `simulator/alphabank_adapter.py`:

```python
from simulator.alphabank_format import AlphaBankTransaction
from app.schemas.transaction import TransactionCreate

def adapt(txn: AlphaBankTransaction) -> TransactionCreate:
    # Map fields, convert amounts to Decimal, add timezone, etc.
    ...
```

### Step 3: Write Tests

Cover:
- Every field mapping
- Decimal precision
- Timezone normalization
- All invalid-record edge cases

### Step 4: Create a Runner

Wire the generator, adapter, and HTTP client together (like `run.py`).

---

## 7. Running the Demo

### Prerequisites

```bash
pip install fastapi uvicorn sqlalchemy pydantic pydantic-settings httpx
```

### Start Kautilya (Terminal 1)

```bash
cd backend
set DATABASE_URL=sqlite:///kautilya_demo.db
uvicorn app.main:app --port 8000
```

### Run the Simulator (Terminal 2)

```bash
cd simulator
python -m simulator.run
```

### Run Tests

```bash
# Task 01 tests (backend)
cd backend
python -m pytest tests/ -v

# Task 02 tests (simulator)
cd simulator
python -m pytest tests/ -v
```

---

## 8. Important Limitations

- **No fraud detection.** Kautilya stores transactions but does not
  yet analyse them for suspicious patterns.
- **No real bank integration.** SimBank is a simulator with fictional
  data for development and testing only.
- **No production banking credentials** are used anywhere in this code.
- **Read-only intelligence.** When the detection engine is built,
  Kautilya will return advisory intelligence — it will never freeze
  accounts or block transactions.
