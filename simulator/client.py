"""HTTP client for communicating with the Kautilya API.

Features:
- Submits normalised transactions to ``POST /api/v1/transactions``.
- Handles HTTP 201 (created), 409 (duplicate), 422 (validation error).
- Retries transient failures (connection errors, timeouts, 5xx).
- Never retries client errors (4xx) — they are logged and skipped.
- Idempotent retries: re-submitting a transaction that already
  succeeded returns 409, which is handled gracefully.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field

import httpx

from app.schemas.transaction import TransactionCreate
from simulator.config import (
    RETRY_DELAY,
    RETRY_MAX,
    TIMEOUT,
    TRANSACTIONS_ENDPOINT,
)

logger = logging.getLogger(__name__)


@dataclass
class ProcessingSummary:
    """Tallies produced after a batch submission run."""

    total: int = 0
    accepted: int = 0
    duplicates: int = 0
    validation_errors: int = 0
    connection_failures: int = 0
    server_errors: int = 0
    adapter_rejections: int = 0
    details: list[str] = field(default_factory=list)

    def print_report(self) -> None:
        """Print a human-readable summary to stdout."""
        width = 50
        print("\n" + "=" * width)
        print("       SimBank Processing Summary")
        print("=" * width)
        print(f"  Total generated:       {self.total}")
        print(f"  Adapter rejections:    {self.adapter_rejections}")
        submitted = self.total - self.adapter_rejections
        print(f"  Submitted to API:      {submitted}")
        print(f"  Accepted (201):        {self.accepted}")
        print(f"  Duplicates (409):      {self.duplicates}")
        print(f"  Validation errors:     {self.validation_errors}")
        print(f"  Connection failures:   {self.connection_failures}")
        print(f"  Server errors:         {self.server_errors}")
        print("=" * width)
        if self.details:
            print("\nDetails:")
            for d in self.details[:20]:
                print(f"  - {d}")
            if len(self.details) > 20:
                print(f"  ... and {len(self.details) - 20} more")


class KautilyaClient:
    """HTTP client that sends transactions to the Kautilya API."""

    def __init__(
        self,
        endpoint: str = TRANSACTIONS_ENDPOINT,
        timeout: float = TIMEOUT,
        max_retries: int = RETRY_MAX,
        retry_delay: float = RETRY_DELAY,
    ) -> None:
        self.endpoint = endpoint
        self.timeout = timeout
        self.max_retries = max_retries
        self.retry_delay = retry_delay

    def submit_transaction(
        self, txn: TransactionCreate,
    ) -> tuple[int, dict]:
        """Submit a single transaction and return ``(status_code, body)``.

        Retries on connection errors, timeouts, and 5xx responses.
        Does **not** retry on 4xx (client errors).

        Raises:
            ConnectionError: if all retry attempts are exhausted.
        """
        payload = txn.model_dump(mode="json")

        last_error: Exception | None = None
        for attempt in range(1, self.max_retries + 1):
            try:
                with httpx.Client(timeout=self.timeout) as client:
                    resp = client.post(self.endpoint, json=payload)

                # 5xx → retry
                if resp.status_code >= 500:
                    logger.warning(
                        "Server error %d for %s (attempt %d/%d)",
                        resp.status_code, txn.transaction_id,
                        attempt, self.max_retries,
                    )
                    if attempt < self.max_retries:
                        time.sleep(self.retry_delay * attempt)
                        continue
                    return resp.status_code, resp.json()

                # 2xx / 4xx → return immediately (no retry)
                return resp.status_code, resp.json()

            except (httpx.ConnectError, httpx.TimeoutException) as exc:
                last_error = exc
                logger.warning(
                    "%s for %s (attempt %d/%d): %s",
                    type(exc).__name__, txn.transaction_id,
                    attempt, self.max_retries, exc,
                )
                if attempt < self.max_retries:
                    time.sleep(self.retry_delay * attempt)

        raise ConnectionError(
            f"Failed after {self.max_retries} attempts for "
            f"{txn.transaction_id}: {last_error}"
        )

    def submit_batch(
        self, transactions: list[TransactionCreate],
    ) -> ProcessingSummary:
        """Submit a batch of transactions and return a tally."""
        summary = ProcessingSummary(total=len(transactions))

        for txn in transactions:
            try:
                status, body = self.submit_transaction(txn)
                if status == 201:
                    summary.accepted += 1
                elif status == 409:
                    summary.duplicates += 1
                    summary.details.append(
                        f"DUPLICATE: {txn.transaction_id}"
                    )
                elif status == 422:
                    summary.validation_errors += 1
                    detail = body.get("detail", body)
                    summary.details.append(
                        f"VALIDATION: {txn.transaction_id}: {detail}"
                    )
                else:
                    summary.server_errors += 1
                    summary.details.append(
                        f"HTTP {status}: {txn.transaction_id}"
                    )
            except ConnectionError as exc:
                summary.connection_failures += 1
                summary.details.append(
                    f"CONN FAIL: {txn.transaction_id}: {exc}"
                )

        return summary
