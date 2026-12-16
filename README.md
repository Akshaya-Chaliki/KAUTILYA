# Kautilya | Financial investigation project book

**Trace reported losses, review freeze requests, reconcile bank responses and hand over verifiable evidence.**

[Run the project](#quick-start) · [Walk through a case](#follow-the-money) · [Read the dashboard](#live-metrics) · [Bank demo](#bank-demo) · [Capacity](#capacity-and-performance) · [Screenshot checklist](#screenshot-plan)

> **December 2026 · Local investigation prototype**
> The core investigation runs locally after setup. The optional Gmail demonstration sends real messages to controlled inboxes. The bank portal simulates responses. Kautilya cannot move money, enforce a bank hold, establish guilt or authorize a refund.

## Release overview

**16 December 2026 · [93/100 engineering estimate](PROJECTED_SCORE.md)**

The previous estimate was 89/100. Four improvements earned one point each in the project rubric. The [full review](KAUTILYA_REVIEW.readme) explains the conditional 96/100 target. A live Colab recovery drill, an unseen financial-language evaluation and five independent usability sessions remain open. No official judging result has been issued.

| Improvement | What to try | What was verified |
| --- | --- | --- |
| Workflow | [Submit a narrative for review](#reviewed-ai-narratives) | The exported dossier included the reviewed text and passed signature verification |
| Engineering | [Inspect concurrent reads](#concurrent-read-benchmark) | 816 successful reads across two authenticated sessions |
| Access control | [Share a case](#case-access-and-assignment) | Ownership, grant, revocation and reload checks passed. All 100 unauthorized reads were denied |
| Validation | [Review test results](#release-test-results) | Chrome covered approval, outbox refresh, signed PDF download and bank confirmation |

**Choose a launch path.** The [local review build](http://127.0.0.1:5176/) serves the compiled UI and API together while that process runs. For a fresh installation or emailed bank invitations, use [Quick start](#quick-start). Invitations open the frontend on port 5173.

## Contents

**Release verification** | [Officer assignments, reviewed AI narratives, recovery and accessibility](docs/RELEASE_VERIFICATION.md) | [Concurrent read measurements](evaluation/concurrent_reads.json)

**Judge's review** · [Current marks and validation plan](PROJECTED_SCORE.md) · [Full engineering review](KAUTILYA_REVIEW.readme)

**Copilot** · [Local Qwen3 4B](#local-case-briefing) · [Optional Colab A100 demo](#optional-colab-a100-demo)

| Chapter | What you will learn |
| --- | --- |
| 1 · [Problem and solution](#problem-and-solution) | Why following money through several accounts requires more than adding debits |
| 2 · [Users and beneficiaries](#users-and-beneficiaries) | Who can investigate, approve, respond and review |
| 3 · [Investigation workflow](#investigation-workflow) | How intake, evidence, decisions and recovery fit together |
| 4 · [Follow the money](#follow-the-money) | A worked ₹31 lakh case covering all 14 transfers |
| 5 · [Live metrics](#live-metrics) | What changes on screen and where each number comes from |
| 6 · [Screen guide](#screen-guide) | What to inspect in each workspace |
| 7 · [Scoring and intelligence](#scoring-and-intelligence) | How Kautilya prioritizes leads and explains scores |
| 8 · [Approval and bank responses](#approval-and-bank-responses) | The seven checks, signing workflow and hold lifecycle |
| 9 · [Victim restitution](#victim-restitution) | How the two calculation methods and confirmed balances differ |
| 10 · [Evidence and reports](#evidence-and-reports) | What is signed and how to verify a handover |
| 11 · [Architecture](#architecture) and [repository map](#repository-map) | Application layers, storage and important files |
| 12 · [Quick start](#quick-start) and [bank demo](#bank-demo) | Local credentials, signing, startup and optional Gmail |
| 13 · [Input formats](#input-formats) and [API map](#api-map) | Accepted data and major endpoints |
| 14 · [Capacity and performance](#capacity-and-performance) | Measured results, limits and gaps |
| 15 · [Testing and operations](#testing-and-operations) | Reproducible checks, troubleshooting and data handling |
| 16 · [Demonstration script](#demonstration-script) and [screenshot plan](#screenshot-plan) | How to present and illustrate a case |
| 17 · [Future development](#future-development) | Priorities and acceptance criteria |

## Problem and solution

A victim reports a payment. By the time an investigator opens the statement, the money may have split across several accounts, merged with other victims’ proceeds and reached a cash-out point. Adding every transfer exaggerates the loss because the same rupee appears at multiple hops. Sending a freeze letter creates a second uncertainty. The bank may find less money than the statement suggests.

Kautilya reconstructs the supplied transactions, estimates which funds remain, ranks accounts for review and records the decisions made by investigators, supervisors and participating demo banks. At handover, the reviewer can compare the report with the ledger, source records, approval history and cryptographic evidence.

| Question | What Kautilya provides | What a person must verify |
| --- | --- | --- |
| What happened? | Chronological transfers, graph, replay and source digests | Completeness and authenticity of records |
| Where might funds remain? | Account balances, attributed proceeds and exit flows | Current bank balances |
| Which lead deserves attention? | Ranked alerts and contributing signals | Context, intent and conflicting evidence |
| Who approved action? | Independent sign-off, decision history and signed letters | Jurisdiction, lawful authority and scope |
| How much was held? | Bank responses, references, receipts and reviewed amounts | The bank’s identity and acknowledgment |
| What might each victim receive? | Two allocation methods with reconciliation | Release authority and actual payment |

**Why this matters now.** Fast digital transfers make chronology essential. Multiple payment channels complicate reconciliation. Several victims may share a single collector account. Officers need to explain both the route of the money and how much has actually been secured. A single investigation record helps them answer both questions without promising an unsupported recovery.

## Users and beneficiaries

| Participant | Main responsibilities | Access boundary |
| --- | --- | --- |
| Investigator · maker | Create a case, inspect leads, add reviewed citations, select targets and submit evidence | Cannot approve the request |
| Supervisor · checker | Review a peer’s submission, return or reject it, approve signing, monitor delivery, verify acknowledgments and export evidence | Cannot review their own submission |
| Viewer | Inspect permitted masked views and read-only case information | Cannot create cases, sign or dispatch |
| Demo bank recipient | Report full, partial or zero amounts for the addressed bank | Possession of a valid emailed link grants one response. This is separate from officer login |
| Independent examiner | Verify a received package and compare signatures | Needs an independently trusted signing certificate |
| Local operator | Provision identities, authentication keys, signing material and configuration | Operational responsibility outside the three application roles |

**Who benefits**

- Victims receive a clearer explanation of the difference between estimated recovery, confirmed holds and possible restitution.
- Investigators can prioritize leads and reconstruct the same transaction path during a review.
- Supervisors can check the submitted evidence, record decisions and identify stalled requests.
- Bank liaison staff can reconcile a specific letter to a reference and per-account amounts.
- Evidence reviewers can inspect the handover without access to the running application.
- Trainers can use fictional cases to demonstrate investigation procedures without connecting to a bank network.

### Case access and assignment

Investigators can open their own cases and cases a supervisor explicitly shares. The API checks case access for source files, graphs, Copilot, reports and dispatch records. Knowing the UUID alone grants no access.

1. **Supervisor** — Open the case and expand **Forensic Copilot → Case briefing → Supervisor review → Manage additional investigators**. Enter the investigator’s username and select **Grant case access**.
2. **Investigator** — In intake, expand **Open an assigned case for review**, enter the full case UUID and select **Open Copilot**. Loading a fresh demo creates a different case.
3. **Supervisor** — Use **Revoke case access** to remove an additional investigator. This does not revoke creator access or retract downloaded files.

Assignments persist in SQLite. Older cases without an owner require a supervisor grant for investigator access. Investigators cannot open supervisor statistics. Viewers retain separate masked views. Case sharing does not grant approval rights.

## Investigation workflow

```mermaid
flowchart TD
    A[Complaint and statements] --> B[Parse and validate records]
    B --> C{Enough reliable data?}
    C -->|No| D[Correct incomplete or invalid records]
    D --> B
    C -->|Yes| E[Build transaction graph and provenance ledger]
    E --> F[Review alerts, paths and exits]
    F --> G[Select targets and seal request]
    G --> H{Independent supervisor review}
    H -->|Return| G
    H -->|Reject| I[Record decision]
    H -->|Approve| J[Sign and dispatch bank letters]
    J --> K[Collect bank acknowledgments]
    K --> L{Verified positive amount?}
    L -->|No| M[Keep pending or review refusal]
    L -->|Yes| N[Record active holds]
    N --> O[Recalculate victim shares]
    J --> P[Export signed evidence]
    O --> P
```

An export captures one point in time. If a bank responds after the handover, preserve the original package and export a new version for the later decision.

## Follow the money

### Operation Golden Hour

Use the built-in synthetic sample or inspect [accounts.csv](data/sample/accounts.csv) and [transactions.csv](data/sample/transactions.csv). The sample has five victims, four intermediaries, two company accounts, one collector and one exit. The diagram labels show whole rupees.

```mermaid
flowchart LR
    V1 -->|800000| A1
    V2 -->|750000| A1
    V3 -->|600000| A2
    V4 -->|550000| A3
    V5 -->|400000| A4
    A1 -->|1000000| X[CO_X]
    A1 -->|500000| Y[CO_Y]
    A2 -->|500000| X
    A2 -->|100000| Z[Z · Collector]
    A3 -->|500000| Y
    A4 -->|350000| Y
    X -->|1200000| Z
    Y -->|950000| Z
    Z -->|1800000| OFF[OFFRAMP]
```

| Ledger time on 15 January 2024 | Transactions | Movement | Interpretation |
| --- | --- | --- | --- |
| 10:05 | T01–T05 · UPI | ₹31,00,000 leaves V1–V5 | Establish the original loss once |
| 10:40 | T06–T07 · NEFT | A1 forwards ₹15,00,000 to CO_X and CO_Y | Two victims’ funds split across destinations |
| 11:15 | T08–T11 · NEFT | A2, A3 and A4 forward ₹14,50,000 | A2 also routes ₹1,00,000 directly to Z |
| 14:00 | T12–T13 · RTGS | CO_X and CO_Y send ₹21,50,000 to Z | Paths converge at a collector |
| 16:30 | T14 · RTGS | Z sends ₹18,00,000 to OFFRAMP | The supplied trail ends here |

### Reconcile the ledger

| Account | Received | Forwarded | Arithmetic balance |
| --- | ---: | ---: | ---: |
| A1 | ₹15,50,000 | ₹15,00,000 | ₹50,000 |
| A2 | ₹6,00,000 | ₹6,00,000 | ₹0 |
| A3 | ₹5,50,000 | ₹5,00,000 | ₹50,000 |
| A4 | ₹4,00,000 | ₹3,50,000 | ₹50,000 |
| CO_X | ₹15,00,000 | ₹12,00,000 | ₹3,00,000 |
| CO_Y | ₹13,50,000 | ₹9,50,000 | ₹4,00,000 |
| Z | ₹22,50,000 | ₹18,00,000 | ₹4,50,000 |
| **Remaining** | | | **₹13,00,000** |

**₹31,00,000 original loss = ₹18,00,000 exited + ₹13,00,000 remaining.** The remaining share is 41.9%. Immediately after loading the case, confirmed holds total **₹0**. The graph has 13 nodes and 14 transfers.

A1 forwards about 96.8% of its inflow in 35 minutes and retains ₹50,000. Z retains ₹4,50,000. An investigator may prioritize A1 for behavioral review and Z for a bank inquiry. The highest-risk account and the account holding the most money can differ.

### How attribution works

1. Order accepted transactions by timestamp and identify victim sources and observed exits.
2. Track which victims contributed to each intermediate balance. Keep unsupported funds separate.
3. Carry the origin proportions into downstream transfers when money mixes. Returned proceeds retain their origin.
4. Calculate victim-associated amounts still present at intermediary accounts. Flag unsupported spending and discrepancies.
5. Round shares to whole rupees using largest remainders. Reconcile the result with verified balances.

An edge represents an observed transfer. It cannot establish ownership, intent or the current bank balance. An exit marks the limit of the available records.

## Live metrics

The example above is fixed. This README does not query a running server. The application retrieves the following metrics from the active case or local database. Check the case ID and refresh the relevant panel after changes.

| Metric | Live source | Interpretation |
| --- | --- | --- |
| Accounts and transactions | `GET /cases/{id}/summary` | Accepted records defining this investigation |
| Nodes, edges and top collector | `GET /cases/{id}/graph` | Concentration of money flows |
| Scores and contributing signals | `GET /cases/{id}/alerts` | Risk ranking under the active policy |
| Estimated remaining proceeds | `GET /cases/{id}/freeze-list` | Ledger-based estimate before bank verification |
| Delay leakage | `GET /cases/{id}/what-if/curve` | Difference between immediate and delayed simulations at 0, 2, 4, 6 and 8 hours |
| Pending reviews, signed reports and dispatches | `GET /supervisor/stats` | Counts spanning cases. One request can generate several letters |
| Bank responses | `GET /freeze-requests/{id}/bank-replies` | The open panel polls every 15 seconds until all invited banks respond |
| Confirmed pool and unresolved difference | `GET /cases/{id}/attribution` | Eligible recorded holds after deadline checks |
| Evidence integrity | `GET /cases/{id}/evidence` and `GET /audit/verify` | Recomputed integrity of available records |
| API and storage health | `GET /health` and supervisor-only `GET /db/status` | Service availability, SQLite integrity and row counts |

**Supervisor dashboard.** Compare `cases_total`, `pending_approvals_count`, `active_holds_count`, `total_recoverable_inr`, `total_frozen_inr`, `signed_letters_count`, `dispatched_packets_count` and `audit_chain_valid`. A stored report count can differ from the PDF count in a new ZIP. A closed case does not prove that a victim received payment.

**Inspect a live value.** Sign in through the frontend, open the browser Network panel, select the screen and inspect the authenticated JSON response. The [local API explorer](http://127.0.0.1:8000/docs) lists request and response schemas. Keep session cookies, headers and invitation URLs out of screenshots.

## Screen guide

| Workspace | First action | What to inspect |
| --- | --- | --- |
| Sign-in and enrollment | Enter password and complete TOTP | Confirm the active identity and role |
| Cases and intake | Load a preset or submit sources | Rejected rows, duplicates and conservation errors |
| Alert queue | Select a ranked lead | Feature contributions and supporting transactions |
| Money-flow graph | Follow a victim to Z | Splits, recurring recipients and balances |
| Account inspector | Open a graph node | Inflow, outflow, relationships and timing |
| Geographic view | Compare mapped routes with the ledger | Location metadata may be synthetic |
| Fund-trail replay | Advance one transfer at a time | Which balances changed and when |
| Network timeline | Compare accounts across time | Forwarding bursts and event order |
| Nexus | Compare two to four supported presets | Cross-case identifier matches and joint advisory |
| Crypto watchlist | Inspect an exit match | Matched entry and its evidence limits |
| Freeze and delay analysis | Compare immediate and delayed action | Which accounts still retain attributed funds |
| Checks and approvals | Open the sealed submission | Failed checks, signed letters and retry status |
| Bank portal | Open an invitation on the demo computer | Requested limits, reference and receipt |
| Victim Refunds | Compare traced and proportional methods | Confirmed shares and reconciliation gaps |
| Copilot | Generate a briefing or ask a case-specific question | Expand **Check sources** and compare the explanation with the ledger |
| Legal retrieval | Inspect the original passage | Source, version and relevance before citation |
| Evidence and Audit | Verify a document or export a package | Trust, integrity, custody links and scope |
| Supervisor overview | Review pending work and case totals | Requests awaiting an officer or bank |

## Scoring and intelligence

The default API uses a transparent logistic model. A score of 90 ranks an account for review. It does not mean a 90% probability of fraud.

| Signal | Calculation | Limitation |
| --- | --- | --- |
| Pass-through ratio | Outflow divided by inflow for funded accounts | Legitimate collection accounts can forward most receipts |
| Dwell time | Minutes from the latest preceding credit to the debit that takes cumulative qualifying outflow to half the observed inflow | Later deposits and missing records can change the result |
| Speed | `exp(-dwell_minutes / 120)` | No observed crossing contributes zero speed |
| Fan-in | Distinct senders divided by five, capped at one | Sender count alone cannot establish coordination |
| New counterparty | Novelty against an available historical window | No history means zero novelty contribution |

Weighted contributions and a bias form the log-odds. The logistic function converts that result to the displayed 0–100 scale. The legacy `shap_value` field contains explanation terms for the deployed formula. Read the [model card](backend/models/MODEL_CARD.md) and [scoring implementation](backend/kautilya/scoring/logistic_core.py).

Default bands are **low below 30**, **medium from 30 to below 50** and **high from 50**. Check `GET /risk-policy` for the configured thresholds.

### Related intelligence

- Entity resolution compares phone, device and IP identifiers plus director and address information. Shared identifiers are leads requiring corroboration.
- Company-age screening uses the earliest observed case transaction date. This matters for historical statements.
- Nexus compares selected presets using identifier tokens. Viewer scans use temporary case data. External police databases are outside the demo.
- The synthetic crypto watchlist provides examples of possible exit matches. A match cannot reveal transfers beyond the supplied records.
- Copilot and legal retrieval help explain calculations and locate passages. Check generated text against source material. Optional language-model settings appear in [.env.example](.env.example). The ledger, permission checks and bank decisions are independent of model output.

The [synthetic evaluation report](docs/evaluation_results.md) compares rules, logistic variants, XGBoost, Isolation Forest and a blend over five seeds. Its historical blended-model figures describe that experiment. They do not measure the current default API scorer or field performance. Re-evaluate after changing features, labels or thresholds.

## Local case briefing

Kautilya runs **Qwen3 4B through Ollama on the backend computer**. No college network, GPU server or cloud model key is needed. The React client calls FastAPI using the existing login and CSRF protection. Only the backend talks to Ollama. The question box opens first in **Forensic Copilot**. Expand **Case briefing** inside it to access the ten guided tools.

### Install and verify

1. Complete [Quick start](#quick-start) and install [Ollama for Windows](https://ollama.com/download/windows) on the backend computer. Open Ollama and a fresh terminal. Skip the installation and pull when the model is already listed.
2. Run the following commands from the repository root with the backend Python environment active.

```powershell
ollama list
ollama pull qwen3:4b
python -B -X utf8 backend/scripts/check_local_qwen.py
```

3. Keep these settings in the root `.env`. Restart the API after changing them. Keep the existing mail, certificate and authentication settings private.

```dotenv
OLLAMA_HOST=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b
```

4. Sign in as an investigator or supervisor, load a demo case, open **Copilot → Case briefing**, select **Case summary** and click **Generate brief**. Expand **Check sources**. Compare the two amounts against the recovery estimate. A potential recovery is an estimate. Bank confirmation and settlement are separate events.
5. Try **Money trail** with account Z in the demo case. Compare the displayed transaction IDs with the ledger and use **Inspect account** to follow the account into the graph.

### Ask a case question

Enter a question such as **Who sent money to Z in 24 hours?** or **Why is Z risky?** and choose **Run Query**. Officers see a local explanation alongside matching graph results. Viewers retain the restricted graph experience. For more targeted answers, include an account ID. For follow-ups, check the visible account focus and clear it to change scope. The model receives selected records, without a transcript of previous answers. History lets you rerun previous queries.

The server resolves supported graph questions first. Sender questions use a direct ledger answer with up to 12 senders and five transaction references per sender. They skip model inference and its performance counters. Other read-only questions use selected case facts, with up to two mentioned accounts and a bounded ledger excerpt. Local Qwen has a 640-token budget. The paired Colab notebook targets 150 to 260 words when supported, with up to 1,100 generated tokens and 6,000 characters. Inspect the full ledger before drawing conclusions. The write-verb filter may block questions mentioning restricted actions. Use the guided freeze rationale for that review.

### How Copilot chooses an answer

**Bank outcomes come from case records.** Recognized bank-status questions and the Bank responses tool bypass generation. The backend requires an acknowledgment reference, evidence digest and an integer amount within the requested range. Missing or inconsistent records are flagged. When no eligible request exists, Copilot labels candidate estimates separately. Manual notebook transfer directs bank-status questions back to Bank responses.

For example, a request for ₹4,99,999 with an acknowledgment of ₹2,50,000 leaves a difference of **₹2,49,999**. The backend calculates this difference. A hold alone does not establish that the victim received money.

```mermaid
flowchart TD
    A[Check session, role and case access] --> B{Question type}
    B -->|Bank outcome| C[Read requests and acknowledgment evidence]
    B -->|Exact senders| D[Return ledger entries and transaction IDs]
    B -->|Fictional complaint| E[Paired Colab extracts exact quotes]
    B -->|Explanation| F{Eligible demo paired?}
    F -->|Yes| G[Qwen3 32B draft with source IDs]
    G --> H{Citations and figures pass checks?}
    H -->|Yes| I[Show draft and expandable evidence]
    H -->|Rejected after retry or unavailable| J[Try local Qwen3 4B]
    F -->|No| J
    J -->|Valid| I
    J -->|Unavailable or invalid| K[Show records and reason]
```

### Optional Colab A100 demo

The default is local. The optional Colab connection sends the selected synthetic records and the question to your own notebook. Never enter real investigative data, confidential notes, banking credentials or personal information in this exercise. Use a paid interactive session with a positive compute balance and follow [Colab's runtime policies](https://research.google.com/colaboratory/faq.html).

The notebook uses `Qwen/Qwen3-32B-AWQ`, vLLM 0.10.2 and Transformers 4.56.2. The A100 configuration uses an 8,192-token context, GPU memory utilization target of 0.78, a 2,048-token batch limit and one sequence. The model-loading cell and pairing cell each generate a test token.

1. Use one FastAPI worker with the review build or the standard development setup. Load the built-in demo as an investigator or supervisor. Uploaded cases and viewers cannot pair.
2. Use your already-loaded A100 engine or initialize [Kautilya_A100.ipynb](notebooks/Kautilya_A100.ipynb) through the model-loading cell. Check that `engine` and `tokenizer` exist. Avoid loading a second copy.
3. In **Forensic Copilot → Connect Colab → Create pairing code**, copy the notebook cell, paste it into a new cell in the running notebook and execute it. Copy the private code separately and paste it into the hidden prompt. Never save the code in notebook source or share it.
4. Keep the new cell running. Both the laptop and notebook use outbound HTTPS to ntfy.sh. Creating a code opts into this third-party relay. It sees network metadata including IPs, timing and sizes. Kautilya encrypts messages with Fernet using separate keys per direction and requests [no caching or Firebase forwarding](https://docs.ntfy.sh/publish/). The notebook sees the decrypted demo inputs. Keep all questions fictional. No browser access to localhost from Colab is needed.
5. When the badge shows **Colab connected**, ask **What is the reported loss and how much is potentially recoverable?** Check for a **Colab · Qwen3 32B** answer, the ₹31 lakh reported loss, ₹13 lakh estimate and no claim of confirmed recovery. The displayed generation time excludes the browser round trip. Exact sender answers deliberately stay on the ledger.
6. Select **Disconnect**, then ask again to test local Qwen. Stop the cell and release the GPU after testing. Pairing expires 15 minutes after creation. Reloading the Copilot page requires a new pairing.

The API combines the [encrypted transport](backend/kautilya/copilot/relay.py) and [interactive cell](backend/kautilya/copilot/relay_cell.txt). Each eligible question or guided brief runs automatically after pairing. The API waits up to 80 seconds per generation after sending. It retries a rejected draft once. Run a freshly copied cell after updating the application. Missing or invalid replies fall back to local Qwen, then to records if necessary. If the relay is unavailable or rate limited, stop the cell and re-pair later or use **Manual transfer**. Model labels, reported performance and number screening are aids to human review. Verify every answer against the original records.

For reproducible checks, run `python backend/scripts/run_checks.py backend/tests/test_colab.py -q` and `python backend/scripts/check_colab_bridge.py`. The second check requires Playwright Chromium and exercises a simulated notebook with a real browser. It cannot confirm the permissions or GPU in your Colab tab.

### Recover a Colab session

| Symptom | Recovery |
| --- | --- |
| Missing vLLM | Run the notebook installation cell in the active GPU runtime. Restart the Python session if prompted, then load the model. |
| Missing `engine` or `tokenizer` | Run the model initialization cell and wait for its test token before pairing. |
| EngineCore exits unexpectedly | Save the earliest worker traceback. Restart the Python session, reload Qwen, then create a fresh code and run the newly copied pairing cell. |
| Prompt exceeds available context | Select a narrower account or evidence set. The relay reserves 1,100 tokens for output. |
| Relay unavailable | Check the provider label. Continue with local inference or the source records. Manual transfer is available for eligible questions. |

Ask why Z was flagged and open a source. After re-pairing, ask another explanatory question and confirm the Colab label returns. Exact sender and bank-status answers cannot verify GPU inference. The automated test simulated a worker crash and reconnection. Live recovery on the A100 remains unverified.

### Available actions

| Action | Inputs and evidence | Review question |
| --- | --- | --- |
| Case summary | Recovery totals, ledger size and candidate count | Does the narrative distinguish a reported loss from a possible recovery? |
| Complaint extraction | Fictional text in a paired session | Compare each verbatim phrase with the original. No case is created. |
| Money trail | One account, full inflow and outflow, first 48 matching ledger entries | Which transfers support the summary? Use the graph for the full path. |
| Risk factors | Score, flow features, unrelated senders and triggered rules | Which rules fired? A score alone cannot establish misconduct. |
| Supervisor brief | Case figures, approved and unapproved candidate counts, first queue entry | What still needs an officer's review? |
| Freeze rationale | One current freeze candidate, estimated amount and risk evidence | Is there enough evidence for a human reviewer to consider the request? |
| Legal search | Search phrase and up to three passages marked verified by the local corpus | Check the document, section and chunk ID against the source before relying on it. |
| Bank responses | Authorized requests, bank evidence references and integer amounts | Check a partial hold against the original signed request. Candidate estimates are shown separately when no dispatched record exists. |
| Cross-case links | Bridge count from the last Nexus preset scan in this session | Does the overlap need investigation? The aggregate expires in 15 minutes. |
| Report drafts | Six selectable narrative formats | Download the unsigned text with sources. Only a supervisor-reviewed narrative can be added to a new evidence dossier. |

### Review sequence for a Colab demo

1. Ask a case question and expand each E-numbered evidence reference. For a follow-up, check the selected account.
2. Review a synthetic complaint. Missing fields require manual verification. Exact quotes do not guarantee correct classification. Language accuracy has not been benchmarked.
3. Inspect the money trail and risk rules, then draft a freeze rationale and supervisor brief.
4. Read the verified legal passages, compare bank responses and check the Nexus preset summary separately.
5. Choose a report draft, verify each source and download the unsigned review copy.

Automatic Colab reviews require multiple cited lines. The backend checks IDs, numeric values, some units, account identifiers and selected unsupported assertions against each cited row. These checks cannot prove the meaning of a statement. Local and manual drafts use whole-record checks. Complaint extraction uses exact substring checks. Only synthetic demo data belongs in Colab.

### Reviewed AI narratives

An investigator can submit a generated narrative for independent review. Accepting text does not approve a freeze, sign a document or send an email.

```mermaid
flowchart LR
    A[Investigator generates draft] --> B[Supervisor checks source rows]
    B -->|Reject| C[Return to drafting]
    B -->|Accept| D[Save reviewed version in SQLite]
    D --> E{Case snapshot unchanged?}
    E -->|Yes| F[Include in new signed evidence dossier]
    E -->|No| C
    F --> G[Verify signature inside exported ZIP]
```

1. In **Case briefing → Report drafts**, choose **investigation**, **money trail**, **freeze request**, **executive summary** or **evidence index**. The sixth format, **bank response**, uses recorded evidence and stays outside the AI review queue.
2. Before generating, check **Send the generated AI draft to the supervisor**. Select **Generate brief**. A successful submission shows the digest prefix and case ID. Source-only results cannot enter review.
3. In a separate supervisor session, open the same UUID from intake. Under **Case briefing → Supervisor review**, select **Load pending narrative**. Compare the statements, accounts and amounts against the listed sources.
4. Select **Reject draft** or check the acknowledgment and choose **Accept for dossier**. Refresh after a replacement. Regenerate expired or stale drafts.
5. Sign a new dossier or [export a new bundle](#export-and-verify). Inspect the narrative, author, provider, reviewer, review time, SHA-256 digest and source rows. Verify the PDF signature. Earlier signed files stay unchanged.

**Version rules.** A new submission replaces the pending draft for that case. One API process can keep up to 100 pending drafts for 15 minutes each. Restarting clears the queue. The accepted version persists in SQLite and is omitted from future dossiers if the case snapshot changes. Rejecting a pending draft does not remove an earlier accepted version.

### Reliability and performance

- **Installed** means the local tag appears in Ollama. A real generation is required to verify inference. The refresh button checks again. Run `ollama ps` while generating to see model memory and CPU/GPU placement.
- **Source-only view** appears if the model is unavailable, busy, returns malformed or incomplete text, introduces an unsupported numeric token, or exceeds the output limit. Source records are capped at 6,500 UTF-8 bytes locally and 11,000 bytes when paired. Records over the local limit cannot fall back to local generation. An empty legal match displays a message without asking Qwen to invent an answer.
- The dashboard reports elapsed time, attempts, accepted drafts, source-only results and average time across all attempts for the current API process. Restarting resets these counters. Each worker allows one active briefing. The audit log records actor, case, task, mode and elapsed time. Brief generation does not persist the generated prose in the audit entry.
- The model download was about 2.5 GB. A CPU test on a 16 GB Windows laptop reported 3.9 GB model memory with 8,192 context tokens. A fictional command-line draft took about 23 seconds. Hardware load and prompt length affect latency. The client allows 430 seconds per automatic question or guided brief and the Ollama HTTP timeout is 180 seconds.
- Numeric screening cannot detect every error, including swapped amounts, missing facts and unsupported conclusions. Always compare the output with the source panel. Return to the ledger for larger trails. Use fictional data for demonstrations.

### Troubleshooting and checks

| Symptom | Action |
| --- | --- |
| Offline or missing model | Start Ollama, confirm `ollama list` includes `qwen3:4b`, then refresh the status. |
| Account selector is empty | Wait for graph and freeze data, then confirm the case has candidates for the chosen task. |
| Legal search has no matches | Try a shorter phrase and inspect the Legal workspace. Keep the verified-source filter. |
| No briefing panel | Confirm an active case, officer role and current frontend build. Restart the backend if the route returns 404. |
| Slow CPU | Close memory-heavy programs, wait for the current draft and retry. The ledger and existing query engine remain available. |

Run the targeted backend checks from the root. The live test uses a fictional demo case and requires Ollama. Omit the environment variable for mocked tests only.

```powershell
$env:KAUTILYA_TEST_QWEN = "1"
python -B -X utf8 backend/scripts/run_checks.py backend/tests/test_local_brief.py backend/tests/test_block_a.py -q
Remove-Item Env:KAUTILYA_TEST_QWEN
npm.cmd --prefix frontend test -- LocalBrief Screens6To11 useCaseDataLazy
npm.cmd --prefix frontend run build
```

## Approval and bank responses

### Seven checks before approval

| Gate | What must be true |
| --- | --- |
| Different maker and checker | The reviewer is independent of the submitter |
| Sealed snapshot hash | The submitted contents match their recorded digest |
| Case unchanged | The current case fingerprint matches the submission |
| Money conservation | The supplied flows reconcile |
| Audit chain | Recorded custody links verify |
| Merkle root | The evidence summary agrees with the reconstructed root |
| Investigator checklist | The maker recorded the required review items |

A failed check needs investigation. When the underlying records change, review the new state and submit an updated snapshot. The retired direct approval endpoints return HTTP 410.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED
    SUBMITTED --> UNDER_REVIEW
    UNDER_REVIEW --> RETURNED_FOR_CHANGES
    RETURNED_FOR_CHANGES --> DRAFT
    UNDER_REVIEW --> REJECTED
    UNDER_REVIEW --> APPROVED
    APPROVED --> SIGNING_FAILED
    APPROVED --> LETTERS_SIGNED
    SIGNING_FAILED --> LETTERS_SIGNED : Resume signing
    LETTERS_SIGNED --> DISPATCHED
    DISPATCHED --> HOLD_ACTIVE : Officer verifies positive amounts
    HOLD_ACTIVE --> EXTENDED
    HOLD_ACTIVE --> EXPIRED
    EXTENDED --> EXPIRED
```

**Supervisor rejection and bank refusal differ.** `REJECTED` is a review decision before approval. A bank reporting zero after dispatch creates a response on the dispatched request. It cannot create a positive hold. A dispatch failure leaves signed letters available for retry. Check the receiving inbox before retrying an ambiguous SMTP response.

### Bank interaction

```mermaid
sequenceDiagram
    participant I as Investigator
    participant S as Supervisor
    participant K as Kautilya
    participant B as Demo bank
    I->>K: Submit selected targets and evidence
    S->>K: Verify and approve
    K->>K: Check snapshot and sign letters
    alt Gmail demo and supported targeted bank
        K->>B: Letter, bank evidence PDF and one-use link
        B->>K: Reference, amounts and explanation
        K-->>B: Acknowledgment PDF
        K-->>S: Reported amounts awaiting review
    else Local outbox
        K-->>S: Save email packet locally
        S->>K: Provide independently obtained acknowledgment
    end
    S->>K: Verify receipt and record confirmed amounts
    K-->>I: Updated case and refund estimates
```

The bank proof PDF records the approved account’s transaction references, letter digest, snapshot digest, audit tip and Merkle root. The full investigation ZIP stays with the investigation team.

| Response | Amount rule | Next step |
| --- | --- | --- |
| Full | Every requested amount is matched | Review reference and receipt |
| Partial | Positive total below the requested total | Review the shortfall reason and account limits |
| Rejected | Every reported amount is zero | Review the refusal and decide whether further investigation is needed |

The portal rejects missing, extra, negative or excessive amounts. A shortfall requires a reason. Once all invited banks reply, the supervisor imports the figures and checks the combined evidence. Confirmation requires a reference, a non-future date, a readable PDF and a positive amount on at least one account. The imported date defaults to the earliest reply. Verify it against the actual acknowledgment.

Hold tracking uses an initial 90-day software window, a 15-day notice lead and up to 90 extension days. These are [application settings](backend/kautilya/recovery/deadlines.py). Independently verify the applicable procedure and any legal direction.

## Victim restitution

| Pool | Basis | Purpose |
| --- | --- | --- |
| Ledger estimate | Victim-associated proceeds remaining in the records | Investigative planning |
| Confirmed pool | Positive officer-recorded holds still eligible after deadline checks | Review of possible distributions |

**Traced allocation** follows each victim’s contribution to the funds at each account. **Loss pro rata** distributes the attributable pool according to each victim’s share of the loss. Unrelated funds stay outside the calculation. For confirmed allocations, each account’s verified amount caps the attributable money.

| Sample victim | Original loss | Traced estimate | Loss pro rata estimate |
| --- | ---: | ---: | ---: |
| V1 | ₹8,00,000 | ₹3,24,397 | ₹3,35,484 |
| V2 | ₹7,50,000 | ₹3,04,122 | ₹3,14,516 |
| V3 | ₹6,00,000 | ₹2,00,000 | ₹2,51,613 |
| V4 | ₹5,50,000 | ₹2,68,518 | ₹2,30,645 |
| V5 | ₹4,00,000 | ₹2,02,963 | ₹1,67,742 |
| **Total** | **₹31,00,000** | **₹13,00,000** | **₹13,00,000** |

These are the [sample regression expectations](backend/tests/test_attribution.py) before any bank response. V3 illustrates the difference between methods. Its traced estimate reflects which paths retained funds, while its proportional estimate follows its share of total loss.

**Reconciliation example.** In the [two-bank full-response test](backend/tests/test_dispatch_outbox.py), the invited banks report ₹9,00,000. Account-level attribution supports ₹8,99,999. The remaining ₹1 stays visible for review. The check is `sum(confirmed_share) + confirmed_unallocated = confirmed_pool`. Neither method initiates payment.

## Evidence and reports

| Signed A4 report | Question answered |
| --- | --- |
| Freeze request letter | Which approved accounts and amounts concern this bank? |
| Refund attribution | How were proposed victim shares calculated? |
| Crypto STR | Which recorded activity and watchlist information need review? |
| Evidence dossier | Which evidence, checks and decisions support the case? |

### Export and verify

A supervisor with eligible independently approved freeze targets and a configured certificate can select **Evidence → Export Case Bundle**. Multiple approved banks can produce more than four report PDFs. A separate attestation signs the manifest digest.

```text
Kautilya_Evidence_Bundle.zip
├── reports/                    Signed reports and bank letters
├── transaction_ledger.csv      Spreadsheet-oriented normalized records
├── transaction_ledger.json     Exact normalized field values
├── graph.png                   Rendered account network
├── graph.json                  Full identifiers and transfer details
├── audit_verification.log      Verification result at packaging time
├── audit_verification.json     Chain headers and disclosed case payloads
├── merkle_proof.txt            Human-readable root and leaf summary
├── merkle_proofs.json          Per-file inclusion paths
├── manifest.json               File lengths, hashes and report metadata
├── manifest_signature.pdf      Signed attestation of manifest digest and root
├── verify_bundle.py            Standalone integrity checker
└── README_EVIDENCE.txt         Handover instructions
```

```mermaid
flowchart LR
    A[Reports and case files] --> B[File sizes and SHA-256]
    B --> C[Merkle root and proofs]
    B --> D[Manifest]
    C --> D
    D --> E[Signed attestation]
    E --> F[ZIP handover]
    F --> G[Check hashes and proof paths]
    F --> H[Validate signatures against trusted certificate]
```

1. Keep the original ZIP unchanged. Record its SHA-256 separately. The export event records this digest after packaging.
2. In **Evidence → Verify a document**, drop a PDF or ZIP. The server checks local certificate trust. ZIP validation also checks file membership, hashes, proofs, audit links, the report set and attestation.
3. For offline inspection, run the reviewed verifier from the repository root.

```powershell
python backend/kautilya/reports/bundle_verify.py .\Kautilya_Evidence_Bundle.zip
```

4. Compare the printed manifest SHA-256 with the signed attestation. Independently validate the attestation and individual PDF signatures. The standalone checker validates integrity only.
5. If verification fails, preserve the original and investigate before relying on the package.

The case evidence root and export file root cover different items. Global audit headers preserve chain linkage while other cases’ payloads are withheld. The normalized ledger does not replace the original source files. Source digests identify retained bytes and cannot authenticate the institution that supplied them. A demo certificate establishes local test trust only.

[Export guide](docs/EVIDENCE_EXPORT.md) · [Upload verification code](backend/kautilya/reports/check_upload.py)

## Architecture

```mermaid
flowchart TB
    UI[React workspace] -->|Session and CSRF| API[FastAPI]
    Bank[Demo bank page] -->|One-use token| API
    API --> Auth[Local identity and TOTP]
    API --> Intake[CSV, PDF and complaint ingestion]
    Intake --> Analysis[Features, scoring and graph]
    Analysis --> Recovery[Attribution and recovery]
    Recovery --> Workflow[Approval and hold lifecycle]
    Workflow --> Reports[ReportLab and pyHanko]
    Reports --> Local[Local outbox and evidence ZIP]
    Reports -. Optional demo delivery .-> Gmail[Gmail SMTP]
    API --> DB[(SQLite stores)]
    Workflow --> DB
    Workflow --> Audit[Audit chain and evidence proofs]
    API --> Help[Copilot and legal retrieval]
    Help --> Laptop[Local Qwen3 4B or source-only view]
    Help -. Paired synthetic demo .-> Relay[Encrypted HTTPS relay]
    Relay -.-> GPU[Colab A100 and Qwen3 32B]
    Help --> Review[Independent narrative review]
    Review --> DB
    Review --> Reports
```

| Layer | Main technologies | Responsibility |
| --- | --- | --- |
| Presentation | React 18, TypeScript, Vite, Tailwind CSS, Radix UI | Role-aware workflows, forms and navigation |
| Visual analysis | Cytoscape.js, D3 and geographic assets | Interactive graphs, timelines and maps |
| API | Python, FastAPI, Uvicorn, Pydantic | Validation, permissions and request transitions |
| Analysis | NetworkX, Python fractions, NumPy and pandas | Graph metrics and monetary attribution |
| Research | scikit-learn and XGBoost | Experimental scoring and evaluation |
| Identity | Argon2, PyOTP, signed sessions and CSRF checks | Password verification, second factor and request integrity |
| Persistence | SQLite and retained source files | Identity, case state, approvals, audit and dispatch records |
| Documents | pdfplumber, ReportLab, Pillow, QR codes and pyHanko | Parse statements, render graphs, sign and verify PDFs |

The frontend fetches data by screen. Initial analysis reuses graph metrics, paths, features and recovery data across agent stages. The human review gate separates investigation from signing. The report store indexes keys and fetches PDF bytes when needed. The outbox loads messages by case. Dashboard counts do not require reading every attachment.

Authenticated officer actions derive the actor from the session. The bank portal uses an expiring link. A forwarded link cannot establish an employee’s identity. Process-local caches and operations across multiple stores make **one API worker** the supported demonstration configuration.

## Repository map

This map highlights maintained source and entry points. Dependency caches, private runtime data and generated builds are omitted.

```text
Kautilya/
├── README.md                         Project book
├── PROJECTED_SCORE.md                Updated marks and validation plan
├── KAUTILYA_REVIEW.readme            Full engineering review
├── notebooks/Kautilya_A100.ipynb     Optional Colab inference setup
├── LICENSE                           MIT license
├── .env.example                      Template for the local, Git-ignored .env
├── .github/workflows/                Continuous integration
├── Makefile                          Development shortcuts
├── docker-compose.yml                Container composition
├── docker/                           Container support files
├── scripts/                          demo.ps1 and demo.sh launch helpers
├── backend/
│   ├── requirements.txt              Python dependencies
│   ├── demo_gmail.py                 Alternative launcher for session overrides
│   ├── kautilya/
│   │   ├── config.py                 Risk thresholds and settings
│   │   ├── pipeline.py               Core case analysis
│   │   ├── api/
│   │   │   ├── main.py               Application and case endpoints
│   │   │   ├── schemas.py            Request and response contracts
│   │   │   ├── roles.py              Authentication and role checks
│   │   │   ├── ingestion_routes.py   Upload, presets and generation
│   │   │   ├── freeze_request_routes.py  Approval and hold lifecycle
│   │   │   ├── dispatch_routes.py    Bank packet endpoints
│   │   │   ├── bank_portal.py        Demo invitations and receipts
│   │   │   ├── nexus_routes.py       Cross-case preset comparison
│   │   │   └── report_routes.py      Signing, downloads and verification
│   │   ├── auth/                     Local credentials and TOTP
│   │   ├── db/                       SQLite persistence and metrics
│   │   ├── ingestion/                Parsing, validation and source records
│   │   ├── features/                 Behavioral signals
│   │   ├── graph/                    Network construction and analysis
│   │   ├── scoring/                  Risk formula and model support
│   │   ├── entities/                 Shared identifiers and company flags
│   │   ├── crypto/                   Watchlist matching
│   │   ├── nexus/                    Cross-case correlation
│   │   ├── agents/                   Investigation stages and human gate
│   │   ├── recovery/
│   │   │   ├── balances.py           Attributed balances
│   │   │   ├── freeze_list.py        Candidates and delay simulation
│   │   │   ├── freeze_requests.py    Sealed snapshots and transitions
│   │   │   ├── deadlines.py          Hold timing
│   │   │   └── attribution.py        Victim shares
│   │   ├── audit/                    Custody event log
│   │   ├── evidence/                 Hash chain and Merkle proofs
│   │   ├── reports/
│   │   │   ├── service.py            Report assembly
│   │   │   ├── narrative.py          Pending drafts and approved snapshot checks
│   │   │   ├── bank_graph.py         Bank-specific PNG attachment
│   │   │   ├── bank_email.py         Plain-text and HTML correspondence
│   │   │   ├── signing.py            Signatures and validation
│   │   │   ├── setup_cert.py         Local demo certificate
│   │   │   ├── dispatch.py           Email and supporting proofs
│   │   │   ├── bundle.py             Evidence ZIP generation
│   │   │   ├── bundle_verify.py      Offline integrity checks
│   │   │   └── check_upload.py       ZIP signature checks
│   │   ├── copilot/
│   │   │   ├── brief.py              Evidence selection and drafting
│   │   │   ├── review.py             Claim screening and bank record checks
│   │   │   ├── colab.py              Pairing and job lifecycle
│   │   │   ├── relay.py              Encrypted transport
│   │   │   └── relay_cell.txt        Interactive notebook worker
│   │   ├── legal_rag/                Legal source retrieval
│   │   ├── llm/                      Template and local drafting interfaces
│   │   ├── drafting/                 llm_client.py for local JSON generation
│   │   ├── feedback/                 Feedback storage
│   │   ├── federated/                Federated research components
│   │   ├── datagen/                  Synthetic examples
│   │   └── evaluation/               Evaluation utilities
│   ├── scripts/                      Checks, benchmark and model scripts
│   ├── models/                       Model documentation and artifacts
│   ├── evaluation/                   Research evaluation entry points
│   └── tests/                        Python regression and integration tests
├── frontend/
│   ├── package.json                  Build and test scripts
│   ├── package-lock.json             Locked JavaScript dependencies
│   ├── vite.config.ts                Dev server and API proxy
│   ├── playwright.config.ts          Browser test configuration
│   ├── e2e/                          Browser workflows
│   └── src/
│       ├── main.tsx                  Workspace or bank portal entry
│       ├── App.tsx                   Navigation and screen composition
│       ├── api/                      HTTP client and TypeScript contracts
│       ├── hooks/useCaseData.ts      Fetching, cancellation and caching
│       ├── components/
│       │   ├── auth/                 Sign-in and enrollment
│       │   ├── layout/               Navigation and investigation guide
│       │   ├── ingestion/            Cases and input review
│       │   ├── alerts/               Ranked leads
│       │   ├── graph/                Interactive money-flow graph
│       │   ├── geomap/               Geographic presentation
│       │   ├── replay/               Transaction playback
│       │   ├── timeline/             Chronological comparison
│       │   ├── nexus/                Cross-case intelligence
│       │   ├── freeze/               Requests, portal and confirmations
│       │   ├── recovery/             Victim refund estimates
│       │   ├── evidence/             Audit, export and verification
│       │   ├── crypto/               Exit watchlist
│       │   ├── agents/               Pipeline progress
│       │   ├── copilot/
│       │   │   ├── CopilotPanel.tsx  Questions and account focus
│       │   │   ├── LocalBrief.tsx    Guided tools and evidence links
│       │   │   ├── ColabPair.tsx     Pairing and manual transfer
│       │   │   └── NarrativeReview.tsx  Supervisor review and assignment
│       │   └── legal/                Legal research interface
│       ├── data/                     Demo entity directory
│       ├── styles/                   Theme tokens and fonts
│       ├── utils/                    Formatting and masking
│       └── __tests__/                Component and workflow tests
├── data/sample/                      Canonical ledger and account files
├── evaluation/                       Saved benchmark measurements
├── docs/                             Supporting guides and images
└── streamlit_fallback/               Alternative prototype interface
```

**Suggested reading order.** Follow [App.tsx](frontend/src/App.tsx) → [case data hook](frontend/src/hooks/useCaseData.ts) → [API client](frontend/src/api/client.ts) → [FastAPI application](backend/kautilya/api/main.py) → [pipeline](backend/kautilya/pipeline.py). Follow decisions through [approval routes](backend/kautilya/api/freeze_request_routes.py), [bank responses](backend/kautilya/api/bank_portal.py) and [attribution](backend/kautilya/recovery/attribution.py).

## Quick start

The examples use PowerShell from the repository root. The CI configuration lists Python 3.11–3.13 and Node.js 22. Use a virtual environment, npm, a browser and a TOTP authenticator. OCR additionally requires a working Tesseract installation.

### 1. Install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
$env:PYTHONPATH = "backend"
npm --prefix frontend ci
```

### 2. Provision a fresh local installation

Skip key and user creation if the installation is already configured. Existing secrets are needed to read existing credentials and validate previous signatures.

```powershell
python -m kautilya.auth.cli init-keys
python -m kautilya.auth.cli create-user --username investigator --role investigator --display-name "Investigating Officer" --badge-id INV-01
python -m kautilya.auth.cli create-user --username supervisor --role supervisor --display-name "Reviewing Supervisor" --badge-id SUP-01
python -m kautilya.auth.cli create-user --username viewer --role viewer --display-name "Read Only Reviewer" --badge-id VIEW-01
python -m kautilya.reports.setup_cert
python -m kautilya.auth.cli list-users
```

Enter passwords at the prompts. Enroll each account separately on first sign-in. Retain the certificate fingerprint for comparison. Keep keys, enrollment QR codes and session material private.

### 3. Start the API

```powershell
.\.venv\Scripts\Activate.ps1
$env:PYTHONPATH = "backend"
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Open [health](http://127.0.0.1:8000/health) to check availability. The standard backend supports Gmail through the root `.env`.

### 4. Start the frontend in another terminal

```powershell
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [Kautilya](http://127.0.0.1:5173). The development server forwards `/api` requests to port 8000. Use separate browser profiles for investigator and supervisor so their sessions remain independent.

### 5. Check the installation

Sign in as investigator, load **Operation Golden Hour**, verify the 13 accounts and 14 transactions and inspect the path through Z. Check for ₹13,00,000 remaining. Submit a request and open it in the supervisor profile to inspect the seven checks.

### Configuration reference

| Setting | Purpose |
| --- | --- |
| `PYTHONPATH` | Set to `backend` when launching package modules from the repository root |
| `KAUTILYA_AUTH_DIR` / `KAUTILYA_AUTH_DB` | Identity configuration and database locations |
| `KAUTILYA_CERT_DIR` / `KAUTILYA_CERT_PASSPHRASE` | Signing material and passphrase override |
| `KAUTILYA_STATE_DB` / `KAUTILYA_FREEZE_DB` | Application and request database overrides |
| `FLAG_THRESHOLD` / `MEDIUM_RISK_THRESHOLD` | Risk band cutoffs |
| `KAUTILYA_DEV_API` | Vite development proxy destination |
| `VITE_API_BASE` | Frontend API base, normally `/api` |
| `KAUTILYA_DEMO_GMAIL` | Set to `1` to enable Gmail for supported demo banks or `0` to disable it |
| `KAUTILYA_SMTP_USER` | Supervisor Gmail address used for authentication, sending and replies |
| `KAUTILYA_SMTP_PASS` | Google app password belonging to that sender |

The mail service reads these three settings from the repository root. Other application settings still use the server environment. If the server process explicitly sets `KAUTILYA_DEMO_GMAIL`, it uses the process environment for **all three** mail settings. Remove that override and restart the API to return to file-based configuration.

## Bank demo

**For an eligible demo with Gmail enabled, Verify & Approve sends a formal demo letter with a response link and three attachments to each configured demo bank.** Configure Gmail once on the server. Officers use the normal dashboard without entering a Gmail password or clicking a second Send button.

1. The signed debit freeze request identifies the bank and approved accounts.
2. `Supporting_Evidence.pdf` contains signed transaction references and SHA-256 digests for the request PDF and graph.
3. `Money_Flow_Graph.png` shows the largest 50 grouped transfer flows involving accounts in that bank's letter. Other parties are anonymized and grouped by direction. These totals represent ledger movements. Check the letter for the requested amount.

Verify both PDF signatures, then compare `Get-FileHash .\Money_Flow_Graph.png -Algorithm SHA256` against the digest in the signed evidence PDF. The PNG has no separate signature. A match confirms file integrity. It cannot establish the accuracy of underlying transactions.

[Example email](docs/images/bank-email-760.png) · [Mobile preview](docs/images/bank-email-360.png) · [Example bank graph](docs/images/bank-flow-preview.png)

### Configure Gmail in the root .env

1. Open `Kautilya/.env` beside `README.md`. If it is missing, create it using the mail settings in [.env.example](.env.example). Keep any existing unrelated settings.
2. Keep the prefilled supervisor address if it is correct. On a fresh installation, replace the example address with the supervisor’s Gmail address.
3. Paste a fresh 16-character Google app password immediately after `KAUTILYA_SMTP_PASS=`. Use the password generated for the sender account. The recipient banks need no passwords.

```dotenv
KAUTILYA_DEMO_GMAIL=1
KAUTILYA_SMTP_USER=your-sender@gmail.com
KAUTILYA_SMTP_PASS=
```

Save the file. The standard backend rereads the mail settings when checking delivery, so editing this file requires **no restart**. If the dashboard is already open, select **Check again** or refresh the page.

The root `.env` is ignored by Git and stores the password as local plaintext. Keep credentials out of `.env.example`, `frontend/.env`, `VITE_*` variables, screenshots and shared logs.

### Send and verify a bank request

1. Start the standard backend and frontend using [Quick start](#quick-start). No separate Gmail launcher is needed.
2. As investigator, load a fresh **Operation Golden Hour** demo and submit accounts belonging to Bharat Nagarik Bank, Kaveri Co-operative Bank or both.
3. In a separate supervisor session, open **Freeze & Approve** and inspect **Bank delivery**. Confirm the sender and targeted bank names before approving.
4. Select **Verify & Approve**. After the seven checks and signing succeed, the backend authenticates with Gmail over TLS at `smtp.gmail.com:587`. Each targeted demo bank receives its own signed letter, signed proof PDF, money-flow PNG and invitation. Other banks remain in the local outbox.
5. Check each bank’s delivery status and receiving inbox. Open the invitation on the demo computer running the frontend at `127.0.0.1:5173`. Each link accepts one response within 24 hours.
6. Choose Full, Partial or Rejected, enter a reference and explain any shortfall. Download the acknowledgment. Ordinary email replies go to the supervisor’s inbox and do not update the case.
7. After all invited banks reply, select **Load bank amounts and PDF** as supervisor. Verify the receipts, amounts and date before recording the hold. Review the updated shares in **Victim Refunds**.

### Understand delivery status

| What you see | What it means and what to do |
| --- | --- |
| Gmail unavailable | Eligible approvals are blocked. Check the root file, sender, app password and environment overrides, then select **Check again**. |
| Gmail listed before approval | The settings passed a format check. Gmail authenticates the account during dispatch. |
| Local outbox only | Check the case and targeted banks. Setting `KAUTILYA_DEMO_GMAIL=0` explicitly in the server process selects offline delivery. Missing credentials with Gmail enabled block eligible approvals. Previously saved local packets are never sent automatically when Gmail is enabled. |
| Signing succeeded but delivery failed | Check the error, correct the configuration and inspect the inbox before using **Retry dispatch** to avoid duplicates. |
| Sent via Gmail | The SMTP server accepted the message. Check the recipient inbox and spam folder. A reviewed bank acknowledgment is still required for a hold. |

To disable Gmail, set `KAUTILYA_DEMO_GMAIL=0` in the root file when no process override is active. Use fictional records and controlled inboxes. Automated tests use simulated SMTP and cannot establish live inbox delivery.

[Bank demo guide](docs/DEMO_GMAIL.md) · [Bank portal](frontend/src/components/freeze/BankPortal.tsx) · [Dispatch implementation](backend/kautilya/reports/dispatch.py)

## Input formats

### Accounts CSV

```csv
account_id,account_type
V1,victim
A1,mule
CO_X,company
Z,control
OFFRAMP,offramp
```

The sample account type describes a synthetic role. Account IDs connect the account directory to the ledger. Preserve leading zeros and consistent casing when preparing files.

### Transaction CSV

```csv
txn_id,from_account,to_account,amount,timestamp,channel
T01,V1,A1,800000,2024-01-15T10:05:00,UPI
T02,A1,CO_X,500000,2024-01-15T10:40:00,NEFT
T03,CO_X,Z,400000,2024-01-15T14:00:00,RTGS
T04,Z,OFFRAMP,250000,2024-01-15T16:30:00,RTGS
```

This four-row illustration is independent of Operation Golden Hour. It leaves ₹5,50,000 across the three intermediaries. Use the complete sample files for the reference metrics.

| Field | Preparation rule |
| --- | --- |
| `txn_id` | Preserve the original unique transaction reference |
| `from_account`, `to_account` | Match the account identifiers consistently |
| `amount` | Use positive whole rupees. Fractional rupees require review |
| `timestamp` | Use ISO 8601 and one consistent time-zone convention |
| `channel` | Preserve the recorded payment channel |

The upload API accepts CSV text, statement PDF data encoded in base64 and complaint text. Account inference can help prepare incomplete directories. Review inferred roles before making a request. PDF and OCR support focuses on the six-column layout above. Check extracted amounts and timestamps against the original. Resolve unreadable rows and duplicate IDs before relying on totals. An incomplete complaint may need a completed ledger.

## API map

Paths below are relative to the FastAPI server. The Vite development proxy adds `/api`. Officer operations use authenticated sessions. Mutating officer requests require the session’s CSRF header and matching cookie. Bank access uses the invitation token.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health`, `/risk-policy` | Check availability and scoring policy |
| POST | `/cases/demo/load` | Create the reference case |
| POST | `/cases/upload`, `/cases/generate` | Import records or generate synthetic data |
| GET | `/cases/{id}/sources` | Inspect source-file metadata and hashes |
| GET | `/cases/{id}/accounts/{account_id}` | Inspect one account |
| GET | `/cases/{id}/replay`, `/cases/{id}/agents` | Follow event order or pipeline progress |
| POST | `/nexus/scan` | Compare preset cases |
| GET | `/cases/{id}/legal`, `/cases/{id}/crypto` | Retrieve legal material or watchlist matches |
| POST | `/cases/{id}/copilot`, `/cases/{id}/legal/citations` | Ask a question or add a reviewed citation |
| GET | `/copilot/local` | Officer-only model availability and process metrics |
| POST | `/cases/{id}/copilot/brief` | Officer session and CSRF required. Use `task=ask` with a question up to 600 characters or a guided task with optional `account` or `question`. For investigator submissions use `task=report`, a `report` type and `submit_review=true`. A queued draft returns `review_digest`. |
| POST | `/cases/{id}/assignment` | Supervisor grants or revokes access with `username` and boolean `grant` |
| GET | `/cases/{id}/narrative` | Load pending narrative and evidence as supervisor |
| POST | `/cases/{id}/narrative` | Supervisor submits the reviewed `digest` and boolean `accept` |
| POST | `/cases/{id}/copilot/colab/{action}` | Use `relay`, `status` or `disconnect` for an eligible demo |
| POST | `/cases/{id}/copilot/manual` | Prepare or validate a fictional notebook exchange |
| POST | `/freeze-requests` | Create a draft with a case ID and selected accounts |
| POST | `/freeze-requests/{id}/submit`, `/freeze-requests/{id}/start-review` | Seal the draft and begin independent review |
| POST | `/freeze-requests/{id}/approve` | Verify, sign and follow the configured dispatch path |
| POST | `/freeze-requests/{id}/resume-signing`, `/freeze-requests/{id}/dispatch` | Resume interrupted work |
| GET | `/cases/{id}/dispatch/outbox` | Inspect target and packet status |
| POST | `/freeze-requests/bank/access`, `/freeze-requests/bank/respond` | Inspect a scoped invitation or submit one response |
| POST | `/freeze-requests/{id}/bank-review`, `/freeze-requests/{id}/confirm-hold` | Import receipts and record reviewed holds |
| GET | `/cases/{id}/attribution?method=traced` | Compute victim estimates. The alternative method is `loss_pro_rata` |
| POST | `/cases/{id}/reports/bundle` | Generate a signed evidence ZIP |
| POST | `/reports/verify`, `/reports/verify-bundle` | Check an uploaded PDF or ZIP |

Use the [OpenAPI schema](http://127.0.0.1:8000/openapi.json) for full field definitions. A case ID identifies an investigation. A request ID identifies one decision workflow within it. A report number identifies a document. Keep all three when troubleshooting.

## Capacity and performance

The [local briefing](#local-case-briefing) test through FastAPI took 46.7 seconds for one CPU-generated demo summary. It preserved the ₹31 lakh loss and ₹13 lakh potential recovery. This single measurement covers generation and output checks. The ledger benchmarks below measure separate computations.

### Recorded benchmark

The [saved benchmark](evaluation/core_benchmark.json) was recorded on **10 December 2026** using Python 3.13.14, one process and 42 synthetic accounts. It times three individual computations. Each row is a historical observation.

| Transactions | Behavioral features | Attributed recovery | One delay simulation |
| ---: | ---: | ---: | ---: |
| 1,000 | 0.0010 s | 0.0362 s | 0.0282 s |
| 10,000 | 0.0094 s | 0.4433 s | 0.1568 s |
| 100,000 | 0.0920 s | 2.7928 s | 0.9647 s |

The largest recorded computation used 100,000 transactions. This does **not** establish an upload maximum, interactive graph capacity or concurrent officer count. The benchmark excludes HTTP, PDF generation, graph path enumeration, peak memory and concurrent requests. The account count stays fixed. A case with many accounts and dense connections can behave very differently.

To repeat the benchmark, run `python backend/scripts/benchmark_core.py` from the root. It replaces `evaluation/core_benchmark.json`. Preserve earlier measurements before comparing hardware or revisions.

### Concurrent read benchmark

**16 December 2026.** One Uvicorn worker served three bursts per route over loopback HTTP. Two authenticated investigator sessions each used a separate fictional case with 14 transfers. Median latency is p50. The p95 column shows the 95th percentile.

| Concurrent requests | Samples per route | Summary p50 | Summary p95 | Graph p50 | Graph p95 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3 | 18.76 ms | 44.92 ms | 19.81 ms | 28.76 ms |
| 10 | 30 | 163.95 ms | 263.07 ms | 195.60 ms | 282.25 ms |
| 25 | 75 | 406.92 ms | 613.27 ms | 402.18 ms | 648.60 ms |
| 100 | 300 | 1423.85 ms | 3768.75 ms | 2048.84 ms | 4403.91 ms |

All **816 authorized reads** succeeded. All **100 additional cross-case requests** returned HTTP 403. Sampled peak memory was **299.7 MiB** for the combined server and client process. At 100 concurrent requests, graph p95 reached 4.40 seconds. Allow for that delay during a demonstration.

These short bursts cannot establish capacity for 100 independently logged-in officers, concurrent AI inference, signing or writes. Run `python -B backend/scripts/benchmark_reads.py` from the root to repeat the disposable benchmark. Save the [existing measurements](evaluation/concurrent_reads.json) first if comparing runs.

### Current operating limits

| Area | Current behavior | Practical consequence |
| --- | --- | --- |
| API deployment | One worker for the demo | Pairing and pending reviews are process-local. Multi-worker consistency remains unvalidated |
| Money representation | Whole INR | General banking statements with paise need a future migration |
| Nexus | Two to four selected presets | No unrestricted production case search |
| Delay analysis | One five-point curve request, five simulations | Avoids repeating the immediate baseline for each point |
| Graph PNG export | Up to 250 accounts | A larger graph blocks bundle generation. This limit does not define the analysis engine’s capacity |
| Evidence ZIP generation | Synchronous, in memory, frontend timeout 180 seconds | Large files can exhaust memory or time out |
| PDF verification | 10 MiB decoded PDF | Larger documents exceed the upload verifier limit |
| ZIP verification | 20 MiB upload, at most 80 members and 64 MiB declared expanded size | Online verification can reject a package that was successfully exported |
| Bank acknowledgment | Readable PDF up to 5,000,000 bytes | Check size and format before review |
| Bank portal | Two configured demo banks, one use per link, 24-hour expiry | Runs on the demo computer |
| Storage | SQLite, cached case state and on-demand attachment reads | Size depends on evidence retention and case volume |

For a credible capacity claim, measure independent cases with varying account counts, graph density and file sizes. Record hardware, dataset, concurrent users, median and 95th-percentile latency, error rate, peak memory and disk growth. Test recovery after restart and simultaneous approval attempts.

## Testing and operations

### Release test results

| Check | Result and scope |
| --- | --- |
| Backend regression | 337 passed, 4 failed, 1 optional local model test skipped. After correcting the assignment fixtures, 31 tests passed in a focused rerun covering all four failures. A full post-fix rerun remains outstanding |
| React and TypeScript | All 74 tests passed across 18 files in the final direct run. The production build passed |
| Chrome approval workflow | Investigator submission, independent approval, outbox refresh, signed PDF download, acknowledgment and blocked self-approval passed with offline delivery |
| Signed narrative | The exported dossier contained the reviewed text after database reload. Signature verification passed |
| Copilot recovery | Simulated two responses, worker failure, local fallback, rejection of the old code and reconnection. Live GPU validation remains open |
| Accessibility | Keyboard expansion, Space selection, focus progression and panel reflow checks passed at 390 and 720 CSS pixels. Browser zoom, screen readers and first-time users still need evaluation |

The [release verification guide](docs/RELEASE_VERIFICATION.md) includes the Colab drill and a worksheet for five participants. Keep all tests separate from real identities, bank data and SMTP credentials.

### Reproduce checks

Use an isolated development environment. Test fixtures clear application stores. Keep operational databases, certificates and evidence separate from test runs.

```powershell
python backend/scripts/run_checks.py
npm.cmd --prefix frontend test -- --maxWorkers=2 --minWorkers=1 --silent
npm --prefix frontend run build
```

For browser checks, inspect [Playwright configuration](frontend/playwright.config.ts), install the browser in the frontend directory and run the managed suite.

```powershell
Push-Location frontend
$env:KAUTILYA_E2E_MANAGED = "1"
$env:KAUTILYA_E2E_PORT = "8038"
$env:KAUTILYA_AUTH_DIR = Join-Path $env:TEMP ("kautilya-e2e-" + [guid]::NewGuid())
$env:KAUTILYA_CERT_PASSPHRASE = [guid]::NewGuid().ToString()
$env:PYTHONPATH = (Resolve-Path ../backend).Path
python -c "from pathlib import Path; import os; from kautilya.reports.setup_cert import setup_demo_certificate; setup_demo_certificate(Path(os.environ['KAUTILYA_AUTH_DIR'])/'certs',os.environ['KAUTILYA_CERT_PASSPHRASE'],force=True)"
npx.cmd playwright install chromium
npm.cmd run test:e2e -- maker_checker.spec.ts
Pop-Location
```

The managed configuration starts a separate Vite frontend on port 5177 and disables Gmail. Use a disposable PowerShell session with no existing database or certificate overrides. Close it after testing. For installed Chrome, set `PLAYWRIGHT_CHANNEL=chrome` and optionally `KAUTILYA_E2E_NO_VIDEO=1` before launching the suite.

| Check | What to verify |
| --- | --- |
| [Copilot checks](backend/tests/test_copilot_review.py) | Assignment, cross-case denial, revocation, financial status and extracted fields |
| [Colab tests](backend/tests/test_colab.py) | Worker failure, pairing, fallback and reconnection with simulated inference |
| [Browser workflow](frontend/e2e/maker_checker.spec.ts) | Approval, keyboard operation and responsive panel layout |
| [Review fixes](backend/tests/test_review_fixes.py) | Split debits, role boundaries, CSRF, upload limits and curve equivalence |
| [Approval workflow](backend/tests/test_maker_checker_freeze.py) | Independent decision and sealed request behavior |
| [Resumable signing](backend/tests/test_resumable_signing.py) | Recovery after interrupted signing or partial dispatch |
| [Bank dispatch](backend/tests/test_dispatch_outbox.py) | Local packet, simulated Gmail, scoped replies and allocation |
| [Evidence export](backend/tests/test_evidence_export.py) | Signed PDFs, foreign-case privacy, corrupted ledger and broken chain |
| [SQLite restart](backend/tests/test_sqlite_sync.py) | Stored documents and case data survive cache reset |
| [Frontend tests](frontend/src/__tests__) | Screens, permissions, failure states and interaction behavior |

### Troubleshooting

| Symptom | First checks |
| --- | --- |
| API fails to import | Activate the virtual environment, run from the repository root and set `PYTHONPATH` |
| Sign-in fails | Confirm local keys, account provisioning and authenticator clock alignment |
| Request returns 403 | Check role, distinct reviewer identity and CSRF session |
| Approval returns 409 | Inspect request status, concurrent review and whether the case changed since submission |
| Signing fails | Inspect certificate directory and passphrase. Preserve existing keys before making changes |
| No email arrives | Check the root mail settings, fresh demo case, targeted bank and delivery status. Inspect the inbox before retrying |
| Invitation fails | Open on the demo computer, check port 5173, expiry, prior use and dispatch status |
| Refund pool remains zero | Check that the supervisor recorded a positive eligible hold and that it has not expired |
| ZIP verification fails | Check size, archive membership, certificate trust and whether any file changed |
| Graph export fails | Check account count and required rendering assets. Preserve the complete case |

### Data handling

Use synthetic records for demonstrations. Keep authentication keys, certificates, source files, audit data and the databases together in a controlled recovery plan. Test restoration in isolation before relying on backups. Preserve the original export, file digest, signer fingerprint and handover history. A local hash chain can reveal inconsistent records. Independent anchoring and separate custody controls are still important for stronger assurance.

## Demonstration script

| Time | Action | Point to explain |
| --- | --- | --- |
| 0:00–0:40 | Load Operation Golden Hour and open the summary | ₹31 lakh lost, ₹18 lakh exited and ₹13 lakh estimated remaining |
| 0:40–1:25 | Follow V1 through A1 to Z and open replay | Why repeated transfers should not be counted as new losses |
| 1:25–2:00 | Inspect A1 and compare delay scenarios | Risk priority and remaining balance answer different questions |
| 2:00–2:50 | Submit as investigator and review in a second browser profile | Why a separate reviewer checks the sealed case |
| 2:50–3:50 | Show dispatch and a partial bank response | Sending a letter alone does not create a hold |
| 3:50–4:30 | Verify the receipt and open Victim Refunds | Show how eligible amounts change the allocation |
| 4:30–5:00 | Verify an exported ZIP and a deliberately changed copy | Explain integrity, signer trust and the audit record |

Allow extra time for signing and email delivery. If offline, show the local outbox and a clearly identified sample acknowledgment. Never present simulated delivery or a sample hold as a live bank result.

## Screenshot plan

Use a new folder such as `docs/screenshots/current/` when the captures are ready. Earlier screenshots remain separate. The filenames below are planned assets. Add each image under its matching chapter with a short caption explaining the decision shown.

| Planned filename | Capture | Suggested caption focus |
| --- | --- | --- |
| `01-login.png` | Sign-in before entering credentials | Local officer authentication |
| `02-intake.png` | Accepted sample ledger | Input quality and conservation |
| `03-dashboard.png` | Case overview before approval | Estimated funds versus confirmed holds |
| `04-alerts.png` | A1 explanation | 35-minute forwarding interval |
| `05-graph.png` | Complete graph with Z selected | Converging paths and exit |
| `06-replay.png` | Replay before and after T14 | When the exit occurred |
| `07-geography.png` | Geographic routes | Location context |
| `08-nexus.png` | Preset comparison | Cross-case identifier match |
| `09-timeline.png` | Time-ordered network activity | Bursts of forwarding |
| `10-crypto.png` | Watchlist match | Limits of exit intelligence |
| `11-delay.png` | Delay curve and selected targets | Counterfactual recovery |
| `12-approval.png` | Supervisor’s seven checks | Independent review |
| `13-dispatch.png` | Per-bank delivery status | Email and local outbox distinction |
| `14-bank.png` | Partial response before submission | Requested and available amounts |
| `15-confirmation.png` | Receipt review | Officer verification |
| `16-refunds.png` | Both allocation methods | Confirmed pool and unmatched funds |
| `17-copilot.png` | Case question and answer | Supporting facts |
| `18-legal.png` | Retrieved passage and source | Citation provenance |
| `19-audit.png` | Chain and Merkle view | Evidence integrity |
| `20-verification.png` | Successful and failed checks | Tamper detection |
| `21-supervisor.png` | Pending queue and statistics | Operational follow-up |
| `22-assignment.png` | Investigator access controls | Grant and revoke a fictional account |
| `23-copilot-source.png` | Paired answer and expanded evidence | Provider, exact figures and source ID |
| `24-narrative-review.png` | Supervisor comparison and acceptance | Independent review before signing |
| `25-signed-dossier.png` | Reviewed text and signature result | Verified narrative in the exported bundle |

Use the same fictional case and consistent viewport for before-and-after comparisons. Crop browser URLs, tokens, personal inboxes and sensitive identifiers. Never capture TOTP enrollment secrets. Example Markdown for a future image follows.

```markdown
![The collector Z receives three incoming transfers and sends funds to the exit](docs/screenshots/current/05-graph.png)

*Figure 5. Three paths converge at Z before the final recorded transfer.*
```

## Future development

The following proposals are planning targets. They are separate from the implemented features and measured capacity above.

| Priority | Development | Acceptance evidence |
| --- | --- | --- |
| P0 | Extend assignments to jurisdiction policies | Test transfers of ownership, expired grants and jurisdiction changes across roles |
| P0 | Live Colab recovery | Record a live generation, interruption, fallback and fresh pairing with provider labels and latency |
| P0 | Unseen financial-language evaluation | Check ambiguous phrases, negation, swapped accounts and multilingual questions against independent labels |
| P0 | Institutional bank identity and remote response service | Authenticated bank staff, revocation, secure remote access and auditable response ownership |
| P0 | Exact paise representation | Fractional inputs reconcile through ingestion, scoring, attribution, reports and exports |
| P0 | Delivery reliability | Durable jobs, recorded delivery attempts and restart tests without duplicate action |
| P1 | Real uploaded-case Nexus comparison | Authorized cases can be linked with provenance, analyst review and reproducible results |
| P1 | Syndicate investigation view | Each proposed relationship explains its identifier, confidence and conflicting evidence |
| P1 | Larger evidence packages | Background signing, bounded memory, paginated graph exports and expiring downloads |
| P1 | Production storage and concurrency | Transactional database, controlled object storage and measured simultaneous officer tests |
| P1 | Stronger evidence custody | Key rotation, institutional signing, independently anchored checkpoints and historical validation |
| P2 | Investigator feedback and model evaluation | Reviewed labels, time-separated evaluation, subgroup analysis and monitored false positives |
| P2 | Interoperability | Validate export templates with receiving institutions before claiming official compatibility |
| P2 | Accessibility and localization | Keyboard-only completion, screen-reader checks and practitioner-reviewed translations |
| P2 | Settlement tracking | Separate authorization, payment reference and reconciliation with completed refunds |

### Supporting material

- [Engineering update](docs/ENGINEERING_UPDATE.md)
- [Bank demonstration guide](docs/DEMO_GMAIL.md)
- [Evidence export guide](docs/EVIDENCE_EXPORT.md)
- [Synthetic model evaluation](docs/evaluation_results.md)
- [Recorded benchmark](evaluation/core_benchmark.json)
- [MIT license](LICENSE)

When behavior changes, update the corresponding workflow, field definition, test reference and screenshot together. Record the date and workload beside every new performance claim.
