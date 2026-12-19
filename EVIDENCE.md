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
