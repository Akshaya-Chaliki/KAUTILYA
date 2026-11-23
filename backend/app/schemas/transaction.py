"""Transaction input and output schemas.

All monetary values use ``Decimal`` — never ``float`` — to preserve
precision in financial calculations.

Validation rules
~~~~~~~~~~~~~~~~
- ``amount`` must be strictly greater than zero.
- ``currency`` must be a three-letter uppercase ISO 4217 code.
- ``sender_account_id`` and ``receiver_account_id`` must be non-empty
  and must differ from each other.
- ``timestamp`` must carry timezone information.
"""

import re
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator


class TransactionCreate(BaseModel):
    """Canonical schema for ingesting a bank transaction.

    Banks (or their adapters) must map their proprietary formats to this
    schema before submitting transactions to Kautilya.
    """

    transaction_id: str = Field(
        ..., min_length=1,
        description="Bank-assigned unique transaction identifier",
    )
    bank_id: str = Field(
        ..., min_length=1,
        description="Identifier of the originating bank",
    )
    sender_account_id: str = Field(
        ..., min_length=1,
        description="Sender (originator) account identifier",
    )
    receiver_account_id: str = Field(
        ..., min_length=1,
        description="Receiver (beneficiary) account identifier",
    )
    amount: Decimal = Field(
        ..., gt=0,
        description="Transaction amount — must be greater than zero",
    )
    currency: str = Field(
        ..., min_length=3, max_length=3,
        description="Three-letter uppercase ISO 4217 currency code (e.g. USD, EUR)",
    )
    timestamp: datetime = Field(
        ...,
        description="When the transaction occurred — must include timezone",
    )
    transaction_type: str = Field(
        ..., min_length=1,
        description="Transaction type, e.g. WIRE, ACH, INTERNAL, SWIFT",
    )
    transaction_status: str = Field(
        ..., min_length=1,
        description="Transaction status, e.g. COMPLETED, PENDING, FAILED",
    )
    reference_id: str | None = Field(
        None,
        description="Optional external reference or correlation identifier",
    )

    # ------------------------------------------------------------------
    # Field-level validators
    # ------------------------------------------------------------------

    @field_validator("currency")
    @classmethod
    def validate_currency_code(cls, v: str) -> str:
        """Currency must be exactly three uppercase letters (ISO 4217)."""
        if not re.match(r"^[A-Z]{3}$", v):
            raise ValueError(
                "Currency must be a three-letter uppercase ISO 4217 code "
                f"(e.g. USD, EUR). Received: '{v}'"
            )
        return v

    @field_validator("timestamp")
    @classmethod
    def validate_timezone_aware(cls, v: datetime) -> datetime:
        """Reject naive datetimes — timezone info is mandatory."""
        if v.tzinfo is None:
            raise ValueError(
                "Timestamp must include timezone information "
                "(e.g. 2024-01-15T10:30:00+00:00)"
            )
        return v

    # ------------------------------------------------------------------
    # Model-level validators
    # ------------------------------------------------------------------

    @model_validator(mode="after")
    def validate_different_accounts(self) -> "TransactionCreate":
        """Sender and receiver accounts must be different."""
        if self.sender_account_id == self.receiver_account_id:
            raise ValueError(
                "Sender and receiver accounts must be different. "
                f"Both are '{self.sender_account_id}'"
            )
        return self


# ======================================================================
# Response schemas
# ======================================================================


class TransactionResponse(BaseModel):
    """Schema returned when reading a stored transaction."""

    id: str
    transaction_id: str
    bank_id: str
    sender_account_id: str
    receiver_account_id: str
    amount: Decimal
    currency: str
    timestamp: datetime
    transaction_type: str
    transaction_status: str
    reference_id: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TransactionListResponse(BaseModel):
    """Paginated list of transactions."""

    items: list[TransactionResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
