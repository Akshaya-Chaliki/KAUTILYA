"""Main entry point for the SimBank simulator.

Usage::

    # From the project root
    cd simulator
    python -m simulator.run
"""

import logging
import sys

from simulator.adapter import adapt_batch
from simulator.client import KautilyaClient
from simulator.config import TRANSACTIONS_ENDPOINT
from simulator.generator import generate_transactions

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


def main() -> None:
    """Run the full SimBank → Kautilya pipeline."""
    logger.info("SimBank Simulator starting ...")
    logger.info("Target API: %s", TRANSACTIONS_ENDPOINT)

    # 1. Generate bank-format transactions
    raw = generate_transactions()
    logger.info("Generated %d bank-format transactions", len(raw))

    # 2. Adapt to canonical format
    adapted, rejected = adapt_batch(raw)
    logger.info(
        "Adapted %d transactions (%d rejected by adapter)",
        len(adapted), len(rejected),
    )
    for txn, err in rejected:
        logger.warning("  Rejected %s: %s", txn.txn_ref, err)

    # 3. Send to Kautilya API
    client = KautilyaClient()
    summary = client.submit_batch(adapted)
    summary.total = len(raw)
    summary.adapter_rejections = len(rejected)

    # 4. Print summary
    summary.print_report()


if __name__ == "__main__":
    main()
