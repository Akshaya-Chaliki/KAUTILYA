# HWA26-YDAD | Phase 2 evidence

Use the [setup and reproduction steps](README.md#reproduce-the-evaluation) with the synthetic fixtures. The time ranges are a proposed five-minute recording plan. No final video has been verified. Screenshots illustrate earlier UI builds. Use the linked checks for current behaviour.

| Requirement | Implementation | Test and saved result | Screenshot | Planned time |
| --- | --- | --- | --- | --- |
| R1 - Extract records and trace money | [Parsers](backend/kautilya/ingestion/parsers.py), [filters](frontend/src/components/graph/TransferToolbar.tsx) | [Extraction test](backend/tests/test_phase2_extraction.py), [results](evaluation/phase2/extraction.json), [filter timing](evaluation/phase2/graph-filters.json) | [Money flow](docs/documentation/images/07-money-flow.png) | 0:00-1:00 |
| R2 - Rank accounts and explain scores | [Hybrid scorer](backend/kautilya/scoring/hybrid.py) | [Model tests](backend/tests/test_ml_scoring.py), [synthetic benchmark](evaluation/phase2/mule-metrics.json) | [Alerts](docs/documentation/images/06-alert-queue.png) | 1:00-2:00 |
| R3 - Offline investigation and reporting | [Offline runner](backend/scripts/run_offline.py), [reports](backend/kautilya/reports/service.py) | [Workflow test](backend/tests/test_investigation_flow.py), [offline run](evaluation/phase2/offline-run.md) | [Signed preview](docs/documentation/images/24-signed-letter-preview.png) | 2:00-3:00 |
| R4 - Access controls and audit | [Roles](backend/kautilya/api/roles.py), [admin audit](frontend/src/components/auth/AdminAudit.tsx) | [Security tests](backend/tests/test_admin_security.py), [coverage](evaluation/phase2/coverage.json) | [Viewer](docs/documentation/images/30-viewer-role.png) | 3:00-3:45 |
| R5 - Help and accessibility | [Workspace help](frontend/src/components/layout/WorkspaceHelp.tsx) | [Browser tests](frontend/e2e/maker_checker.spec.ts), [mobile checks](evaluation/phase2/mobile-accessibility.json) | [Theme](docs/documentation/images/29-dark-theme.png) | 3:45-4:30 |
| NFR - Reproducibility, performance and coverage | [Setup](scripts/setup.py), [coverage runner](backend/scripts/check_coverage.py) | [Clean start](evaluation/phase2/clean-start.md), [trail benchmark](evaluation/phase2/trail.json), [coverage](evaluation/phase2/coverage.json) | [Graph under test](docs/documentation/images/07-money-flow.png) | 4:30-5:00 |

R5 evidence covers selected accessibility and onboarding checks. Full interface translation and independent usability validation remain open. The performance evidence comes from the linked measurements. The graph screenshot alone cannot establish latency.

## Focused verification on the updated branch

Run from the checkout root after setup. Verify the checkout revision before comparing results.

| Scope | Command | Expected evidence |
| --- | --- | --- |
| R1 and R4 | `python backend/scripts/run_checks.py backend/tests/test_phase2_extraction.py backend/tests/test_admin_security.py -q` | Blank OCR output prompts rescanning. Oversized pages skip rendering above 16 million estimated pixels at 150 dpi. API responses prevent caching on success, denial and simulated audit failure. |
| R2 | [Independent metric checks](backend/tests/test_benchmark_evidence.py) and `python backend/scripts/evaluate_phase2.py` | Compare matched synthetic samples under rules-only and hybrid scoring. Check confusion counts for each seed. |
| R3 | `python backend/scripts/run_offline.py --check` | Verify offline workflow, signature, same-origin framing and browser response headers on the page and API. The socket guard does not disconnect the physical adapter. |
| R5 | `npm --prefix frontend test -- TransferToolbar trailFilters` | Open Amount by keyboard, check focus and linked validation feedback, then Escape to the trigger. |

The OCR error-path tests simulate empty output and generate a large page locally. They do not increase the measured OCR accuracy sample size.
