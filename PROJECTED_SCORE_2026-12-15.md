# Kautilya | Projected hackathon score

**90/100 · 15 December 2026 · Local Qwen3 4B edition**

This is an engineering estimate using the rubric below. No official judging rubric or panel results were supplied. The projection assumes a working synthetic demonstration on the same laptop. See the [project book](README.md) for installation, evidence handling and limitations.

## Scoring

| Criterion | Points | What a judge can inspect | Remaining uncertainty |
| --- | ---: | --- | --- |
| Problem and beneficiaries | 10/10 | Trace a loss through accounts, review a hold request and reconcile a response | Field impact still needs a pilot |
| Workflow completeness | 14/15 | Intake, graph, review, signed documents, simulated bank response and export | A real bank integration is outside the demo |
| Engineering | 14/15 | Financial calculations stay separate from drafting. Local failure returns the source records | No sustained concurrent workload test |
| AI usefulness | 13/15 | Six focused tasks, on-device inference, source inspection and numeric screening | One live summary cannot establish accuracy for all six tasks |
| Privacy and accountability | 13/15 | Officer role checks, CSRF, loopback inference, audit entries and human approvals | Case assignment boundaries and production controls need independent verification |
| Interface | 9/10 | Task-specific controls, account inspection, status and visible fallback | No new browser accessibility study |
| Demonstration | 9/10 | A measurable laptop demo with no GPU server dependency | A 46.7-second generation can interrupt a short pitch |
| Validation | 8/10 | Targeted backend and frontend checks and a production build | Full regression, field evaluation and long-running tests remain |
| **Projected total** | **90/100** | | |

## Evidence from this revision

- **35 backend tests passed** across `test_local_brief.py` and `test_block_a.py`, including an opt-in live call through the authenticated FastAPI test client. The other action checks used simulated inference.
- **12 frontend tests passed** across LocalBrief, Screens6To11 and useCaseDataLazy. The production TypeScript and Vite build passed. The frontend run emitted warnings, including duplicate keys in the existing evidence panel.
- **One live case summary** took 46,704 ms for the drafting stage. It preserved the ₹31,00,000 reported loss, ₹13,00,000 estimated recovery, 14 transfers, 13 accounts and six candidates. A separate fictional CLI example took about 23 seconds. Neither result estimates a percentile.
- No live bank message was required. No claim of field accuracy, legal certification or actual recovery follows from a synthetic example.

## A practical route to 95

These are conditional gains within this rubric. Award them only after producing evidence.

| Order | Demonstration or evaluation | Potential |
| --- | --- | ---: |
| 1 | Run a labeled set of at least 30 synthetic cases across all tasks. Include swapped amounts, missing records, misleading text and no legal match. Publish errors and fallback rates. | +2 AI |
| 2 | Test two officers with separate assigned cases. Prove the API denies cross-case reads and that audit metadata stays scoped. | +1 privacy |
| 3 | Rehearse a timed demo including cold start, a warm run and a stopped Ollama service. Show the same source facts even during failure. | +1 demonstration |
| 4 | Run the complete regression suite and a browser walkthrough from complaint intake to evidence export. Retain reproducible results and fix observed failures. | +1 validation |

**Target after validation · 95/100.** Actual judging may weight originality, presentation or field results differently.

## Suggested judging sequence

1. Load the synthetic case, open Copilot and start a summary. Keep the tab mounted while the model is working.
2. Explain how a transfer can pass through several accounts without increasing the original loss. Use the waiting time to explain why only an officer can approve a request.
3. Expand the sources, compare the recovery estimate with the ledger and inspect a candidate account.
4. Demonstrate a source-only response with Ollama stopped. Finish with the signed evidence bundle and a simulated bank response.
