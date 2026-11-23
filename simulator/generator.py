"""Deterministic synthetic transaction generator.

Produces 100 transactions in SimBank's proprietary format using a fixed
random seed for full reproducibility.  All data is fictional — no real
customer or bank information is used.
"""

import random
from datetime import datetime, timedelta

from simulator.bank_format import SimBankTransaction

SEED: int = 42
NUM_TRANSACTIONS: int = 100

# Fictional accounts (not real bank accounts)
ACCOUNTS: list[str] = [
    "SIM-AC-1001", "SIM-AC-1002", "SIM-AC-1003", "SIM-AC-1004",
    "SIM-AC-1005", "SIM-AC-2001", "SIM-AC-2002", "SIM-AC-2003",
    "SIM-AC-2004", "SIM-AC-2005",
]

CHANNELS: list[str] = ["UPI", "IMPS", "NEFT", "RTGS"]

# Weighted statuses: ~80 % success, ~10 % failed, ~10 % pending
STATUSES: list[str] = ["S"] * 8 + ["F"] + ["P"]

# Realistic amount ranges per channel (INR)
AMOUNT_RANGES: dict[str, tuple[float, float]] = {
    "UPI":  (50.0,     5_000.0),
    "IMPS": (1_000.0,  50_000.0),
    "NEFT": (10_000.0, 500_000.0),
    "RTGS": (200_000.0, 5_000_000.0),
}

REMARKS_POOL: list[str | None] = [
    "Salary credit",
    "Rent payment",
    "Utility bill",
    "Purchase refund",
    "Investment deposit",
    "Loan EMI",
    "Vendor payment",
    None,
    None,
    None,
]


def generate_transactions(
    count: int = NUM_TRANSACTIONS,
    seed: int = SEED,
    bank_code: str = "SIMBANK-001",
) -> list[SimBankTransaction]:
    """Generate *count* deterministic synthetic transactions.

    Args:
        count: Number of transactions to generate.
        seed: Random seed for reproducibility.
        bank_code: Bank identifier stamped on every transaction.

    Returns:
        A list of ``SimBankTransaction`` in SimBank's proprietary format.
    """
    rng = random.Random(seed)
    base_time = datetime(2024, 6, 1, 9, 0, 0)  # noqa: DTZ001
    transactions: list[SimBankTransaction] = []

    for i in range(count):
        channel = rng.choice(CHANNELS)
        lo, hi = AMOUNT_RANGES[channel]
        amount = round(rng.uniform(lo, hi), 2)

        sender = rng.choice(ACCOUNTS)
        receiver = rng.choice([a for a in ACCOUNTS if a != sender])

        offset = timedelta(
            days=rng.randint(0, 6),
            hours=rng.randint(0, 14),
            minutes=rng.randint(0, 59),
            seconds=rng.randint(0, 59),
        )
        txn_time = base_time + offset

        status = rng.choice(STATUSES)
        remarks = rng.choice(REMARKS_POOL)

        txn = SimBankTransaction(
            txn_ref=f"SIMBANK-TXN-{i + 1:04d}",
            debit_ac=sender,
            credit_ac=receiver,
            txn_amt=amount,
            # SimBank exports timestamps WITHOUT timezone — the adapter must fix this
            txn_time=txn_time.strftime("%Y-%m-%d %H:%M:%S"),
            channel=channel,
            txn_status=status,
            bank_code=bank_code,
            remarks=remarks,
        )
        transactions.append(txn)

    return transactions
