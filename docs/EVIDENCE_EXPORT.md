# Evidence export bundle (MS-7)

## Using the export

1. Load or ingest a case and complete its analysis.
2. Complete the existing independent maker-checker approval for freeze candidates.
3. Sign in as a supervisor and open the Evidence screen.
4. In **Complete evidence bundle**, select **Export Case Bundle**.
5. Keep the downloaded ZIP unchanged for handover. Follow its `README_EVIDENCE.txt` to verify it.

Exporting does not approve candidates, send instructions to banks, or establish a bank hold. An unapproved case returns an actionable error instead of an incomplete bundle. The signing service must already have its certificate and private key configured using the project's existing signing setup. Demo certificates are suitable for demonstrations; they do not establish institutional authority.

## Bundle contents

| File | Purpose |
| --- | --- |
| `reports/*_freeze_letter.pdf` | Signed A4 freeze letters, one for every approved bank |
| `reports/*_refund_attribution.pdf` | Signed A4 refund attribution report |
| `reports/*_crypto_str.pdf` | Signed A4 crypto STR report |
| `reports/*_evidence_dossier.pdf` | Signed A4 evidence dossier |
| `transaction_ledger.csv` | Spreadsheet-safe normalized transaction records |
| `transaction_ledger.json` | Exact normalized values, without CSV formula escaping |
| `graph.png` | Server-rendered directed account graph with aggregated amounts |
| `graph.json` | Full identifiers and transfers behind the image |
| `audit_verification.json` / `.log` | Original audit chain headers and verification result |
| `merkle_proofs.json` / `merkle_proof.txt` | Machine-readable inclusion paths and a readable proof summary |
| `manifest.json` | File sizes, SHA-256 checksums, report metadata and Merkle root |
| `manifest_signature.pdf` | Signed attestation binding the manifest hash |
| `verify_bundle.py` | Standalone Python standard-library integrity verifier |
| `README_EVIDENCE.txt` | Verification procedure and scope |

The four report **types** may produce more than four PDFs when several banks have approved targets. The manifest attestation is an additional signed PDF.

## Verification

Use the reviewed verifier from the repository, or inspect the bundled copy before running it:

```powershell
python backend/kautilya/reports/bundle_verify.py path/to/Kautilya_Evidence_Bundle.zip
```

It verifies exact archive membership, byte sizes, SHA-256 checksums, Merkle inclusion proofs, and audit chain linkage and disclosed payload digests. It returns the manifest SHA-256. Validate the signature of `manifest_signature.pdf` against an independently trusted certificate and compare its printed manifest hash with this result. Validate every report's PDF signature separately. The Python verifier checks integrity; it does not itself establish signer trust or legal admissibility.

Only this case's audit payloads are disclosed. Other cases' original headers and digests remain to preserve global chain linkage; the withheld payloads cannot be independently recomputed. Other-case actor details are also excluded from the dossier's audit table. The export-success event is recorded after packaging and therefore is not inside that same snapshot.

## API and failure behavior

`POST /cases/{case_id}/reports/bundle` requires an authenticated supervisor and valid CSRF token. Success returns `application/zip`, an attachment filename, `X-Bundle-Sha256`, and `Cache-Control: no-store`.

- `403`: role or CSRF requirements not met.
- `404`: case missing.
- `409`: no approved freeze targets, broken audit chain, changed case during export, or graph too large.
- `503`: signing certificate or required export asset unavailable.

The graph renderer currently supports up to 250 accounts. Dense graphs can have overlapping edges; full records remain in JSON and CSV. Generation is synchronous and held in memory; large-scale deployments should move packaging to a bounded background job with expiring authenticated downloads. The frontend allows 180 seconds for a request and prevents repeated clicks while it runs.

## Implementation and checks

- Backend route: `backend/kautilya/api/report_routes.py`.
- Packaging: `backend/kautilya/reports/bundle.py`.
- Offline verifier: `backend/kautilya/reports/bundle_verify.py`.
- UI: `frontend/src/components/evidence/EvidenceAuditPanel.tsx`.
- Backend tests: `backend/tests/test_evidence_export.py` (signed A4 PDFs, contents, foreign-case privacy, tampering, audit failure, role and CSRF).
- Frontend tests: `frontend/src/__tests__/Screens6To11.test.tsx` (role gating, progress, duplicate prevention, actionable failure).
