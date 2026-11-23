"""Tests for the Kautilya HTTP client.

Uses ``unittest.mock`` to simulate API responses without a running
server, covering success, duplicate, validation error, and connection
failure scenarios.
"""

from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

import httpx
import pytest

from app.schemas.transaction import TransactionCreate
from simulator.client import KautilyaClient, ProcessingSummary


def _canonical_txn(**overrides) -> TransactionCreate:
    defaults: dict = {
        "transaction_id": "TXN-001",
        "bank_id": "BANK-A",
        "sender_account_id": "ACCT-S1",
        "receiver_account_id": "ACCT-R1",
        "amount": Decimal("1500.00"),
        "currency": "INR",
        "timestamp": datetime.now(timezone.utc),
        "transaction_type": "NEFT",
        "transaction_status": "COMPLETED",
    }
    defaults.update(overrides)
    return TransactionCreate(**defaults)


def _mock_response(status_code: int, json_body: dict) -> MagicMock:
    """Create a mock httpx.Response."""
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = json_body
    return resp


class TestSubmitTransaction:
    """Unit tests for single transaction submission."""

    @patch("simulator.client.httpx.Client")
    def test_successful_submission(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.return_value = _mock_response(201, {"id": "uuid-1"})
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(retry_delay=0)
        status, body = client.submit_transaction(_canonical_txn())

        assert status == 201
        assert body == {"id": "uuid-1"}

    @patch("simulator.client.httpx.Client")
    def test_duplicate_returns_409(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.return_value = _mock_response(
            409, {"detail": "already exists"}
        )
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(retry_delay=0)
        status, body = client.submit_transaction(_canonical_txn())

        assert status == 409

    @patch("simulator.client.httpx.Client")
    def test_validation_error_returns_422(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.return_value = _mock_response(
            422, {"detail": [{"msg": "invalid"}]}
        )
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(retry_delay=0)
        status, _ = client.submit_transaction(_canonical_txn())

        assert status == 422

    @patch("simulator.client.httpx.Client")
    def test_connection_error_retries_and_raises(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.side_effect = httpx.ConnectError("refused")
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(max_retries=2, retry_delay=0)
        with pytest.raises(ConnectionError, match="Failed after 2"):
            client.submit_transaction(_canonical_txn())

        assert mock_client.post.call_count == 2

    @patch("simulator.client.httpx.Client")
    def test_timeout_retries_and_raises(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.side_effect = httpx.TimeoutException("timed out")
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(max_retries=2, retry_delay=0)
        with pytest.raises(ConnectionError, match="Failed after 2"):
            client.submit_transaction(_canonical_txn())

    @patch("simulator.client.httpx.Client")
    def test_5xx_retries(self, MockClient) -> None:
        mock_client = MagicMock()
        mock_client.post.side_effect = [
            _mock_response(503, {"error": "unavailable"}),
            _mock_response(201, {"id": "uuid-1"}),
        ]
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        client = KautilyaClient(max_retries=3, retry_delay=0)
        status, _ = client.submit_transaction(_canonical_txn())

        assert status == 201
        assert mock_client.post.call_count == 2


class TestSubmitBatch:
    """Test batch submission summary tallying."""

    @patch("simulator.client.httpx.Client")
    def test_batch_summary(self, MockClient) -> None:
        """Mixed batch: 1 accepted, 1 duplicate, 1 connection failure."""
        call_count = 0

        def _side_effect(*args, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                return _mock_response(201, {"id": "uuid-1"})
            elif call_count == 2:
                return _mock_response(409, {"detail": "dup"})
            else:
                raise httpx.ConnectError("refused")

        mock_client = MagicMock()
        mock_client.post.side_effect = _side_effect
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        MockClient.return_value = mock_client

        txns = [
            _canonical_txn(transaction_id=f"TXN-{i}")
            for i in range(3)
        ]

        client = KautilyaClient(max_retries=1, retry_delay=0)
        summary = client.submit_batch(txns)

        assert summary.accepted == 1
        assert summary.duplicates == 1
        assert summary.connection_failures == 1
        assert summary.total == 3
