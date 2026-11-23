# Transaction Input Contract

This document specifies the **canonical transaction schema** that all
banks must use when sending transaction data to Kautilya.

---

## 1. How a Bank Sends Transactions

A bank (or its adapter) sends a **POST** request to:

```
POST /api/v1/transactions
Content-Type: application/json
```

with a JSON body conforming to the schema below. The request is
validated before storage; invalid payloads are rejected with HTTP 422
and a detailed error response.

### Example Request

```json
{
  "transaction_id": "TXN-20240115-001",
  "bank_id": "BANK-HDFC",
  "sender_account_id": "HDFC-ACCT-9001",
  "receiver_account_id": "SBI-ACCT-4502",
  "amount": "250000.00",
  "currency": "INR",
  "timestamp": "2024-01-15T14:30:00+05:30",
  "transaction_type": "WIRE",
  "transaction_status": "COMPLETED",
  "reference_id": "REF-EXT-78432"
}
```

### Example Response (201 Created)

```json
{
  "id": "a7f3b2c1-d4e5-6f78-9a0b-c1d2e3f4a5b6",
  "transaction_id": "TXN-20240115-001",
  "bank_id": "BANK-HDFC",
  "sender_account_id": "HDFC-ACCT-9001",
  "receiver_account_id": "SBI-ACCT-4502",
  "amount": "250000.00",
  "currency": "INR",
  "timestamp": "2024-01-15T14:30:00+05:30",
  "transaction_type": "WIRE",
  "transaction_status": "COMPLETED",
  "reference_id": "REF-EXT-78432",
  "created_at": "2024-01-15T14:30:05+00:00"
}
```

---

## 2. Canonical Schema Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `transaction_id` | string | ✅ | Bank-assigned unique transaction identifier. |
| `bank_id` | string | ✅ | Identifier of the originating bank. |
| `sender_account_id` | string | ✅ | Sender (originator) account identifier. Must not be empty. |
| `receiver_account_id` | string | ✅ | Receiver (beneficiary) account identifier. Must not be empty. |
| `amount` | Decimal | ✅ | Transaction amount. Must be strictly greater than zero. |
| `currency` | string | ✅ | ISO 4217 three-letter uppercase code (e.g. `USD`, `EUR`, `INR`). |
| `timestamp` | datetime | ✅ | When the transaction occurred. **Must include timezone.** |
| `transaction_type` | string | ✅ | Type of transaction (e.g. `WIRE`, `ACH`, `INTERNAL`, `SWIFT`). |
| `transaction_status` | string | ✅ | Status (e.g. `COMPLETED`, `PENDING`, `FAILED`). |
| `reference_id` | string | ❌ | Optional external reference or correlation ID. |

---

## 3. Validation Rules

| Rule | Error When Violated |
|---|---|
| `amount > 0` | `"Input should be greater than 0"` |
| `currency` matches `^[A-Z]{3}$` | `"Currency must be a three-letter uppercase ISO 4217 code"` |
| `sender_account_id` non-empty | `"String should have at least 1 character"` |
| `receiver_account_id` non-empty | `"String should have at least 1 character"` |
| Sender ≠ Receiver | `"Sender and receiver accounts must be different"` |
| `timestamp` has timezone | `"Timestamp must include timezone information"` |
| No duplicate `(transaction_id, bank_id)` | HTTP 409: `"Transaction '…' already exists for bank '…'"` |

### Financial Precision

- All monetary values use **`Decimal`** — never `float`.
- The database stores amounts with `Numeric(20, 4)` precision.
- JSON payloads should send amounts as **strings** (e.g. `"1500.00"`) to
  avoid IEEE 754 floating-point artifacts.

---

## 4. Retrieving Transactions

### Single Transaction

```
GET /api/v1/transactions/{transaction_id}
```

Returns HTTP 200 with the transaction, or HTTP 404 if not found.

### List (Paginated)

```
GET /api/v1/transactions?page=1&page_size=20
```

Returns:

```json
{
  "items": [ ... ],
  "total": 142,
  "page": 1,
  "page_size": 20,
  "total_pages": 8
}
```

> **These are read-only operations.** `GET` endpoints never modify data.

---

## 5. Error Responses

All errors follow a consistent structure:

```json
{
  "detail": [
    {
      "type": "value_error",
      "loc": ["body", "amount"],
      "msg": "Input should be greater than 0",
      "input": "-100.00"
    }
  ]
}
```

| HTTP Status | Meaning |
|---|---|
| `201` | Transaction created successfully. |
| `200` | Transaction(s) retrieved successfully. |
| `404` | Transaction not found. |
| `409` | Duplicate transaction (same `transaction_id` + `bank_id`). |
| `422` | Validation error — the request body is invalid. |

---

## 6. Adapter Pattern (Future)

Different banks use different transaction formats:

- **ISO 20022** XML messages
- **SWIFT MT** (FIN) messages
- **Proprietary CSV/JSON** exports

In a future task, **adapters** will be implemented — one per bank or
format family — that translate the bank's native format into Kautilya's
canonical schema before calling the ingestion API.

```
Bank-specific format  ──▶  Adapter  ──▶  TransactionCreate (canonical)  ──▶  POST /api/v1/transactions
```

Each adapter is responsible for:

1. Parsing the bank's proprietary message format.
2. Mapping fields to the canonical schema.
3. Converting amounts to `Decimal`.
4. Ensuring the timestamp includes timezone information.
5. Generating a stable `transaction_id` if the bank does not provide one.

The API itself is format-agnostic: it only accepts the canonical schema.
