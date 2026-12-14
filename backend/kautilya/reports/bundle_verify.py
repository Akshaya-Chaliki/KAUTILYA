"""Standalone, standard-library verifier included in evidence ZIPs.

Usage: python verify_bundle.py case_bundle.zip
Cryptographic PDF signature trust must be checked separately as described in README.
"""
import hashlib
import json
import sys
import zipfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode()


def verify_archive(path):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Duplicate ZIP entries")
        manifest = json.loads(archive.read("manifest.json"))
        expected = {f["path"] for f in manifest["files"]}
        if set(names) != expected | {"manifest.json", "manifest_signature.pdf"}:
            raise ValueError("Missing or unexpected ZIP files")
        for entry in manifest["files"]:
            raw = archive.read(entry["path"])
            if len(raw) != entry["bytes"] or digest(raw) != entry["sha256"]:
                raise ValueError("File mismatch: " + entry["path"])
        proofs = json.loads(archive.read("merkle_proofs.json"))
        if proofs["root_hash"] != manifest["merkle_root"]:
            raise ValueError("Merkle root mismatch")
        proven = set()
        for leaf in proofs["leaves"]:
            item = leaf["item"]
            raw = archive.read(item["item_id"])
            if digest(raw) != item["sha256"] or len(raw) != item["bytes"]:
                raise ValueError("Merkle file mismatch: " + item["item_id"])
            current = digest(canonical(item))
            for sibling, direction in leaf["siblings"]:
                if direction not in ("L", "R"):
                    raise ValueError("Invalid proof direction")
                current = digest((sibling + current if direction == "L" else current + sibling).encode())
            if current != proofs["root_hash"]:
                raise ValueError("Invalid inclusion proof: " + item["item_id"])
            proven.add(item["item_id"])
        if proven != expected - {"merkle_proofs.json", "merkle_proof.txt"}:
            raise ValueError("Incomplete proof coverage")
        audit = json.loads(archive.read("audit_verification.json"))
        previous = "0" * 64
        for index, block in enumerate(audit["blocks"]):
            if block["index"] != index or block["prev_hash"] != previous:
                raise ValueError("Audit chain linkage failed")
            if "payload" in block:
                if block["payload"].get("case_id") != manifest["case_id"]:
                    raise ValueError("Unexpected case audit payload")
                if digest(canonical(block["payload"])) != block["data_digest"]:
                    raise ValueError("Audit payload mismatch")
            current = digest((previous + block["data_digest"] + block["timestamp"]).encode())
            if current != block["block_hash"]:
                raise ValueError("Audit block mismatch")
            previous = current
        if previous != audit["chain_tip"]:
            raise ValueError("Audit tip mismatch")
        return digest(archive.read("manifest.json"))


if __name__ == "__main__":
    try:
        manifest_hash = verify_archive(sys.argv[1])
        print("PASS: file hashes, Merkle proofs and audit linkage.")
        print("Manifest SHA-256: " + manifest_hash)
        print("NEXT: validate manifest_signature.pdf against an independently trusted certificate,")
        print("then compare its printed manifest SHA-256. This script does not establish signer trust.")
    except Exception as exc:
        print("FAIL: " + str(exc), file=sys.stderr)
        sys.exit(1)
