# Kautilya | Release verification

16 December 2026 · Synthetic data only

## Supervisor and investigator workflow

1. Open a case as an investigator. Copy its case ID. Supervisors retain oversight. An investigator can open their own case or a case a supervisor explicitly shares.
2. In Forensic Copilot, expand **Case briefing → Report drafts**. Choose an investigation, money trail, freeze request rationale, executive summary or evidence index. Check **Send the generated AI draft** and generate the draft. A source-only result cannot enter review. A bank response always uses the recorded evidence.
3. The supervisor selects **Open an assigned case for review** in intake and enters the same case UUID. In **Case briefing → Supervisor review** choose **Load pending narrative**. Compare each finding with the displayed source rows. Reject inaccurate text. To accept, check the review box and choose **Accept for dossier**.
4. Sign a fresh evidence dossier or export a fresh case bundle. Inspect the signed evidence dossier for the reviewed text, draft digest, author, reviewer, review time and cited sources. Existing PDFs remain unchanged. Acceptance has no authority to freeze funds or send mail.
5. The latest pending draft is scoped to its case and expires after 15 minutes. Restarting the API clears pending drafts. An accepted draft persists in SQLite. A changed case fingerprint excludes stale narrative text from future dossiers. Generate and review a replacement after a case change.
6. For another investigator, open **Manage additional investigators** and grant or revoke the named account. The creator keeps access. Legacy cases without an owner require an explicit grant. Viewers retain their separate masked role. Use one API worker because pending drafts and Colab pairing are process-local.

## Bank evidence

For bank status questions, Copilot reads the case records. Requested amounts, recorded amounts and differences come from server data. A reference and evidence digest are required for a recorded acknowledgment. Missing evidence must remain unknown. A recorded hold cannot establish repayment. Free text screening is conservative and can reject valid language. It cannot guarantee truth for arbitrary paraphrases or languages.

## Colab recovery drill

1. Use the updated [A100 notebook](../notebooks/Kautilya_A100.ipynb) in a fresh Python session. Its conservative configuration uses 8,192 context tokens, a single sequence and a GPU memory fraction of 0.78. The cause of the previously observed worker exit remains unknown.
2. After a test token succeeds, create a fresh code under Connect Colab and run the newly copied pairing cell. Use only synthetic data. Keep the private code out of screenshots and logs.
3. Ask about the reported loss and the reason Z was flagged. Capture the provider, source rows and total response time. A direct bank-status or sender answer is unsuitable for checking GPU inference.
4. Disconnect or stop the notebook. Verify that records remain available. A network interruption can take up to the configured timeout to detect. An engine error can signal failure immediately. If the worker exited, keep the first worker traceback, restart the Python session and reload the model.
5. Pair with a new code and repeat a question. Verify the Colab provider label. Record exact failures and timings. A simulated recovery run alone cannot validate this live drill.

## Performance

Run `python -B backend/scripts/benchmark_reads.py` from the project root with backend dependencies and psutil installed. This launches a disposable loopback server. See [measurements](../evaluation/concurrent_reads.json). Each concurrency level uses three bursts per route across two authenticated investigator sessions. The 100-client test measures concurrent requests, not 100 independently authenticated people. The sampled process RSS includes the client. Production throughput, concurrent writes, signing and inference remain unmeasured.

| Concurrent requests | Route | Requests | Failures | p50 ms | p95 ms |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | summary | 3 | 0 | 18.76 | 44.92 |
| 1 | graph | 3 | 0 | 19.81 | 28.76 |
| 10 | summary | 30 | 0 | 163.95 | 263.07 |
| 10 | graph | 30 | 0 | 195.6 | 282.25 |
| 25 | summary | 75 | 0 | 406.92 | 613.27 |
| 25 | graph | 75 | 0 | 402.18 | 648.6 |
| 100 | summary | 300 | 0 | 1423.85 | 3768.75 |
| 100 | graph | 300 | 0 | 2048.84 | 4403.91 |

Sampled peak RSS was 299.7 MiB. All 100 cross-case requests returned HTTP 403.

## Regression results

- The full backend run produced 337 passes, four failures and one optional live model skip. After updating the test users and granting explicit access, a focused rerun passed 31 tests with one live Qwen skip. This includes all four previous failures.
- The production build passed. Vitest reported 74 passes in each of two runs. Chrome passed the approval and accessibility walkthroughs in separate runs using disposable data and offline delivery.
- The Colab relay test simulates two answers, worker failure, fallback, rejection of the old code and successful re-pairing. It does not exercise the live GPU or relay.

## Accessibility and usability

The Chrome test exercises keyboard expansion, Space selection, focus progression and panel overflow at 390 and 720 CSS pixels. Width emulation is only a partial reflow check. Use a physical keyboard, browser zoom at 200% and a screen reader for the independent evaluation.

Give five first-time users the same tasks with a fictional case and no coaching. Ask them to find the largest intermediate balance, inspect its source, explain a partial hold, and identify whether any money has been returned. Include at least one keyboard-only run. Do not record names or credentials.

| Participant | Input method | Time | Tasks completed | Errors or assistance | Mistook estimate for repayment? |
| --- | --- | --- | --- | --- | --- |
| A | Pending | | | | |
| B | Pending | | | | |
| C | Pending | | | | |
| D | Pending | | | | |
| E | Pending | | | | |

Success criteria are completion without coaching, no confusion between estimate and repayment, reachable controls, visible focus and clear status announcements. Record failures before awarding the remaining interface point.
