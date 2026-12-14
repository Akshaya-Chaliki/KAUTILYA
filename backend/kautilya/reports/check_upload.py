"""Bounded verification of locally signed evidence, without extracting ZIP files."""
import io
import json
import zipfile

import pdfplumber

from kautilya.reports.bundle_verify import verify_archive
from kautilya.reports.signing import verify_pdf_bytes


def check_bundle(raw):
    source = io.BytesIO(raw)
    with zipfile.ZipFile(source) as archive:
        entries = archive.infolist()
        if len(entries) > 80 or sum(e.file_size for e in entries) > 64 * 1024**2:
            raise ValueError("Archive too large")
        if any(e.compress_type not in (0, 8) or e.flag_bits & 1 for e in entries):
            raise ValueError("Unsupported ZIP format")
        digest = verify_archive(source)
        manifest = json.loads(archive.read("manifest.json"))
        reports = manifest["reports"]
        if {r["report_type"] for r in reports} != {
            "freeze_letter", "refund_attribution", "crypto_str", "evidence_dossier"
        }:
            raise ValueError("Incomplete report set")
        paths = {r["path"] for r in reports}
        signature = "manifest_signature.pdf"
        if len(paths) != len(reports) or paths != {
            e.filename for e in entries if e.filename.endswith(".pdf") and e.filename != signature
        }:
            raise ValueError("Report index mismatch")
        for path in [signature, *sorted(paths)]:
            pdf = archive.read(path)
            result = verify_pdf_bytes(pdf)
            if not result.valid or not result.intact or not result.trusted:
                raise ValueError("Signature verification failed")
        with pdfplumber.open(io.BytesIO(archive.read(signature))) as document:
            lines = document.pages[0].extract_text().splitlines()
            if digest not in lines or manifest["merkle_root"] not in lines:
                raise ValueError("Attestation mismatch")
        return {"valid": True, "trusted": True, "intact": True, "manifest_hash": digest,
                "summary": f"{len(paths)} signed reports, manifest signature, file hashes, Merkle proofs and audit links verified."}
