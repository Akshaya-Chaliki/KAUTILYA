"""Merkle tree evidence bundler.

Builds a binary Merkle tree over a case's evidence items; produces a
root hash plus optional QR code for each bundle. An offline verifier
(verify_bundle.py) can recompute the root and report the exact tampered item.

Coexists with the existing SHA-256 hash chain for the audit log — the
hash chain records sequential events; the Merkle tree provides O(log n)
membership proofs for evidence bundles.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple


def _sha256(data: str) -> str:
    """SHA-256 hex digest of a UTF-8 string."""
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def _canonical(obj: Any) -> str:
    """Deterministic JSON serialisation."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


@dataclass
class MerkleLeaf:
    """A leaf node in the Merkle tree."""
    index: int
    item_id: str
    data_hash: str
    raw_data: Any


@dataclass
class MerkleProof:
    """Proof of inclusion for a single leaf."""
    leaf_index: int
    item_id: str
    leaf_hash: str
    siblings: List[Tuple[str, str]]  # list of (hash, "L"|"R")


@dataclass
class MerkleTree:
    """Binary Merkle tree over evidence items.

    Attributes:
        root_hash: The Merkle root digest.
        leaves: Ordered list of leaf nodes.
        levels: Internal tree levels (bottom-up).
        case_id: Identifier of the case this tree belongs to.
    """
    case_id: str
    root_hash: str
    leaves: List[MerkleLeaf]
    levels: List[List[str]]  # levels[0] = leaf hashes, levels[-1] = [root]

    def get_proof(self, leaf_index: int) -> MerkleProof:
        """Get the Merkle proof (audit path) for a leaf."""
        if leaf_index < 0 or leaf_index >= len(self.leaves):
            raise IndexError(f"Leaf index {leaf_index} out of range [0, {len(self.leaves)})")

        leaf = self.leaves[leaf_index]
        siblings: List[Tuple[str, str]] = []
        idx = leaf_index

        for level in self.levels[:-1]:  # skip root level
            if idx % 2 == 0:
                # sibling is to the right
                sibling_idx = idx + 1
                if sibling_idx < len(level):
                    siblings.append((level[sibling_idx], "R"))
                else:
                    siblings.append((level[idx], "R"))  # duplicate
            else:
                # sibling is to the left
                siblings.append((level[idx - 1], "L"))
            idx //= 2

        return MerkleProof(
            leaf_index=leaf_index,
            item_id=leaf.item_id,
            leaf_hash=leaf.data_hash,
            siblings=siblings,
        )

    def verify_proof(self, proof: MerkleProof) -> bool:
        """Verify a Merkle proof against the root hash."""
        current = proof.leaf_hash
        for sibling_hash, direction in proof.siblings:
            if direction == "L":
                current = _sha256(sibling_hash + current)
            else:
                current = _sha256(current + sibling_hash)
        return current == self.root_hash

    def to_dict(self) -> Dict[str, Any]:
        """Serialise the tree for storage/export."""
        return {
            "case_id": self.case_id,
            "root_hash": self.root_hash,
            "leaf_count": len(self.leaves),
            "leaves": [
                {"index": label_row.index, "item_id": label_row.item_id, "data_hash": label_row.data_hash}
                for label_row in self.leaves
            ],
        }


def build_merkle_tree(
    case_id: str,
    evidence_items: List[Dict[str, Any]],
) -> MerkleTree:
    """Build a binary Merkle tree from a list of evidence items.

    Each item must have an 'item_id' key. The entire item dict is
    hashed as a leaf.

    Args:
        case_id: Case identifier.
        evidence_items: List of evidence dicts.

    Returns:
        A MerkleTree with root hash and leaf nodes.
    """
    if not evidence_items:
        raise ValueError("Cannot build Merkle tree from empty evidence list")

    # Create leaves
    leaves: List[MerkleLeaf] = []
    leaf_hashes: List[str] = []
    for i, item in enumerate(evidence_items):
        item_id = item.get("item_id", f"item_{i}")
        data_hash = _sha256(_canonical(item))
        leaves.append(MerkleLeaf(index=i, item_id=item_id, data_hash=data_hash, raw_data=item))
        leaf_hashes.append(data_hash)

    # Build tree bottom-up
    levels: List[List[str]] = [leaf_hashes[:]]
    current_level = leaf_hashes[:]

    while len(current_level) > 1:
        next_level: List[str] = []
        for i in range(0, len(current_level), 2):
            left = current_level[i]
            right = current_level[i + 1] if i + 1 < len(current_level) else left
            parent = _sha256(left + right)
            next_level.append(parent)
        levels.append(next_level)
        current_level = next_level

    root_hash = current_level[0]

    return MerkleTree(
        case_id=case_id,
        root_hash=root_hash,
        leaves=leaves,
        levels=levels,
    )


def verify_bundle(
    tree: MerkleTree,
    evidence_items: List[Dict[str, Any]],
) -> Optional[int]:
    """Recompute the Merkle root from evidence items and verify.

    Returns:
        None if the bundle is valid; the 0-based index of the first
        tampered item if verification fails.
    """
    if len(evidence_items) != len(tree.leaves):
        return 0  # size mismatch indicates tampering

    for i, item in enumerate(evidence_items):
        recomputed_hash = _sha256(_canonical(item))
        if recomputed_hash != tree.leaves[i].data_hash:
            return i

    # All leaves match — recompute root
    recomputed_tree = build_merkle_tree(tree.case_id, evidence_items)
    if recomputed_tree.root_hash != tree.root_hash:
        return 0

    return None


def generate_qr_data(tree: MerkleTree) -> str:
    """Generate a JSON string suitable for encoding in a QR code.

    Contains the case_id, root_hash, leaf_count, and verification URL stub.
    The actual QR image generation requires the `qrcode` package (optional).
    """
    qr_payload = {
        "case_id": tree.case_id,
        "root_hash": tree.root_hash,
        "leaf_count": len(tree.leaves),
        "verify": f"kautilya://verify/{tree.case_id}/{tree.root_hash[:16]}",
    }
    return json.dumps(qr_payload, sort_keys=True)


def generate_qr_image(tree: MerkleTree, output_path: str) -> Optional[str]:
    """Generate a QR code PNG image for the Merkle root.

    Returns the output path if successful, None if qrcode is not installed.
    """
    try:
        import qrcode  # type: ignore
    except ImportError:
        return None

    qr_data = generate_qr_data(tree)
    img = qrcode.make(qr_data)
    img.save(output_path)
    return output_path
