from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

from asn1crypto import x509 as asn1_x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign import fields, signers, validation
from pyhanko_certvalidator import ValidationContext

from kautilya.reports.setup_cert import (
    DEFAULT_CERT_DIR,
    get_signing_passphrase,
    resolve_cert_paths,
)


@dataclass
class SignatureVerificationResult:
    signed: bool
    valid: bool
    intact: bool
    trusted: bool
    signer_name: Optional[str]
    signer_subject: Optional[str]
    cert_fingerprint: Optional[str]
    reason: Optional[str]
    field_name: Optional[str]
    summary: str


def _load_p12_certificate_bytes(cert_path: Path, passphrase: str) -> Tuple[bytes, str]:
    pw_bytes = passphrase.encode("utf-8") if passphrase else None
    bundle = pkcs12.load_pkcs12(cert_path.read_bytes(), pw_bytes)
    if bundle.cert is None:
        raise ValueError("PKCS#12 archive contains no signing certificate")
    cert = bundle.cert.certificate
    der = cert.public_bytes(serialization.Encoding.DER)
    fp = cert.fingerprint(hashes.SHA256()).hex()
    return der, fp


def get_signing_cert_fingerprint(
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> str:
    base = Path(cert_dir) if cert_dir else DEFAULT_CERT_DIR
    p12_path, _ = resolve_cert_paths(base)
    if not p12_path.exists():
        raise FileNotFoundError(
            "Local demo signing certificate not found. Run 'python -m kautilya.reports.setup_cert' first."
        )
    pw = passphrase if passphrase is not None else get_signing_passphrase(base)
    _, fingerprint = _load_p12_certificate_bytes(p12_path, pw)
    return fingerprint


def sign_pdf_bytes(
    pdf_bytes: bytes,
    signer_name: str,
    reason: str,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> Tuple[bytes, str, str]:
    base = Path(cert_dir) if cert_dir else DEFAULT_CERT_DIR
    p12_path, _ = resolve_cert_paths(base)
    if not p12_path.exists():
        raise FileNotFoundError(
            "Local demo signing certificate not found. Run 'python -m kautilya.reports.setup_cert' first."
        )
    pw = passphrase if passphrase is not None else get_signing_passphrase(base)
    _, fingerprint = _load_p12_certificate_bytes(p12_path, pw)

    cms_signer = signers.SimpleSigner.load_pkcs12(
        pfx_file=str(p12_path),
        passphrase=pw.encode("utf-8") if pw else None,
    )
    if cms_signer is None:
        raise RuntimeError("Failed to initialize pyHanko signer from PKCS#12 bundle")

    writer = IncrementalPdfFileWriter(io.BytesIO(pdf_bytes))
    fields.append_signature_field(
        writer,
        fields.SigFieldSpec(sig_field_name="KautilyaSignature"),
    )
    meta = signers.PdfSignatureMetadata(
        field_name="KautilyaSignature",
        reason=reason,
        location="KAUTILYA Offline Investigation Desk",
        name=signer_name,
    )
    out = io.BytesIO()
    signers.sign_pdf(
        writer,
        signature_meta=meta,
        signer=cms_signer,
        output=out,
    )
    signed_bytes = out.getvalue()
    pdf_sha256 = hashlib.sha256(signed_bytes).hexdigest()
    return signed_bytes, fingerprint, pdf_sha256


def verify_pdf_bytes(
    pdf_bytes: bytes,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> SignatureVerificationResult:
    base = Path(cert_dir) if cert_dir else DEFAULT_CERT_DIR
    p12_path, _ = resolve_cert_paths(base)
    if not p12_path.exists():
        return SignatureVerificationResult(
            signed=False,
            valid=False,
            intact=False,
            trusted=False,
            signer_name=None,
            signer_subject=None,
            cert_fingerprint=None,
            reason=None,
            field_name=None,
            summary="No local signing certificate installed.",
        )

    pw = passphrase if passphrase is not None else get_signing_passphrase(base)
    cert_der, cert_fp = _load_p12_certificate_bytes(p12_path, pw)
    asn1_cert = asn1_x509.Certificate.load(cert_der)
    vc = ValidationContext(trust_roots=[asn1_cert], allow_fetching=False)

    reader = PdfFileReader(io.BytesIO(pdf_bytes))
    sigs = list(reader.embedded_signatures)
    if not sigs:
        return SignatureVerificationResult(
            signed=False,
            valid=False,
            intact=False,
            trusted=False,
            signer_name=None,
            signer_subject=None,
            cert_fingerprint=None,
            reason=None,
            field_name=None,
            summary="Unsigned draft PDF (no embedded cryptographic signature).",
        )

    emb = sigs[-1]
    sig_obj = emb.sig_object
    signer_name = str(sig_obj.get("/Name", "")) or None
    reason = str(sig_obj.get("/Reason", "")) or None
    field_name = emb.field_name

    status = validation.validate_pdf_signature(
        emb,
        signer_validation_context=vc,
    )
    subject = None
    if status.signing_cert is not None:
        subject = status.signing_cert.subject.human_friendly
    valid = bool(status.intact and status.valid and status.trusted)
    return SignatureVerificationResult(
        signed=True,
        valid=valid,
        intact=bool(status.intact),
        trusted=bool(status.trusted),
        signer_name=signer_name,
        signer_subject=subject,
        cert_fingerprint=cert_fp,
        reason=reason,
        field_name=field_name,
        summary=status.summary(),
    )


async def async_verify_pdf_bytes(
    pdf_bytes: bytes,
    cert_dir: Optional[Path] = None,
    passphrase: Optional[str] = None,
) -> SignatureVerificationResult:
    base = Path(cert_dir) if cert_dir else DEFAULT_CERT_DIR
    p12_path, _ = resolve_cert_paths(base)
    if not p12_path.exists():
        return SignatureVerificationResult(
            signed=False,
            valid=False,
            intact=False,
            trusted=False,
            signer_name=None,
            signer_subject=None,
            cert_fingerprint=None,
            reason=None,
            field_name=None,
            summary="No local signing certificate installed.",
        )

    pw = passphrase if passphrase is not None else get_signing_passphrase(base)
    cert_der, cert_fp = _load_p12_certificate_bytes(p12_path, pw)
    asn1_cert = asn1_x509.Certificate.load(cert_der)
    vc = ValidationContext(trust_roots=[asn1_cert], allow_fetching=False)

    reader = PdfFileReader(io.BytesIO(pdf_bytes))
    sigs = list(reader.embedded_signatures)
    if not sigs:
        return SignatureVerificationResult(
            signed=False,
            valid=False,
            intact=False,
            trusted=False,
            signer_name=None,
            signer_subject=None,
            cert_fingerprint=None,
            reason=None,
            field_name=None,
            summary="Unsigned draft PDF (no embedded cryptographic signature).",
        )

    emb = sigs[-1]
    sig_obj = emb.sig_object
    signer_name = str(sig_obj.get("/Name", "")) or None
    reason = str(sig_obj.get("/Reason", "")) or None
    field_name = emb.field_name

    status = await validation.async_validate_pdf_signature(
        emb,
        signer_validation_context=vc,
    )
    subject = None
    if status.signing_cert is not None:
        subject = status.signing_cert.subject.human_friendly
    valid = bool(status.intact and status.valid and status.trusted)
    return SignatureVerificationResult(
        signed=True,
        valid=valid,
        intact=bool(status.intact),
        trusted=bool(status.trusted),
        signer_name=signer_name,
        signer_subject=subject,
        cert_fingerprint=cert_fp,
        reason=reason,
        field_name=field_name,
        summary=status.summary(),
    )
