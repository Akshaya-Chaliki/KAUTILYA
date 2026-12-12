"""Offline evidence bundle verifier.

Usage:
    python verify_bundle.py <tree_json> <evidence_json>

Recomputes the Merkle root from the evidence items and reports
the exact tampered item if verification fails.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kautilya.evidence.merkle import MerkleTree, MerkleLeaf, build_merkle_tree, verify_bundle


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: python verify_bundle.py <tree_json> <evidence_json>")
        sys.exit(1)

    tree_path = Path(sys.argv[1])
    evidence_path = Path(sys.argv[2])

    with open(tree_path, "r", encoding="utf-8") as f:
        tree_data = json.load(f)

    with open(evidence_path, "r", encoding="utf-8") as f:
        evidence_items = json.load(f)

    # Reconstruct tree from saved data
    leaves = [
        MerkleLeaf(
            index=l["index"],
            item_id=l["item_id"],
            data_hash=l["data_hash"],
            raw_data=None,
        )
        for l in tree_data["leaves"]
    ]

    # Build a fresh tree to get levels
    fresh_tree = build_merkle_tree(tree_data["case_id"], evidence_items)

    # Compare roots
    expected_root = tree_data["root_hash"]
    computed_root = fresh_tree.root_hash

    if computed_root == expected_root:
        print(f"✓ Bundle VERIFIED — root hash matches: {expected_root[:16]}...")
        print(f"  Case: {tree_data['case_id']}")
        print(f"  Items: {len(evidence_items)}")
    else:
        print(f"✗ Bundle TAMPERED — root hash mismatch!")
        print(f"  Expected: {expected_root[:16]}...")
        print(f"  Computed: {computed_root[:16]}...")

        # Find the tampered item
        saved_tree = MerkleTree(case_id=tree_data["case_id"], root_hash=expected_root,
                                leaves=leaves, levels=tree_data.get("levels", []))
        tampered_idx = verify_bundle(saved_tree, evidence_items)
        if tampered_idx is not None:
            # Actually compare against original leaves
            for i, item in enumerate(evidence_items):
                from kautilya.evidence.merkle import _sha256, _canonical
                recomputed = _sha256(_canonical(item))
                if i < len(leaves) and recomputed != leaves[i].data_hash:
                    print(f"  Tampered item index: {i} (item_id: {leaves[i].item_id})")
                    break
        sys.exit(1)


if __name__ == "__main__":
    main()
