"""Transaction database model.

Stores the canonical representation of every bank transaction ingested
by Kautilya.  The unique constraint on ``(transaction_id, bank_id)``
prevents duplicate ingestion of the same transaction from a given bank.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TransactionRecord(Base):
    """Persisted bank transaction row."""

    __tablename__ = "transactions"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    transaction_id: Mapped[str] = mapped_column(
        String, nullable=False, index=True,
    )
    bank_id: Mapped[str] = mapped_column(
        String, nullable=False, index=True,
    )
    sender_account_id: Mapped[str] = mapped_column(String, nullable=False)
    receiver_account_id: Mapped[str] = mapped_column(String, nullable=False)
    amount: Mapped[Decimal] = mapped_column(
        Numeric(precision=20, scale=4, asdecimal=True), nullable=False,
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    transaction_type: Mapped[str] = mapped_column(String, nullable=False)
    transaction_status: Mapped[str] = mapped_column(String, nullable=False)
    reference_id: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(),
    )

    __table_args__ = (
        UniqueConstraint(
            "transaction_id", "bank_id", name="uq_transaction_bank",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<TransactionRecord id={self.id!r} "
            f"txn={self.transaction_id!r} bank={self.bank_id!r}>"
        )
