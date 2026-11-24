"""Cryptographic hash chain for immutable, tamper-evident evidence packets."""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Union

GENESIS_PREV_HASH = "0" * 64


def canonical_json(obj: Any) -> str:
    """Serialize object into deterministic canonical JSON (sorted keys, no extra whitespace)."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


def compute_sha256(data: Union[str, bytes]) -> str:
    """Return lowercase hex SHA-256 digest of input."""
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


@dataclass
class EvidenceBlock:
    """Single block in the evidence hash chain."""

    index: int
    prev_hash: str
    data_digest: str  # SHA256 of payload
    timestamp: str  # ISO-8601
    block_hash: str  # SHA256(prev_hash + data_digest + timestamp)
    payload: Any


class EvidenceHashChain:
    """Cryptographic hash chain ensuring integrity of evidence and audit events.

    Implements: H_i = SHA256(H_{i-1} + digest(e_i) + t_i).
    """

    def __init__(self) -> None:
        self.blocks: List[EvidenceBlock] = []

    def append(self, evidence: Any, timestamp: Optional[str] = None) -> EvidenceBlock:
        """Append a new evidence item to the chain."""
        idx = len(self.blocks)
        prev_hash = self.blocks[-1].block_hash if self.blocks else GENESIS_PREV_HASH
        ts = timestamp or datetime.now(timezone.utc).isoformat()

        # Digest of evidence payload
        payload_json = canonical_json(evidence)
        data_digest = compute_sha256(payload_json)

        # Block hash: H_i = SHA256(H_{i-1} + digest(e_i) + t_i)
        block_content = f"{prev_hash}{data_digest}{ts}"
        block_hash = compute_sha256(block_content)

        block = EvidenceBlock(
            index=idx,
            prev_hash=prev_hash,
            data_digest=data_digest,
            timestamp=ts,
            block_hash=block_hash,
            payload=evidence,
        )
        self.blocks.append(block)
        return block

    def verify(self) -> Optional[int]:
        """Verify the cryptographic integrity of the entire chain.

        Returns:
            None if valid; 0-based index of the first corrupted or tampered block if invalid.
        """
        for i, block in enumerate(self.blocks):
            # Check index sequence
            if block.index != i:
                return i

            # Check previous hash link
            expected_prev = self.blocks[i - 1].block_hash if i > 0 else GENESIS_PREV_HASH
            if block.prev_hash != expected_prev:
                return i

            # Verify payload digest: digest(e_i)
            recomputed_data_digest = compute_sha256(canonical_json(block.payload))
            if block.data_digest != recomputed_data_digest:
                return i

            # Verify block hash: SHA256(prev_hash + data_digest + timestamp)
            expected_block_hash = compute_sha256(f"{block.prev_hash}{block.data_digest}{block.timestamp}")
            if block.block_hash != expected_block_hash:
                return i

        return None

    def __len__(self) -> int:
        return len(self.blocks)

    def to_list(self) -> List[Dict[str, Any]]:
        """Export chain as serializable dictionaries."""
        return [asdict(b) for b in self.blocks]
