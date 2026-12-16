# Kautilya | Release update, 16 December 2026

**Revised engineering estimate: 93/100**. The original 89/100 assessment below is a historical baseline. These marks are a local assessment using the same categories. No judging panel has awarded a score.

| Criterion | Baseline | Updated | Evidence |
| --- | ---: | ---: | --- |
| Problem and beneficiaries | 10/10 | 10/10 | Synthetic investigation with an independently reconciled ledger |
| Workflow | 14/15 | 15/15 | Investigator proposal, supervisor acceptance and a signature-verified narrative in the exported dossier |
| Engineering | 14/15 | 15/15 | Reproducible concurrent read benchmark with latency, errors and memory |
| AI usefulness | 13/15 | 13/15 | Bank outcomes use deterministic records. Broader unseen-language evaluation remains |
| Privacy and accountability | 13/15 | 14/15 | Creator ownership, supervisor assignment, revocation, audit filtering and cross-case denial checks |
| Interface | 9/10 | 9/10 | Automated keyboard and reflow tests passed. Independent usability sessions remain |
| Demonstration | 8/10 | 8/10 | Worker crash and reconnection simulated. Live A100 recovery remains open |
| Validation | 8/10 | 9/10 | Approval regression and Chrome workflow passed. The full backend run needed fixture corrections and targeted reruns |
| **Total** | **89/100** | **93/100** | Conditional target of 96 with additional evaluation |

The [release verification guide](docs/RELEASE_VERIFICATION.md) covers the updated workflow, live Colab drill and usability test protocol. The [read benchmark](evaluation/concurrent_reads.json) completed 816 requests with zero failures. A separate burst of 100 unauthorized requests received the expected denials. These measurements use two sessions and small synthetic cases. They do not establish production capacity.

**Remaining evidence for 96** includes an unseen AI evaluation with no false bank outcomes, the real A100 recovery drill and five independent usability sessions. The previous findings below describe the state before the changes. The release guide takes precedence for operation.

---

## Pre-enhancement review

# Kautilya | Updated hackathon marks

**89/100 · 16 December 2026 · Senior engineering review**

Previous estimate **90/100** on [15 December](PROJECTED_SCORE_2026-12-15.md). Conditional target **95/100**. This is my estimate for a synthetic hackathon demonstration using the same eight categories. No official judging rubric was supplied.

[Full review](KAUTILYA_REVIEW.readme) · [Project book](README.md) · [Sample ledger](data/sample/transactions.csv)

## Why the score changed

The richer investigation tools, clickable evidence and bank-specific graph improve the demonstration. The updated review also uncovered a reproducible frontend test failure and an unsupported bank-status statement that passed the validator. The last reported live Colab worker exited unexpectedly. I reduced the demonstration mark by one point and held AI and validation marks steady until these issues are resolved.

| Criterion | Previous | Current | Basis |
| --- | ---: | ---: | --- |
| Problem and beneficiaries | 10/10 | 10/10 | Clear investigator, supervisor, bank and victim needs |
| Workflow completeness | 14/15 | 14/15 | Intake through evidence export, with signed bank materials. AI report text still needs a reviewed path into final documents |
| Engineering | 14/15 | 14/15 | Ledger reconciliation and integrity checks. Single-process pairing and a single generation slot limit scale |
| AI usefulness | 13/15 | 13/15 | Account follow-ups and cited explanations add value. A correct number can still accompany a false bank status |
| Privacy and accountability | 13/15 | 13/15 | Officer controls, short-lived pairing and a synthetic cloud path. Case-level isolation needs stronger evidence |
| Interface | 9/10 | 9/10 | Expandable sources, provider labels and guided tasks. Fresh accessibility and first-user trials remain |
| Demonstration | 9/10 | 8/10 | Live inference recovery and approval refresh need a repeatable walkthrough |
| Validation | 8/10 | 8/10 | Broader regression coverage, one repeatable frontend failure and limited live evaluation |
| **Total** | **90/100** | **89/100** | **Change of −1** |

## Checks completed for this review

- **Backend** — 57 passed, 1 skipped and 2 warnings in nine selected suites. The skipped test needs the live local Qwen3 4B model. The selection covers Colab, review checks, local briefs, Nexus, evidence export, dispatch, graph, risk policy and freeze lists.
- **Frontend** — 73 of 74 tests passed across 18 files. An isolated repeat of FreezeAndAlerts produced 9 passes and the same failure. These retries are excluded from the original total.
- **Approval refresh** — [FreezeAndAlerts.test.tsx, line 680](frontend/src/__tests__/FreezeAndAlerts.test.tsx#L680) expected one audit refresh after Verify & approve and observed zero. Check the delivery-mode fixture, enabled button, decision response and callback in that order. The assertion alone cannot establish that a real dispatch failed.
- **Money trail** — independently reconciled ₹31,00,000 in original outflows, ₹18,00,000 at the exit and ₹13,00,000 remaining. The latter is an estimate. A confirmed hold needs bank evidence.
- **AI review** — reproduced acceptance of a false “bank has secured” statement against an estimate-only row. See the full review for the input and proposed regression.
- **Scope** — simulated inference and mocked SMTP. No new live email, Colab recovery, deployment load test or independent bank verification was performed.

## Ordered route to 95

Each increase depends on evidence and stays within the available category marks.

| Order | Evidence required | Category | Gain | Running total |
| --- | --- | --- | ---: | ---: |
| 1 | Resolve the approval failure, verify the audit and outbox in a browser and pass the full frontend suite twice | Validation | +1 | 90 |
| 2 | Generate financial states from reviewed records and reject false confirmations across all providers on an unseen question set | AI usefulness | +1 | 91 |
| 3 | Demonstrate live Colab pairing, two questions, worker interruption, immediate ledger fallback and successful reconnection | Demonstration | +1 | 92 |
| 4 | Verify case assignment across officers, source links, reports, exports and stale sessions | Privacy and accountability | +1 | 93 |
| 5 | Complete a multi-user workload test with published p95 latency, memory, error rates and isolated sessions | Engineering | +1 | 94 |
| 6 | Have an independent reviewer approve a versioned narrative and verify the resulting signed bundle on an unseen case | Workflow completeness | +1 | 95 |

A possible 96th point belongs to interface quality. Have five first-time users complete the investigation and partial-hold workflow without coaching, including a keyboard-only trial. Record task times, errors and whether anyone mistakes an estimate for returned money.

## Reproduce the test runs

Run from the project root in PowerShell with the project dependencies installed.

```powershell
python -B -X utf8 backend/scripts/run_checks.py backend/tests/test_colab.py backend/tests/test_copilot_review.py backend/tests/test_local_brief.py backend/tests/test_nexus.py backend/tests/test_evidence_export.py backend/tests/test_dispatch_outbox.py backend/tests/test_graph.py backend/tests/test_risk_policy.py backend/tests/test_freeze_list.py -q --tb=short
Push-Location frontend
npm.cmd test -- --maxWorkers=2 --minWorkers=1
npm.cmd test -- FreezeAndAlerts --maxWorkers=1 --minWorkers=1
Pop-Location
```
