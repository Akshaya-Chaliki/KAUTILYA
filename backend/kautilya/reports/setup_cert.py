from __future__ import annotations

import argparse
import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Tuple

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

DEFAULT_CERT_DIR = Path(
    os.environ.get("KAUTILYA_CERT_DIR")
    or str(Path(__file__).resolve().parent / "certs")
)
CERT_FILENAME = "kautilya_demo_signer.p12"
PASSPHRASE_FILENAME = ".passphrase"


def _effective_cert_dir(cert_dir: Path | None = None) -> Path:
    if cert_dir is not None:
        return Path(cert_dir)
    env_dir = os.environ.get("KAUTILYA_CERT_DIR", "").strip()
    return Path(env_dir) if env_dir else DEFAULT_CERT_DIR


def resolve_cert_paths(cert_dir: Path | None = None) -> Tuple[Path, Path]:
    base = _effective_cert_dir(cert_dir)
    return base / CERT_FILENAME, base / PASSPHRASE_FILENAME


def get_signing_passphrase(cert_dir: Path | None = None) -> str:
    env_pw = os.environ.get("KAUTILYA_CERT_PASSPHRASE")
    if env_pw:
        return env_pw
    _, pw_path = resolve_cert_paths(cert_dir)
    if pw_path.exists():
        return pw_path.read_text(encoding="utf-8").strip()
    return ""


def setup_demo_certificate(
    cert_dir: Path | None = None,
    passphrase: str | None = None,
    force: bool = False,
) -> Tuple[Path, str]:
    base = _effective_cert_dir(cert_dir)
    base.mkdir(parents=True, exist_ok=True)
    p12_path, pw_path = resolve_cert_paths(base)

    if p12_path.exists() and not force:
        existing_pw = passphrase or get_signing_passphrase(base)
        cert = pkcs12.load_pkcs12(
            p12_path.read_bytes(), existing_pw.encode("utf-8") if existing_pw else None
        ).cert.certificate
        fp = cert.fingerprint(hashes.SHA256()).hex()
        return p12_path, fp

    secret_pw = (
        passphrase
        or os.environ.get("KAUTILYA_CERT_PASSPHRASE")
        or secrets.token_urlsafe(24)
    )

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    now = datetime.now(timezone.utc)
    subject = issuer = x509.Name(
        [
            x509.NameAttribute(NameOID.COUNTRY_NAME, "IN"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "KAUTILYA Offline Forensics Demo"),
            x509.NameAttribute(
                NameOID.COMMON_NAME,
                "KAUTILYA Demo Signing Authority (Synthetic)",
            ),
        ]
    )
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(private_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=3650))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                content_commitment=True,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(
            x509.SubjectKeyIdentifier.from_public_key(private_key.public_key()),
            critical=False,
        )
        .sign(private_key, hashes.SHA256())
    )

    p12_bytes = pkcs12.serialize_key_and_certificates(
        name=b"kautilya-demo-signer",
        key=private_key,
        cert=cert,
        cas=None,
        encryption_algorithm=serialization.BestAvailableEncryption(secret_pw.encode("utf-8")),
    )
    p12_path.write_bytes(p12_bytes)
    if not passphrase and not os.environ.get("KAUTILYA_CERT_PASSPHRASE"):
        pw_path.write_text(secret_pw, encoding="utf-8")

    fingerprint = cert.fingerprint(hashes.SHA256()).hex()
    return p12_path, fingerprint


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate local self-signed demo certificate for KAUTILYA PDF signatures"
    )
    parser.add_argument("--cert-dir", type=Path, default=None)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    p12_path, fp = setup_demo_certificate(cert_dir=args.cert_dir, force=args.force)
    print(f"Generated local demo signing certificate: {p12_path}")
    print(f"SHA-256 fingerprint: {fp}")


if __name__ == "__main__":
    main()
