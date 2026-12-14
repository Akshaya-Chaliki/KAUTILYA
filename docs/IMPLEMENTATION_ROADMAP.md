# Kautilya — ordered enhancement and implementation plan

Prepared: 12 December 2026

This is a checklist for implementation, not a claim that the tasks are complete. Follow the phases in order. Existing working features should be extended only where the acceptance criteria reveal a gap. No numerical hackathon score is guaranteed; the objective is a clear, reliable and demonstrably useful submission.

## 1. How to follow this plan

1. Create a branch and record the starting commit and test results.
2. Work on one phase at a time. Make each change independently reviewable.
3. Complete the phase's acceptance gate before starting a dependent phase.
4. Keep evidence: test output, a synthetic example, and a current screenshot or recording where UI behaviour matters.
5. Maintain a short change log: problem, change, verification, remaining limitation.
6. Treat estimates below as planning ranges for one developer familiar with the repository. They exclude external approvals, practitioner recruitment and unexpected defects.

### Recommended sequence

| Order | Phase | Priority | Depends on | Rough effort |
|---|---|---|---|---|
| 0 | Baseline and reproducibility | Required | None | Half–1 day |
| 1 | Correctness and interrupted-work recovery | Required | 0 | 2–4 days |
| 2 | Frontend clarity and accessibility | Required | 1 | 3–5 days |
| 3 | Case access and notification foundations | Required before Telegram | 1 | 2–4 days |
| 4 | Telegram companion MVP | Optional differentiator | 2, 3 | 3–5 days |
| 5 | Money-tracing and model validation | Required for strong claims | 1 | 2–5 days plus data access |
| 6 | Performance and deployment evidence | Required before scale claims | 3, 5 | 2–4 days |
| 7 | Local LLM assistance | Optional differentiator | 2, 3, 5 | 3–6 days plus evaluation |
| 8 | Final acceptance and judging package | Required | All selected phases | 1–2 days |

For a short deadline: complete 0–3, implement one minimal Telegram notification flow, then do 5 and 8. Defer LLM work and infrastructure expansion. Do not trade away a reliable demonstration to add more panels.

## 2. Phase 0 — establish a reproducible baseline

### Tasks

- [ ] Record the commit, Python/Node versions, operating system and dependency installation commands.
- [ ] Preserve existing work and use disposable authentication, case databases and certificates for tests.
- [ ] Run the backend test wrapper, frontend tests, strict TypeScript and production build.
- [ ] Run managed Playwright scenarios with distinct investigator and supervisor identities.
- [ ] Save failures with exact commands, logs and reproduction steps.
- [ ] Verify startup using a clean installation and explicitly configured absolute data paths.
- [ ] Confirm the core workflow remains usable without Telegram or a local model.

### Commands

From the repository root:

```powershell
python -B backend/scripts/run_checks.py
```

From `frontend/`:

```powershell
npm ci
npm test
npx tsc --noEmit --incremental false
npm run build
$env:KAUTILYA_E2E_MANAGED = '1'
npm run test:e2e
```

Inspect `frontend/playwright.config.ts` before browser tests. Use the configured browser and isolated test storage; install its browser dependency if missing. Do not point tests at an operational installation.

### Acceptance gate

- [ ] Current results are attached to the exact tested revision.
- [ ] Every failure has an owner and reproduction; no failure is hidden by weakening an assertion.
- [ ] A new developer can start the application and load a synthetic case from the written instructions.

Historical context: saved results include 66 frontend passes and a backend run with 318 passes plus one QR-decoding failure. These are starting evidence, not current acceptance results.

## 3. Phase 1 — correctness and recovery

### 1A. QR verification reliability

Files to inspect: `backend/kautilya/reports/formatting.py`, PDF construction, `backend/tests/test_reports.py`.

- [ ] Capture failing payloads, QR images, scanner versions and random seeds.
- [ ] Build a regression set spanning realistic report IDs, hashes and payload sizes.
- [ ] Test both generated PNGs and QR images rendered from exported PDFs at practical print sizes.
- [ ] Investigate symbol density, quiet zone, masking, scaling and decoder behaviour.
- [ ] Display a readable report identifier and content hash as a manual verification fallback.
- [ ] Verify altered documents fail integrity checks.

Done when supported verification paths decode the regression set consistently and failure is explicit. A passing isolated rerun is insufficient evidence that an intermittent defect is fixed.

### 1B. One risk policy throughout the UI

Files: `config.py`, API risk-policy responses, `frontend/src/components/forensic/primitives.tsx`, `ui/RiskMeter.tsx`, `graph/graphCardBuilder.ts`, alert and freeze components.

- [ ] Define one typed frontend classification helper or context driven by backend `RiskPolicyResponse`.
- [ ] Prefer explicit server `risk_level` where supplied; document fallback behaviour for legacy records.
- [ ] Remove independent numeric bands from pills, meters, tables, graph styles and letter text.
- [ ] Display policy version and explain that a score is a triage priority.
- [ ] Handle absent policy or invalid score as unavailable rather than quietly assigning Low.
- [ ] Test boundary values and a deliberately non-default threshold configuration.

Done when one account has the same band in every screen and report under the same policy version.

### 1C. Signing and dispatch recovery

Files: `MakerCheckerFreezePanel.tsx`, `freeze_request_routes.py`, `recovery/freeze_requests.py`.

- [ ] Add a Needs attention queue for `APPROVED` with incomplete work, `SIGNING_FAILED`, and partial dispatch failures.
- [ ] Include these requests in cross-case visibility for authorised supervisors.
- [ ] Show completed, pending and failed banks separately.
- [ ] Expose safe resume for interrupted approved states where backend rules permit it.
- [ ] Refresh request details after failures so the UI shows persisted progress.
- [ ] Keep the approved step distinct from fully signed and fully dispatched steps.
- [ ] Test crash/restart, duplicate clicks, concurrent retry, expired lease and partial bank completion.
- [ ] Preserve maker/checker separation on retries.

Done when a supervisor can discover and recover an interrupted request after restart without knowing its case ID, without duplicate signing or dispatch.

### 1D. Intake and money-state language

- [ ] Standardise: recorded loss, traced remaining, proposed freeze, bank-confirmed hold, verified repayment.
- [ ] Distinguish missing data from a confirmed zero.
- [ ] Explain source completeness, inferred fields, duplicate conflicts and timezone assumptions before case launch.
- [ ] Preserve original bytes and link calculation inputs back to source records.
- [ ] Keep synthetic/demo labels visible in case headers and exported demonstration artifacts.

Done when no approval, estimate or outbox action is described as completed recovery.

## 4. Phase 2 — frontend that is easy to understand

### 2A. Simplify the journey

- [ ] Choose one primary stage navigation: Intake → Trace → Review → Evidence.
- [ ] Replace duplicated navigation with a compact context-sensitive next action.
- [ ] Put optional intelligence modules behind a clearly labelled secondary group.
- [ ] Create a case overview: source status, key amounts, assignee, pending action and recent activity.
- [ ] Give investigator and supervisor different default overviews based on their tasks.
- [ ] Preserve active case/request context while switching screens.

### 2B. Improve each key screen

| Screen | Implement | Completion check |
|---|---|---|
| Intake | Clear demo/import choice, validation summary and rejected-row inspection | User knows what entered analysis |
| Alerts | Top two reasons, amount involved and Inspect action | User explains the flag without ML terminology |
| Graph | Selected route focus, persistent inspector, edge details and reset view | One victim-to-holding-account trail is easy to follow |
| Replay | Accessible previous/next controls and timestamp/transaction context | Understandable without animation |
| Freeze | Evidence checklist, draft preservation, explicit submission action | User knows what is submitted and who reviews it |
| Supervisor | Assigned reviews and Needs attention queue | No interrupted request disappears |
| Attribution | Separate traced shares and externally confirmed availability | Proposed share cannot be mistaken for paid refund |
| Evidence | Original files, analysis and action history grouped clearly | Reviewer finds supporting source quickly |
| Legal | Source, date, summary/verbatim status and warning near text | Curated text is not mistaken for certified authority |
| Copilot | Suggested supported questions and source-linked answers | Unsupported query produces a useful explanation |

### 2C. Design and accessibility checklist

- [ ] Standardise typography, spacing, radius, borders and shadows through tokens.
- [ ] Use readable body text around 14–16px; keep tiny type for secondary metadata.
- [ ] Use one principal accent and reserve status colours for meaningful state.
- [ ] Align money with tabular numerals and consistent currency formatting.
- [ ] Provide visible keyboard focus, meaningful labels and focus restoration after dialogs.
- [ ] Verify light/dark contrast and reduced-motion behaviour.
- [ ] Use distinct loading, empty, error, stale and unavailable states with appropriate recovery actions.
- [ ] Test 1366×768, 1440×900, 1920×1080, a narrow viewport and 200% zoom.
- [ ] Keep dense tables usable with clear horizontal scrolling and anchored context.

### Acceptance gate

Recruit 3–5 unfamiliar users. Ask them to open a case, explain an alert, trace funds, submit a proposal and identify whether money is actually bank-confirmed. Record task completion, time, wrong turns and terminology confusion. Set success targets before the session and report actual observations. Fix the most frequent confusion before adding visual decoration.

## 5. Phase 3 — access and notification foundation

Complete this before exposing case-related information through Telegram.

### 3A. Case authorisation

- [ ] Map an officer's job to explicit application permissions. Inspector rank does not automatically imply supervisor privileges.
- [ ] Define case ownership/assignment and supervisor access rules.
- [ ] Enforce case access in the backend for summaries, files, reports, graph data, requests and notifications.
- [ ] Test cross-user and cross-case access attempts, including guessed IDs and old links.
- [ ] Ensure account suspension, role changes and assignment removal take effect promptly.

### 3B. Domain events and notification outbox

Suggested new modules: `backend/kautilya/notifications/` and a database migration. Names are proposals; adapt them to the current storage design.

- [ ] Create events only after the underlying state transition succeeds.
- [ ] Design reliable event creation: atomic with the authoritative transition where possible; otherwise use a durable transition identifier and reconciliation rather than an unprotected second write across databases.
- [ ] Store event ID, request/case reference, recipient, event type, timestamp and minimum approved payload.
- [ ] Use a unique deduplication key for each recipient/event/channel.
- [ ] Deliver asynchronously so messaging failure never rolls back a valid investigation action.
- [ ] Implement bounded retries, backoff, dead-letter visibility and manual retry.
- [ ] Recheck current authorisation before sending queued case notifications.
- [ ] Record sent/failed status; Telegram acceptance is not proof of officer reading.

Suggested events: request submitted, returned, approved, signing failed, dispatch failed, bank acknowledgment recorded, review reminder due.

Done when repeated events do not create repeated routine notifications, failed delivery is observable and the core workflow works without internet.

## 6. Phase 4 — Telegram companion MVP

### Product scope

Use one bot with role-specific views. Start with private notifications, minimal task summaries and links to authenticated Kautilya screens. Keep final approval, signing, financial calculations and evidence downloads in the application.

| Investigator | Inspector acting as authorised supervisor |
|---|---|
| Submission receipt | New assigned review |
| Returned-for-correction alert | Review reminder |
| Decision available | Interrupted signing/dispatch alert |
| Bank acknowledgment status | Outstanding follow-up summary |
| My tasks | My review queue |

### 4A. Bot setup and configuration

- [ ] Create a development bot through BotFather using synthetic data only.
- [ ] Store the token in environment/secret storage; exclude it from source, logs and screenshots.
- [ ] Add a feature flag, disabled by default.
- [ ] Configure one update transport: long polling for a controlled development setup, or HTTPS webhook for a hosted service.
- [ ] For webhooks, validate `X-Telegram-Bot-Api-Secret-Token`; reject malformed/oversized updates.
- [ ] Restrict the MVP to private chats and needed update types.
- [ ] Plan token rotation and immediate disable/unlink controls.

### 4B. Secure account linking

Recommended flow:

```mermaid
sequenceDiagram
    participant O as Officer
    participant K as Authenticated Kautilya
    participant T as Telegram bot
    O->>K: Request Telegram connection
    K-->>O: Short-lived single-use link token
    O->>T: Start with link token
    T->>K: Validate token and Telegram user ID
    K-->>O: Confirm pending binding in dashboard
    O->>K: Confirm connection
    K-->>T: Binding active
```

- [ ] Generate a cryptographically random token; store its digest, expiry and initiating user.
- [ ] Make consumption atomic and single-use.
- [ ] Bind the stable Telegram user ID, not a mutable username.
- [ ] Require final authenticated in-app confirmation of the pending binding.
- [ ] Limit failed attempts and prevent linking one Telegram identity to conflicting active officer accounts.
- [ ] Provide `/unlink` and an in-app disconnect button.
- [ ] Revoke bindings when the officer is disabled; recheck roles and case assignments on every command.
- [ ] Audit linking/revocation without retaining the secret token.

Proposed tables: `telegram_link_tokens`, `telegram_bindings`, `notification_outbox`, `notification_attempts`. Use migrations, indexes and explicit retention. Do not put bot tokens or login credentials in message payloads.

### 4C. Minimal commands and notifications

- [ ] `/start`: linking/help and connection state.
- [ ] `/tasks`: authorised personal task counts and secure links.
- [ ] `/pending`: authorised supervisor review summary.
- [ ] `/help`: supported actions, privacy scope and support route.
- [ ] `/unlink`: revoke connection with confirmation.
- [ ] Add quiet-hours preferences and deduplicated reminders, with a documented urgent-event policy.

Example message:

```text
Kautilya — review required
Request: FRQ-1234
Status: awaiting supervisor review
Submitted: 12 minutes ago
[Open secure review]
```

Keep even case identifiers configurable: a deployment may permit only generic “You have a pending review” messages. Do not send victim names, full account numbers, statements, complaint text, passwords, TOTP codes or signed evidence by default.

### 4D. Secure dashboard links

- [ ] Link to an ordinary authenticated route, without bearer credentials in URLs.
- [ ] Require login/MFA and current case access after the link opens.
- [ ] Show stale/withdrawn/completed state accurately; old messages must not revive old actions.
- [ ] Restrict redirects to approved application origins.
- [ ] Ensure the phone can reach the configured deployment through its approved network/VPN; localhost links will not work from another device.

### 4E. Delivery worker

- [ ] Claim jobs safely with leases and bounded attempt counts.
- [ ] Respect rate limits and provider retry information.
- [ ] Persist Telegram message ID and delivery attempt metadata.
- [ ] Handle blocked bot, removed binding, invalid chat and expired permission.
- [ ] Define ambiguity handling for a timeout after Telegram may already have accepted a message. Do not promise exactly-once external delivery; prevent duplicate business actions regardless.
- [ ] Redact secrets and sensitive response content in logs.
- [ ] Expose notification health and failed-job count inside the application.

### 4F. Telegram acceptance tests

- [ ] Expired/reused link token rejected; wrong Telegram identity cannot claim it.
- [ ] Viewer cannot obtain supervisor tasks.
- [ ] Officer cannot query another case by changing an ID.
- [ ] Group chats and forged webhook calls are rejected.
- [ ] Duplicate updates are processed idempotently.
- [ ] Removing case access suppresses a queued notification.
- [ ] Telegram downtime does not block submission/approval.
- [ ] A public synthetic demo completes: submit → notify → authenticate → review → notify outcome.
- [ ] Message content contains only the approved minimal fields.

Telegram is an online companion to the local-first core. Ordinary bot messaging does not provide Secret Chat confidentiality. Review deployment suitability before using real institutional case information.

## 7. Phase 5 — prove money tracing and model quality

### 5A. Financial regression cases

- [ ] Create an unseen ledger with independently hand-calculated expected balances.
- [ ] Include multiple victims, splits, merges, loops, returned funds and unrelated funds.
- [ ] Test missing transactions/opening balances and require explicit uncertainty.
- [ ] Verify attributed shares reconcile after integer rounding.
- [ ] Verify adding unrelated funds does not inflate a victim's entitlement.
- [ ] Test duplicate conflicts, timezone offsets, same-time ordering and invalid amounts.
- [ ] If supporting paise, migrate all layers to integer minor units with currency metadata; update reports, persistence and APIs together.

### 5B. Active-model evaluation

- [ ] Identify the exact active API scoring path, features, weights and thresholds.
- [ ] Build an independent test split separated by case/time/network where feasible.
- [ ] Include legitimate high-throughput accounts as difficult negatives.
- [ ] Publish confusion matrix, precision, recall, false-positive rate, sample counts and threshold.
- [ ] Inspect errors by scenario and show limitations.
- [ ] Compare the deployed baseline with proposed ML improvements on the same held-out records.
- [ ] Complete the model card and explicitly distinguish synthetic evidence from operational validation.

Done when the presentation uses measured results for the deployed configuration and a reviewer can reproduce the calculations. Avoid borrowing research-model accuracy for the default API scorer.

## 8. Phase 6 — performance and deployment

- [ ] Measure transactions and distinct accounts separately; include high-degree and cyclic graphs.
- [ ] Test cold/warm case opening, upload, graph response, attribution, signing and report download.
- [ ] Measure p50/p95 latency, error rate, peak memory and queue delay on declared hardware.
- [ ] Exercise 1, 5 and 20 concurrent users where resources permit; publish actual outcomes.
- [ ] Set resource limits and return understandable messages when limits are exceeded.
- [ ] Paginate large tables and bound graph expansion before rendering enormous payloads.
- [ ] Move long-running work into durable jobs where measurements justify it.
- [ ] Validate backups and restoration of databases, source files, certificates and encryption keys together.
- [ ] Keep the current one-worker operating mode until shared-cache and transaction behaviour are validated.
- [ ] For a team deployment, evaluate a shared database, object storage and transactional outbox before adding worker replicas.

Done when capacity claims specify workload, hardware and measurement scope. The existing 100,000-transaction/42-account microbenchmark does not establish API concurrency or million-account readiness.

## 9. Phase 7 — one useful local LLM feature

### Start with “Explain this account”

The existing Ollama adapter is a stub. First implement one bounded, read-only explanation using verified account facts and source IDs.

- [ ] Define a drafter interface with timeout, cancellation and deterministic template fallback.
- [ ] Make host/model configurable and show availability without blocking the core app.
- [ ] Retrieve only facts the current user can access.
- [ ] Require structured output: summary, claims, source IDs and unresolved questions.
- [ ] Validate account/amount associations, transaction IDs and citation identity against case data.
- [ ] Treat imported text as untrusted data; never give document instructions tool authority.
- [ ] Keep balances, attribution, approvals and signing in deterministic code.
- [ ] Display the explanation as a draft with clickable evidence and officer feedback.
- [ ] Record model/template version and review outcome with appropriate retention.
- [ ] Measure factuality, unsupported claims, correction time, latency and peak memory.

Only after this passes should you add complaint extraction, multilingual assistance or broader natural-language query interpretation. Validate each separately. Schema-valid JSON and numeric allowlists alone cannot establish factual correctness.

Done when the feature helps users understand an account faster than the existing template, without unsupported claims on the evaluation set, and fails safely when the model is unavailable.

## 10. Phase 8 — final acceptance and presentation

### Release checklist

- [ ] All selected feature branches reviewed and integrated.
- [ ] Current backend/frontend/build/type checks pass at one revision.
- [ ] Current managed browser flow passes with two distinct users.
- [ ] No secrets or real case data in committed fixtures, logs or screenshots.
- [ ] Synthetic data and experimental capabilities are clearly labelled.
- [ ] Fresh screenshots and a short backup recording match the release.
- [ ] Model card, setup instructions and limitations match the actual code.
- [ ] Known issues have severity, owner and workaround.
- [ ] Demonstration works with Telegram/LLM disabled and explains their optional role.

### Five-minute demo

| Time | Action | Point to establish |
|---|---|---|
| 0:00–0:30 | Explain the complaint and supplied records | Clear problem |
| 0:30–1:15 | Show one alert and its evidence | Explainable prioritisation |
| 1:15–2:00 | Trace money and reconcile remaining funds | Financial correctness |
| 2:00–3:00 | Submit; receive optional Telegram alert; open secure review | Useful coordination |
| 3:00–4:00 | Separate supervisor approves; inspect signing/outbox/acknowledgment | Accountability |
| 4:00–4:40 | Verify evidence and show source linkage | Integrity |
| 4:40–5:00 | Present measured results and remaining limits | Credibility |

Do not demonstrate every optional panel. Choose one differentiator beyond the core workflow and explain its value clearly.

## 11. Progress tracker

| Phase | Status | Evidence / issue link | Completion date |
|---|---|---|---|
| 0 Baseline | Not started | — | — |
| 1 Correctness | Not started | — | — |
| 2 Frontend | Not started | — | — |
| 3 Access/events | Not started | — | — |
| 4 Telegram | Optional / not started | — | — |
| 5 Validation | Not started | — | — |
| 6 Scale | Not started | — | — |
| 7 Local LLM | Optional / not started | — | — |
| 8 Release/demo | Not started | — | — |

Suggested ticket format: user problem; affected modules; implementation steps; permission/data impact; acceptance criteria; test evidence; rollback behaviour.

## 12. References and scope

- Current project review: `../KAUTILYA_FRESH_REVIEW_2026-12-12.readme`.
- Existing readiness notes: `JUDGING_READINESS.md`.
- Telegram Bot API: https://core.telegram.org/bots/api — transports, webhook secret and messaging API.
- Telegram bot FAQ: https://core.telegram.org/bots/faq — update delivery options.
- Telegram privacy policy: https://telegram.org/privacy?setln=en — cloud-message handling.
- Ollama structured outputs: https://docs.ollama.com/capabilities/structured-outputs — schema-constrained generation.

Provider capabilities above were checked during the preceding discussion on 12 December 2026. Recheck relevant documentation when implementing. This document proposes work; it does not provision bots, send messages, change application code or certify readiness.
