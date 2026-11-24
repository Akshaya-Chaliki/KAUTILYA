"""Command-line interface to generate synthetic data.

Usage:
    python -m kautilya.datagen.generate --seed 42 --accounts 2000
"""

from __future__ import annotations

import argparse
from pathlib import Path

from kautilya.config import DATA_DIR
from kautilya.datagen.generator import generate_dataset


def main() -> None:
    """Parse arguments and generate synthetic datasets."""
    parser = argparse.ArgumentParser(description="Generate synthetic transaction datasets.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility")
    parser.add_argument("--accounts", type=int, default=2000, help="Target number of accounts")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DATA_DIR / "synthetic",
        help="Output directory (default: data/synthetic)",
    )

    args = parser.parse_args()
    print(f"Generating synthetic data: accounts={args.accounts}, seed={args.seed}...")
    accounts, txns, labels, cases = generate_dataset(
        num_accounts=args.accounts,
        seed=args.seed,
        out_dir=args.out_dir,
    )
    print(
        f"✓ Saved {len(accounts)} accounts, {len(txns)} transactions, "
        f"and {len(labels)} labels across {len(cases)} cases to {args.out_dir}"
    )


if __name__ == "__main__":
    main()
