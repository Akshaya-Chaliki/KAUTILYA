"""SimBank proprietary transaction format.

This schema intentionally differs from Kautilya's canonical
``TransactionCreate`` to demonstrate the adapter pattern.  Real banks
use formats like ISO 20022 XML, SWIFT MT, or proprietary CSVs — this
Pydantic model represents a simplified proprietary JSON export.
"""

from pydantic import BaseModel, Field


class SimBankTransaction(BaseModel):
    """A single transaction as produced by SimBank's core system.

    Field names follow SimBank's internal conventions and do **not**
    match Kautilya's canonical schema.
    """

    txn_ref: str = Field(..., description="Transaction reference number")
    debit_ac: str = Field(..., description="Debit (sender) account number")
    credit_ac: str = Field(..., description="Credit (receiver) account number")
    txn_amt: float = Field(..., description="Transaction amount (bank uses float)")
    txn_time: str = Field(..., description="Timestamp string (may lack timezone)")
    channel: str = Field(..., description="Payment channel: UPI, IMPS, NEFT, RTGS")
    txn_status: str = Field(..., description="Status code: S=Success, F=Failed, P=Pending")
    bank_code: str = Field(..., description="Originating bank code")
    remarks: str | None = Field(None, description="Optional transaction remarks")
