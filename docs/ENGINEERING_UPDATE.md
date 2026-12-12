# Kautilya engineering update — 10 December 2026

Kautilya is an offline investigation prototype for complaint intake, transaction tracing, proposed freeze requests, refund attribution and evidence export. It does not operate bank systems or establish guilt. This update prioritizes correctness and reviewable evidence over additional demonstration features.

## Correctness changes

- Investigative labels no longer affect behavioral risk features. Counterparty novelty needs a preceding observation window; without one it contributes zero. The API uses a transparent hand-weighted logistic baseline, not a calibrated fraud probability. Its explanation contains contributions from that exact scoring function in log-odds. The legacy `shap_value` field is a compatibility name, not a claim that these terms are SHAP values.
- Old ML artifacts cannot be loaded against the new feature schema. Research model evaluation is separate from the deployed API baseline. Synthetic case splits do not establish real-world performance, temporal generalization or operational accuracy.
- Recovery estimates and freeze candidates use victim-attributed proceeds. Unrelated money remains unattributed in both traced and proportional allocations. Returned proceeds retain provenance instead of becoming fresh victim loss when transferred again.
- The ledger currently supports exact whole rupees. Fractional currency is rejected for review rather than silently truncated. A system-wide migration to paise remains necessary before importing general banking ledgers.
- Missing complaint dates, channels and accounts are not invented. Incomplete narratives need review and a completed CSV before case creation. OCR supports an explicit six-column format and reports transcription uncertainty; arbitrary scanned-bank layouts still require review.
- Original uploaded complaint, CSV and PDF bytes are retained with SHA-256 digests. Authenticated source manifests and non-viewer downloads are available under `/cases/{id}/sources`. This proves retained-byte integrity, not source authenticity.

## Approval and bank outcomes

The direct `/freeze/approve` and case `approve-all` routes return HTTP 410. A separately authenticated maker submits an immutable snapshot; a supervisor reviews and approves it. Database state transitions acquire a write transaction before reading status to prevent two reviewers winning the same transition.

Signed letters and local outbox packets are requests. They do not start a bank hold or count as recovered funds. A separate supervisor form records an externally verified bank reference, confirmation date, per-account amounts and the acknowledgment PDF. It is explicitly an officer attestation, not an automated bank integration. Confirmed amounts may not exceed requested amounts. Refund completion remains a separate future integration; approval does not increment resolved-case counts.

Self-signed demonstration certificates prove consistency with the local demo trust root. They are not independent institutional identity credentials. The configurable legal workflow still needs jurisdiction-specific legal review before operational use.

## Honest demonstrations

- Geographic evidence defaults to unknown. The map's optional illustrative mode visibly labels synthetic locations and corridors.
- Nexus is a local, single-process demonstration. It uses HMAC-SHA256 with an ephemeral key or configured secret; shared identifiers are masked and graph keys are opaque. It is not a deployed federation, private-set-intersection protocol, or proof of jurisdictional isolation.
- Existing sample identities, crypto watchlists and saved screenshots are synthetic demonstrations. Historical screenshots may show superseded scores and labels.

## Performance and persistence

Behavioral feature extraction indexes credits and debits once. What-if simulation updates balances incrementally. Graph path traversal has depth, result and expansion limits; large-graph betweenness uses deterministic sampling. Path views are samples, not exhaustive forensic search results. Account metadata now survives database rehydration.

Optional analysis failures no longer prevent the main case from loading; hydration uses a generation guard against stale results. Vendor chunks and local font assets improve frontend delivery. CI runs frontend unit tests and the production build alongside backend checks.

Run one API worker. Process-local case caches, cross-store signing/outbox operations and the audit writer still need transactional redesign for multi-worker deployment. For a district-scale deployment, use PostgreSQL with row versions, durable jobs, object storage, a transactional outbox, case-level authorization and observed load tests. Kubernetes is not required to validate the prototype.

`backend/scripts/benchmark_core.py` records timings for indexed features, provenance and what-if calculations. These kernel measurements do not establish end-to-end API concurrency, ingestion throughput, memory bounds or million-transaction readiness. Inspect `evaluation/core_benchmark.json` for the measured scope.

## Reproducible checks

1. Run `python backend/scripts/run_checks.py` from the repository root. It isolates test credentials/certificates and restores sample CSVs after testing.
2. Run `npm test` and `npm run build` in `frontend`.
3. Run `python backend/scripts/train_models.py` and `python backend/evaluation/evaluate.py` for the synthetic research pipeline; retain failures and actual metrics rather than imposing target scores.
4. Run the managed Playwright flow with two distinct users; inspect screenshots and downloaded PDFs.
5. Verify an exported evidence bundle independently, alter one item, and confirm verification fails.

## Four-minute judging demonstration

Import an unseen complete ledger and show its retained source digest. Trace victim funds and explain one risk score using the actual contributing terms. Add an unrelated transfer and demonstrate that the victim's entitlement is unchanged. Submit a request as the investigator, then sign it as a different supervisor. Show the local outbox and the separate bank-acknowledgment step. Finish with signed-PDF verification and a failed tamper check.

The path to a defensible 90+ score also needs practitioner feedback, real independently held-out data, load measurements, jurisdiction-specific policy review and a reliable live demonstration. Code changes alone cannot guarantee a judge's score.
