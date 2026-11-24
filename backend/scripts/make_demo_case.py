"""Build the 5-victim worked example from the project report.

Generates ``data/sample/accounts.csv`` and ``data/sample/transactions.csv``.
All amounts are in integer rupees.  Timestamps use a fixed date (2024-01-15).
"""

from __future__ import annotations

import csv
from pathlib import Path

FIXED_DATE = "2024-01-15"

ACCOUNTS: list[tuple[str, str]] = [
    ("V1", "victim"),
    ("V2", "victim"),
    ("V3", "victim"),
    ("V4", "victim"),
    ("V5", "victim"),
    ("A1", "mule"),
    ("A2", "mule"),
    ("A3", "mule"),
    ("A4", "mule"),
    ("CO_X", "company"),
    ("CO_Y", "company"),
    ("Z", "control"),
    ("OFFRAMP", "offramp"),
]

TRANSACTIONS: list[tuple[str, str, str, int, str, str]] = [
    ("T01", "V1",  "A1",    800_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T02", "V2",  "A1",    750_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T03", "V3",  "A2",    600_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T04", "V4",  "A3",    550_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T05", "V5",  "A4",    400_000, f"{FIXED_DATE}T10:05:00", "UPI"),
    ("T06", "A1",  "CO_X", 1_000_000, f"{FIXED_DATE}T10:40:00", "NEFT"),
    ("T07", "A1",  "CO_Y",  500_000, f"{FIXED_DATE}T10:40:00", "NEFT"),
    ("T08", "A2",  "CO_X",  500_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T09", "A2",  "Z",     100_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T10", "A3",  "CO_Y",  500_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T11", "A4",  "CO_Y",  350_000, f"{FIXED_DATE}T11:15:00", "NEFT"),
    ("T12", "CO_X", "Z",  1_200_000, f"{FIXED_DATE}T14:00:00", "RTGS"),
    ("T13", "CO_Y", "Z",    950_000, f"{FIXED_DATE}T14:00:00", "RTGS"),
    ("T14", "Z",  "OFFRAMP", 1_800_000, f"{FIXED_DATE}T16:30:00", "RTGS"),
]


def generate(out_dir: Path | None = None) -> Path:
    """Write accounts.csv and transactions.csv; return the output directory."""
    if out_dir is None:
        out_dir = Path(__file__).resolve().parent.parent.parent / "data" / "sample"
    out_dir.mkdir(parents=True, exist_ok=True)

    with open(out_dir / "accounts.csv", "w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["account_id", "account_type"])
        writer.writerows(ACCOUNTS)

    with open(out_dir / "transactions.csv", "w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(
            ["txn_id", "from_account", "to_account", "amount", "timestamp", "channel"]
        )
        writer.writerows(TRANSACTIONS)

    print(
        f"✓ Written {len(ACCOUNTS)} accounts and "
        f"{len(TRANSACTIONS)} transactions to {out_dir}"
    )
    return out_dir


if __name__ == "__main__":
    generate()
