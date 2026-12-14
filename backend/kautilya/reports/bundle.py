"""Case-scoped evidence export; all files generated from one copied case state."""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import zipfile
from copy import deepcopy
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

from kautilya.api.roles import Role
from kautilya.audit.log import audit_log
from kautilya.evidence.hash_chain import EvidenceHashChain
from kautilya.evidence.merkle import build_merkle_tree
from kautilya.reports.formatting import resolve_entity
from kautilya.reports.service import generate_report_pdf
from kautilya.reports.signing import get_signing_cert_fingerprint, sign_pdf_bytes


def _json(value):
    return json.dumps(value, indent=2, sort_keys=True, default=str).encode("utf-8")


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _graph_png(case):
    """Deterministic server-rendered topology, independent of browser viewport."""
    nodes = sorted(case["account_types"])
    if len(nodes) > 250:
        raise ValueError("Graph PNG export supports up to 250 accounts; narrow the case before exporting.")
    width, height = 2400, max(1400, len(nodes) * 26)
    image = Image.new("RGB", (width, height), "#f8fafc")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(Path(__file__).parent / "fonts/DejaVuSans.ttf"), 20)
    draw.text((40, 25), "Kautilya | Supplied transaction network | amounts in INR", fill="#0f172a", font=font)
    types = case["account_types"]
    groups = [[], [], [], []]
    for node in nodes:
        groups[0 if types[node] == "victim" else 3 if types[node] == "offramp" else 2 if types[node] in ("company", "control") else 1].append(node)
    positions = {}
    for column, group in enumerate(groups):
        for row, node in enumerate(group):
            positions[node] = (200 + column * 650, 130 + (height - 230) * (row + 1) / (len(group) + 1))
    edges = {}
    for txn in case["transactions"]:
        key = (txn.from_account, txn.to_account)
        edges[key] = edges.get(key, 0) + txn.amount
    for (source, target), amount in sorted(edges.items()):
        x1, y1 = positions[source]
        x2, y2 = positions[target]
        if source == target:
            draw.arc((x1 - 60, y1 - 90, x1 + 60, y1 + 20), 180, 520, fill="#64748b", width=3)
            continue
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        ux, uy = dx / length, dy / length
        end = (x2 - ux * 100, y2 - uy * 35)
        draw.line((x1, y1, *end), fill="#64748b", width=3)
        draw.polygon([end, (end[0] - 16 * ux + 7 * uy, end[1] - 16 * uy - 7 * ux), (end[0] - 16 * ux - 7 * uy, end[1] - 16 * uy + 7 * ux)], fill="#64748b")
        draw.text(((x1 + x2) / 2, (y1 + y2) / 2), f"{amount:,}", fill="#334155", font=font)
    for node, (x, y) in positions.items():
        draw.rounded_rectangle((x - 130, y - 33, x + 130, y + 33), radius=10, fill="white", outline="#4f46e5", width=3)
        draw.text((x - 118, y - 22), node[:22], fill="#0f172a", font=font)
        draw.text((x - 118, y + 2), types[node], fill="#475569", font=font)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


README = """KAUTILYA EVIDENCE EXPORT

Contents: four signed A4 report types (freeze letters are included for EVERY
approved bank), transaction ledger CSV, graph PNG, audit verification JSON/log,
Merkle inclusion proofs, a file manifest and a signed manifest attestation.
This is an evidence handover package. Admissibility and institutional authority
depend on external review; demo certificates are not institutional credentials.

VERIFICATION
1. Keep the original ZIP and its externally recorded SHA-256 unchanged.
2. Extract verify_bundle.py to a trusted working directory, review it, and run:
   python verify_bundle.py path/to/case_bundle.zip
   Python 3 standard library is sufficient. Do not run unreviewed scripts from
   untrusted senders. The same verifier is in the reviewed application source.
3. Validate manifest_signature.pdf using a PDF signature validator with an
   INDEPENDENTLY trusted signer certificate. Compare the printed manifest hash
   with the verifier output. A replaced ZIP can have self-consistent hashes;
   the signed attestation and independent trust anchor address substitution.
4. Validate each PDF signature and certificate chain independently. A4 reports
   cover freeze requests, refund attribution, crypto STR and evidence dossier.
   Signing an export does not dispatch a bank instruction or confirm a hold.
5. manifest.json lists exact byte sizes and SHA-256 hashes. Merkle proofs hash
   each canonical JSON {item_id, sha256, bytes}, sorted keys, compact separators,
   ASCII escaping. Parents hash concatenated hexadecimal child hashes in UTF-8;
   an unmatched final child is duplicated. Proof directions identify siblings.
6. audit_verification.json retains ORIGINAL global chain headers so links can
   be recomputed, but includes payloads ONLY for this case. Other payloads are
   withheld: their original data digests link the chain but cannot be independently
   checked against undisclosed records. This is not a new case-only chain.
7. transaction_ledger.csv is spreadsheet-safe: textual cells beginning with
   formula characters or control characters have a leading apostrophe added.
   transaction_ledger.json preserves exact normalized values for comparison.
   These are the accepted case records, not original bank-source authentication.
8. graph.png aggregates directed transfers; graph.json and the ledger preserve
   complete identifiers. Labels may be shortened and dense edges may overlap.

The Merkle tree covers content files; its own proof documents are covered by
manifest.json. manifest.json is bound by manifest_signature.pdf. Neither the
manifest nor its signature is recursively included in its own checksum list.
Keep a separate trusted copy of the manifest hash and signer fingerprint.
"""


def build_case_bundle(case_id, case, actor):
    # Never copy mutable agent objects or their locks into a snapshot.
    snapshot = deepcopy({k: v for k, v in case.items() if k != "supervisor"})
    if not snapshot.get("approved_accounts"):
        raise ValueError("Complete independent maker-checker approval before exporting signed freeze letters.")
    if audit_log.verify_integrity() is not None:
        raise ValueError("Audit chain integrity failed; export blocked.")
    get_signing_cert_fingerprint()  # Fail before generating anything if keys are missing.
    files = {"graph.png": _graph_png(snapshot), "README_EVIDENCE.txt": README.encode()}
    txns = [t.model_dump() for t in snapshot["transactions"]]
    files["transaction_ledger.json"] = _json(txns)
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=["txn_id", "from_account", "to_account", "amount", "timestamp", "channel"])
    writer.writeheader()
    for row in txns:
        writer.writerow({k: "'" + v if isinstance(v, str) and v and (v[0] in "=+-@\t\r\n" or v.lstrip().startswith(("=", "+", "-", "@"))) else v for k, v in row.items()})
    files["transaction_ledger.csv"] = stream.getvalue().encode("utf-8-sig")
    files["graph.json"] = _json({"accounts": snapshot["account_types"], "transfers": txns})
    approved = set(snapshot["approved_accounts"])
    banks = sorted({resolve_entity(item.account_id, False)["bank_name"] for item in snapshot["result"]["freeze_list"] if item.account_id in approved})
    if not banks:
        raise ValueError("No approved freeze candidates are available for signed export.")
    specs = [("freeze_letter", bank) for bank in banks] + [(kind, None) for kind in ("refund_attribution", "crypto_str", "evidence_dossier")]
    reports = []
    for index, (kind, bank) in enumerate(specs, 1):
        result = generate_report_pdf(kind, case_id, snapshot, Role.SUPERVISOR, actor=actor, bank_name=bank, sign=True)
        name = f"reports/{index:02d}_{kind}.pdf"
        files[name] = result.pdf_bytes
        reports.append({"path": name, "report_type": kind, "bank_name": bank, "report_number": result.report_number, "signer_fingerprint": result.cert_fingerprint})
    # Copy the chain under its lock so a concurrent append cannot split the view.
    with audit_log._lock:
        chain = EvidenceHashChain()
        chain.blocks = deepcopy(audit_log.chain.blocks)
    if chain.verify() is not None:
        raise ValueError("Audit chain integrity failed; export blocked.")
    blocks = []
    for block in chain.blocks:
        row = asdict(block)
        if row["payload"].get("case_id") != case_id:
            row.pop("payload")
        blocks.append(row)
    files["audit_verification.json"] = _json({"case_id": case_id, "valid_at_export": True, "chain_tip": chain.blocks[-1].block_hash if chain.blocks else "0" * 64, "blocks": blocks})
    files["audit_verification.log"] = f"PASS: original chain verified at export.\nBlocks: {len(blocks)}\nOnly this case's payloads disclosed. See JSON and README for verification scope.\n".encode()
    files["verify_bundle.py"] = Path(__file__).with_name("bundle_verify.py").read_bytes()
    items = [{"item_id": name, "sha256": _sha(raw), "bytes": len(raw)} for name, raw in sorted(files.items())]
    tree = build_merkle_tree(case_id, items)
    files["merkle_proofs.json"] = _json({"case_id": case_id, "root_hash": tree.root_hash, "leaves": [{"item": item, "siblings": tree.get_proof(i).siblings} for i, item in enumerate(items)]})
    files["merkle_proof.txt"] = (f"Case: {case_id}\nRoot SHA-256: {tree.root_hash}\nLeaves: {len(items)}\n\n" + "\n".join(f"{i}: {item['item_id']} SHA-256 {item['sha256']}" for i, item in enumerate(items)) + "\n\nFull inclusion paths are in merkle_proofs.json. See README_EVIDENCE.txt.\n").encode()
    manifest = {"schema_version": 1, "case_id": case_id, "exported_at": datetime.now(timezone.utc).isoformat(), "exported_by": actor, "state_revision": snapshot.get("state_revision", 0), "merkle_root": tree.root_hash, "reports": reports, "files": [{"path": name, "sha256": _sha(raw), "bytes": len(raw)} for name, raw in sorted(files.items())]}
    files["manifest.json"] = _json(manifest)
    attestation = io.BytesIO()
    canvas = Canvas(attestation, pagesize=A4)
    for y, line in [(790, "KAUTILYA - Evidence manifest attestation"), (755, "Case: " + case_id), (725, "Manifest SHA-256:"), (705, _sha(files["manifest.json"])), (670, "Merkle root:"), (650, tree.root_hash), (610, "Validate this PDF signature against an independently trusted certificate."), (590, "Demo certificates do not establish institutional authority.")]:
        canvas.setFont("Helvetica", 9)
        canvas.drawString(36, y, line)
    canvas.save()
    files["manifest_signature.pdf"], _, _ = sign_pdf_bytes(attestation.getvalue(), actor, "Evidence export manifest attestation")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, raw in sorted(files.items()):
            archive.writestr(name, raw)
    return output.getvalue()
