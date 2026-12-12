# KAUTILYA

## Complete project documentation

**Financial cyber-forensics, explainable fund tracing, and governed recovery workflows**

Edition: 11 December 2026 • Audience: project evaluators, investigators, developers, and deployment teams

This project book describes the current repository and illustrates the running application with newly captured screenshots. All screenshots use synthetic records and disposable documentation users. They are demonstrations, not real complaints, bank confirmations, or legal orders. The accompanying HTML is self-contained; the PDF is intended for reading and presentation. The Markdown and capture/build tools make the book maintainable.

**Project in one sentence:** Kautilya turns supplied financial records into an explainable money trail, a prioritised recovery proposal, a separate supervisor review, and a tamper-evident evidence package.

**Scope statement:** Kautilya is an implemented investigation prototype with working local workflows. It does not directly monitor bank networks, execute bank freezes, settle victim refunds, or establish guilt. Research modules and planned local-language-model capabilities are identified separately throughout this book.

<!-- TOC -->

## 1. Executive summary

Financial fraud investigations combine several difficult tasks: reconstructing transfers across accounts, identifying pass-through behaviour, separating victim funds from unrelated money, deciding which accounts warrant attention, coordinating approvals, and preserving a defensible record. Spreadsheets can hold individual transactions, but do not naturally connect all these decisions into one reviewable workflow.

Kautilya brings these tasks into a local web application. A React frontend presents case intake, alerts, a money-flow graph, chronological replay, timelines, maps, recovery proposals, victim attribution, legal-reference search, evidence verification, and a supervisor queue. A Python/FastAPI backend parses records, builds a directed graph, computes transparent risk signals, traces ownership of funds through transfers, and supports controlled document generation.

Its strongest product idea is the connection between **analysis and accountability**. A suspicious account is accompanied by feature values and reasons. A proposed freeze is based on a sealed snapshot. A different person reviews it. Signed letters and recorded acknowledgments are distinct workflow stages. An investigator can explain not only what the system recommends, but also the supplied transactions and calculations behind that recommendation.

### 1.1 Intended outcomes

| Outcome | How Kautilya supports it | What must still happen outside the software |
|---|---|---|
| Faster initial understanding | Ranked alerts, graph, replay, collector identification | Officer checks completeness and authenticity of records |
| Consistent fund calculations | Deterministic balance and proportional attribution logic | Bank verifies actual available funds and legal constraints |
| Reviewable decisions | Feature explanations, sealed snapshots, maker-checker workflow | Authorised personnel make decisions under applicable procedure |
| Better coordination | Bank-grouped letters, outbox, supervisor queue, Nexus demonstration | Real institution-to-institution communication and agreements |
| Evidence integrity | Source hashes, audit chain, Merkle verification, signed PDFs | Chain-of-custody procedures, certificate trust, and admissibility assessment |

### 1.2 What is implemented, simulated, and planned

| Capability | Current status |
|---|---|
| Password + TOTP authentication and three roles | Implemented locally |
| CSV/PDF/complaint intake, validation and source archival | Implemented; extraction quality depends on input format and OCR availability |
| Graph, rules, baseline risk score, replay and attribution | Implemented deterministic analysis |
| Supervisor review, signed PDF generation, acknowledgment recording | Implemented local workflow |
| Bank execution and payment settlement | External; no live bank execution integration |
| Dispatch | Local `.eml` outbox by default; optional configured SMTP path |
| Legal RAG | Local TF-IDF retrieval; curated corpus and partially integrated provenance metadata |
| Copilot | Implemented restricted, read-only query interpreter; not a generative LLM |
| Nexus | Multi-state synthetic correlation demonstration within one application |
| Crypto watchlist | Synthetic/offline identifier matching; not live blockchain tracing |
| XGBoost, Isolation Forest, federated learning, structural comparison | Research/evaluation modules; not all are active in the default case workflow |
| Ollama/local LLM drafting and LLM extraction | Interfaces/stubs exist; integration is not operational |

## 2. Problem statement

### 2.1 The investigation problem

A victim reports a fraudulent transfer. The receiving account may immediately split the amount among other accounts. Some funds combine with payments from other victims. Some pass through business accounts, collect at a common destination, and then leave the observed network. Different institutions may hold different pieces of the transaction history.

The investigating team must answer:

1. Which supplied transactions are connected to this complaint?
2. Which accounts rapidly forward money or collect transfers from several sources?
3. Where does victim-attributed money remain in the supplied ledger?
4. Which accounts should receive urgent review, and why?
5. How should the remaining attributable amount be divided among victims?
6. Who reviewed the proposal, what evidence was available, and what changed afterward?
7. Can another reviewer reproduce the calculations and detect altered evidence?

### 2.2 Limitations of a fragmented workflow

| Difficulty | Typical consequence | Kautilya response |
|---|---|---|
| Records spread across files | Repeated manual reconciliation | Normalised account and transaction models |
| Rapid splits and merges | A transaction list hides the larger pattern | Directed graph and chronological replay |
| Similar-looking suspicious behaviour | Unsupported accusations or missed leads | Numeric signals plus explicit rule explanations |
| Mixed funds | Entire account balance may be mistaken for victim money | Provenance-aware proportional attribution |
| Approval by informal communication | Unclear responsibility and stale evidence | Separate maker/checker and immutable submission snapshot |
| Untracked documents | Hard to show which bytes were analysed | Original-source hashes and evidence linkage |
| Pressure to act quickly | Analysis, authority and execution get conflated | Separate proposal, approval, dispatch and bank-confirmation stages |

### 2.3 Why this is needed in the current era

The volume of digital payments increases the amount of financial activity that investigators may need to reconcile. The RBI reported **34.8% growth in digital-payment transaction volume during FY 2024–25**. This is a dated context figure, not a claim about the latest financial year. [RBI Annual Report 2024–25](https://www.rbi.org.in/Scripts/AnnualReportPublications.aspx?Id=1431)

India's Ministry of Home Affairs describes the Citizen Financial Cyber Fraud Reporting and Management System as a mechanism for immediate reporting to help prevent siphoning of funds, with coordination across financial institutions and law enforcement. That establishes the practical need for prompt, coordinated financial-fraud response. Kautilya is a complementary project concept; it is not connected to, approved by, or a replacement for that government system. [PIB, Ministry of Home Affairs, 4 February 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2223095&lang=1&reg=3)

For a local investigation workbench, the relevant needs are therefore speed, controlled access to sensitive records, understandable calculations, reproducible evidence, and accountable human decisions. Kautilya addresses these needs in a prototype that can run its core analysis locally once its dependencies and data are available.

## 3. The Kautilya solution

### 3.1 Product approach

The application follows four visible investigation stages: **Intake → Trace → Review & freeze → Evidence**. Additional intelligence panels provide restricted queries, geography, cross-case correlation demonstrations, and watchlist matches.

The interface is organised around the questions an officer asks. The alert queue answers “where should I look first?” The graph answers “how are these accounts connected?” Replay answers “what happened first?” Attribution answers “whose funds remain where?” Maker-checker answers “who reviewed this proposal?” Evidence answers “can the record be verified?”

![End-to-end investigation workflow](diagrams/workflow.svg)

### 3.2 End-to-end walkthrough

1. Sign in with a provisioned account and complete TOTP verification.
2. Open a synthetic preset or import supplied CSV/PDF/complaint records.
3. Review parsing warnings and confirm that account roles and records are appropriate.
4. Inspect ranked alerts and the underlying features.
5. Follow the money through the graph, replay and timeline.
6. Review remaining victim-attributed amounts and the prioritised account list.
7. Submit a proposal with an investigator note; the system seals the case snapshot.
8. A different supervisor reviews the snapshot and verification checks.
9. Approval produces signed letters and dispatch artifacts in the configured workflow.
10. Record a bank acknowledgment separately, including actual confirmed amounts.
11. Review attribution proposals and export evidence/report artifacts.

### 3.3 What “tracking money” means here

Kautilya reconstructs transfers **from records supplied to it**. It does not discover unreported bank transactions, intercept payments, or observe balances continuously. Its result is bounded by the completeness, chronology, currency assumptions, and authenticity of those records. A graph path establishes a relationship in the supplied ledger; it does not by itself prove intent, ownership, or criminal conduct.

## 4. Users and their roles

### 4.1 Product personas

| Persona | Main needs | Typical screens |
|---|---|---|
| Investigator / maker | Intake, trace funds, inspect evidence, prepare proposals | Cases, alerts, graph, replay, attribution, freeze proposal |
| Supervisor / checker | Review another officer's proposal, verify evidence, approve or return it | Supervisor overview, review snapshot, signed letters, confirmation |
| Viewer / reviewer | Read permitted case information with reduced identifier exposure | Masked dashboard and analysis views |
| Local system operator | Provision users, manage keys, backups, dependencies and deployment | Command-line administration; no separate admin product role |
| Bank nodal officer | Receive documents and communicate an acknowledgment | External actor; no dedicated bank-login role in this application |
| Victim | Supply complaint information and receive updates through the investigation process | External stakeholder; no victim self-service portal |

### 4.2 Access-control model

The three implemented role values are `viewer`, `investigator`, and `supervisor`. The backend authenticates the session and checks role requirements on sensitive routes; hiding a frontend button alone is not the security boundary. Viewer responses apply masking in relevant endpoints. This should be understood as an implemented access-control mechanism requiring continued route-by-route testing, not a certified guarantee that every possible derived artifact is anonymised.

| Activity | Viewer | Investigator | Supervisor |
|---|---|---|---|
| Sign in and inspect permitted views | Yes | Yes | Yes |
| View sensitive identifiers | Masked in relevant responses | Investigation access | Review access |
| Prepare maker proposal | Not the intended role | Primary role | Separate review role |
| Approve a submitted proposal | No | No | Yes, with a different maker identity |
| Sign privileged reports / perform privileged hold actions | No | No | Supervisor-controlled routes |
| Create application users | No UI permission | No UI permission | No UI permission; operator CLI |
| Execute a real bank freeze | No | No | No; external bank/institution process |

Case-level tenancy, organisation isolation, and fine-grained assignment policies need additional work before a shared production deployment. The documentation does not equate a role check with full case segregation.

### 4.3 Authentication lifecycle

![Authentication and role flow](diagrams/authentication.svg)

Passwords are hashed with Argon2. TOTP secrets are encrypted locally. First sign-in enrols an authenticator using a QR code; subsequent access verifies a time-based code. The session uses a JWT in an HttpOnly cookie, with a CSRF token checked for protected mutations. Local key provisioning is required before normal operation. CLI commands also support authenticator reset and temporary-lockout recovery.

## 5. Dashboard and complete feature walkthrough

The following pictures were captured from the current application at a 1440 × 1000 desktop viewport. Screens show synthetic data. Long panels may require scrolling; a screenshot is an illustration of a feature, not a replacement for its full data or API response. Backend-only and experimental modules are illustrated with architecture/flow diagrams in later chapters rather than invented UI screenshots.

### 5.1 Landing page and product explanation

![Kautilya landing page](images/01-landing.png)

**Purpose:** explain the investigation journey before authentication. The current landing page introduces the product as a path from a complaint to a reviewable recovery plan, with a visual transfer network and workflow summaries. The primary entry action leads into sign-in. This page helps a judge understand the problem and outcome before encountering technical controls.

### 5.2 Password sign-in

![Password sign-in](images/02-login.png)

**Inputs:** provisioned username and password. **Output:** the second-factor challenge or first-time enrollment. Invalid credentials and temporary lockouts are handled by the authentication service. The local operator creates users; there is no public self-registration flow.

### 5.3 Two-factor enrollment

![Disposable documentation user's TOTP enrollment](images/03-two-factor-enrollment.png)

**Inputs:** authenticator enrollment and a current code. **Output:** an authenticated role-specific session. The QR shown here belongs only to a disposable documentation account in isolated temporary storage. Real enrollment secrets must not be included in operational reports or demonstrations.

### 5.4 Cases and intake dashboard

![Cases and intake dashboard](images/04-cases-intake.png)

**Purpose:** start an investigation, choose a preset, or import records. Presets help demonstrate known typologies and expected behaviour. The case menu keeps the active case visible across investigation screens. The top bar provides search/command access, session information, and status indicators.

**Operator sequence:** select the intended dataset, open the case, inspect counts and warnings, then move to the alert queue. A demo case should remain visibly distinguished from a real imported case.

### 5.5 Import records and complaints

![Record import interface](images/05-import-records.png)

**Inputs:** accounts CSV, transactions CSV, supported bank-statement PDF content, and complaint text. **Processing:** parsing, normalisation, row-level validation, duplicate handling and optional OCR. **Outputs:** a case, accepted records, warnings/errors, and archived source evidence where the upload path supports it.

The current money model accepts positive whole rupees; unsupported fractional rupees are rejected instead of silently truncated. Complaint extraction is a deterministic English-pattern parser. It is not a multilingual language-model extraction system. PDF parsing depends on the statement layout; scans require the OCR dependency and may still need manual review.

### 5.6 Alert queue: investigation triage

![Alert queue with risk explanations](images/06-alert-queue.png)

**Purpose:** rank accounts for investigation. The queue exposes risk score, pass-through behaviour, dwell time, inflow/outflow and rule explanations. Selecting an account links triage to a deeper inspection of its relationships and transactions.

**Interpretation:** a high score means priority under the configured heuristic/model, not a calibrated probability of guilt. In the canonical case, A1 scores approximately **80.29/100** under the default logistic baseline. Older static project material contains a different score; this book uses the captured API result.

### 5.7 Money-flow graph and account inspection

![Directed money-flow graph](images/07-money-flow.png)

**Purpose:** show how victims, intermediate accounts, companies, a collector and an off-ramp connect. Nodes represent accounts; directed edges aggregate transfers between account pairs. Layout, zoom, quick-inspect controls and highlighted routes make the network navigable.

**Detailed functions:** account selection; incoming/outgoing relationships; account-level figures and reasoning; bounded victim-to-off-ramp paths; collector identification; graph motion controls and map navigation. Aggregated edges are a visual summary, so transaction replay remains important when several transfers share an edge.

### 5.8 Fund-trail replay

![Chronological fund-trail replay](images/08-fund-replay.png)

**Purpose:** explain how the observed network developed transaction by transaction. Replay orders supplied transactions and updates the displayed transfer/balance state as the user steps through time. It is particularly useful for showing the difference between money arriving at an account and later leaving it.

**Input:** normalised transaction chronology. **Output:** a sequence of historical ledger states. Replay is not a live bank feed and cannot show activity that was never imported.

### 5.9 Timeline

![Transaction timeline](images/09-network-timeline.png)

**Purpose:** inspect bursts of activity, ordering and timing across the case. A timeline complements the topology: two cases can have similar connections but very different time behaviour. Use it to relate incoming transfers, rapid forwarding and consolidation, then inspect the underlying rows before drawing conclusions.

### 5.10 Geographic view

![Illustrative geographic view](images/10-geographic-view.png)

**Purpose:** provide geographic context for the demo network and help explain cross-region relationships. Known sample entities have illustrative geography. The map must not be treated as verified device or account geolocation; arbitrary uploaded accounts do not automatically acquire a trustworthy location.

### 5.11 Kautilya Nexus: cross-case correlation demonstration

![Nexus correlation results](images/11-nexus-correlation.png)

**Inputs:** selected synthetic state datasets and supported identifiers such as phone, VPA, SIM or device. **Processing:** normalisation, keyed HMAC hashing, matching and relationship grouping. **Outputs:** common-identifier matches, linked entities and a correlation graph.

The demonstration shows how organisations might compare identifiers without placing raw values in the comparison payload. It runs inside one application with synthetic presets. It does not implement a deployed multi-agency network, formal privacy guarantees, or automatic authority to share operational records. Shared-key protection and access policy remain essential; hashing alone does not make sensitive data anonymous.

### 5.12 Nexus advisory

![Nexus joint advisory](images/12-nexus-advisory.png)

**Purpose:** translate correlation results into a reviewable coordination summary. The advisory gathers linked evidence and suggested follow-up context. A matching identifier is an investigative lead, not proof that all linked accounts have one owner or criminal purpose. External coordination requires verification and approved sharing procedures.

### 5.13 Copilot: restricted investigation queries

![Read-only Copilot query result](images/13-copilot.png)

**Purpose:** make common graph questions easier to ask. The current interpreter supports a limited set of intents, including senders to a node, connected accounts, shared directors, shared devices and top collectors. It maps recognised phrases to read-only operations.

**Boundary:** this is not a conversational LLM agent, unrestricted SQL interface, or autonomous investigator. Unsupported phrasing can fail to match an intent. Time-window semantics and aggregated graph queries need careful validation for operational use. A future LLM may help interpret questions, but authorised tools and deterministic results should remain the source of truth.

### 5.14 Legal references / Legal RAG

![Local legal-reference search](images/14-legal-references.png)

**Purpose:** retrieve potentially relevant passages from the local legal corpus and attach selected references to case work. The current engine splits source text into sections, builds a TF-IDF index, ranks cosine similarity and returns citation details. It can return no result rather than inventing a passage.

**Current integration detail:** `legal_rag/rag.py` and `data/legal/manifest.json` support provenance and reviewer metadata, including summary/verbatim status and verified-only retrieval. The API citation schema and existing UI do not expose all of those fields. Legacy act/file naming also requires reconciliation. Therefore a retrieved heading or internal `verified_index` flag must not be treated as a certified legal opinion or proof of verbatim official text.

**Use:** inspect the passage, original authoritative source, jurisdiction, date and applicability; obtain qualified review before acting. The software's hold-duration constants are implementation settings requiring legal validation, not universal statutory instructions.

### 5.15 Crypto watchlist

![Offline crypto watchlist matches](images/15-crypto-watchlist.png)

**Purpose:** flag supplied entities matching a local synthetic off-ramp/watchlist and present the related funds. The implemented matcher compares supported identifiers; it does not follow on-chain transactions, identify unknown wallets, or query live exchange intelligence.

The report workflow can produce a crypto/STR-related draft artifact. That is a document-generation feature, not a completed regulatory filing or a validated accusation against an exchange.

### 5.16 Victim refund shares and attribution

![Victim-attribution proposals](images/16-refund-attribution.png)

**Purpose:** show each victim's recorded loss, proposed attributable share, recovery percentage and contributing holding accounts. The primary method traces proportional ownership through the chronology. A separate loss-pro-rata method is a simpler allocation policy and should not be confused with transaction-provenance tracing.

**Output:** a proposal for officer review. No payment is sent by this screen. The case's ledger-derived remaining amount, a bank-confirmed hold and an actual refunded amount are separate facts. The mathematical example in Chapter 7 explains the calculation in detail.

### 5.17 Checks and approvals / agent workflow

![Deterministic agent workflow](images/17-agent-workflow.png)

**Purpose:** expose pipeline stages, step logs and the human approval boundary. The named stages are Triage, Tracer, Analyst, EntityResolver, Recovery, Legal and Report. They are software modules orchestrated by a supervisor class; the names do not mean seven independent language models.

Recovery introduces a human-review halt. Legal/report outputs follow the configured workflow rather than an autonomous decision to seize money. The trace helps explain which component produced an output and where approval is required.

### 5.18 Evidence and audit dashboard

![Evidence integrity dashboard](images/18-evidence-audit.png)

**Purpose:** inspect audit blocks, integrity status, Merkle information and downloadable evidence/report material. A hash chain connects events; a Merkle tree summarises evidence leaves and supports verification. Original source files have their own hashes where captured by ingestion.

**Interpretation:** verification indicates consistency with the supplied/sealed bytes and recorded chain. It does not prove that an original transaction is true, that no event was omitted before recording, or that a court must accept the material. Institutional custody, independent anchoring and trusted certificates are separate requirements.

### 5.19 Freeze proposal dashboard

![Prioritised freeze proposal](images/19-freeze-proposal.png)

**Purpose:** review candidate accounts, attributable remaining amounts and risk-weighted priorities before submission. The investigator adds a justification note and submits a request. A high rank helps organise review; it is not a legal direction and does not contact a bank by itself.

### 5.20 Sealed submission

![Submitted maker request](images/20-submitted-request.png)

Submission creates a request tied to a canonical case snapshot and fingerprint. Subsequent review must use that snapshot; changed case content can invalidate the approval attempt. The request history separates the maker's action from the checker's decision and provides a clear record of when the proposal entered review.

### 5.21 Supervisor dashboard

![Supervisor overview](images/21-supervisor-dashboard.png)

**Purpose:** make pending reviews and operational follow-up visible to the checker. Queue items lead into the submitted request. Operational review-time alerts are configurable workflow targets, distinct from legal hold deadlines. Supervisors should check the active case/request context before taking an action.

### 5.22 Supervisor review and verification

![Supervisor checks a sealed case snapshot](images/22-supervisor-review.png)

**Checks:** different maker/checker identity; snapshot hash; unchanged case fingerprint; conservation; audit integrity; evidence/Merkle integrity; and review checklist. The checker can approve, reject, or return a request according to the state machine. A stale or invalid snapshot should not be silently approved.

<!-- OPTIONAL_SCREENSHOTS -->

## 6. Architecture and technology

### 6.1 System architecture

![Kautilya system architecture](diagrams/architecture.svg)

The browser communicates with a FastAPI service over JSON APIs and PDF/binary downloads. The frontend's API client and case-data hook connect screen components to case endpoints. The backend stores durable authentication, case and freeze-request data in SQLite while maintaining process-local working caches. Domain modules perform analysis independently of the visual components.

### 6.2 Technology inventory

| Layer | Technologies in the repository | Responsibility |
|---|---|---|
| Frontend | React 18, TypeScript, Vite | Application shell, typed UI, local development/build |
| Interface | Tailwind utilities, CSS tokens, Radix, Lucide, IBM Plex fonts | Layout, dialogs, controls, icons and typography |
| Graph / maps | Cytoscape, Dagre, D3 utilities, SVG geographic assets | Network layout, graph interaction and visual summaries |
| API | Python, FastAPI, Pydantic, Uvicorn | Routes, validation, sessions and orchestration |
| Graph analysis | NetworkX | Directed graph, paths, centrality and collectors |
| Scoring / retrieval | NumPy, scikit-learn; optional XGBoost | Logistic baseline, research models, TF-IDF |
| Documents | pdfplumber, optional OCR, ReportLab, pyHanko | Extraction, report layout and PDF signing |
| Security | Argon2, PyOTP, JWT, Fernet, SHA-256, HMAC | Passwords, MFA, sessions, encrypted secrets and integrity |
| Storage | SQLite and local files | Users, cases, requests, source artifacts and generated outputs |
| Testing | pytest, Ruff, Vitest, Testing Library, Playwright | Backend checks, frontend checks and browser scenarios |
| Deployment | Docker, Compose, frontend server/proxy configuration | Reproducible local packaging |

Exact installed versions are governed by the dependency files and lockfile. A research dependency being installed does not mean its model is used on every request.

### 6.3 Core processing pipeline

![Record-to-analysis processing flow](diagrams/processing.svg)

1. Parse records and construct validated domain objects.
2. Remove duplicate transaction IDs, keeping the first occurrence.
3. Resolve or flag unknown account references according to the ingestion path.
4. Compute conservation/balance information.
5. Build a directed account graph with aggregated edges.
6. Extract behavioural features and fire explicit rules.
7. Compute baseline scores and explanations.
8. Trace victim provenance and rank proposed recovery targets.
9. Expose views, workflow artifacts and audit records through the API.

### 6.4 Persistence and operating model

Authentication data, case state and freeze requests use local SQLite storage. The application also writes or reads certificates, source evidence, model artifacts and generated reports. Case hydration can reconstruct analysis and workflow objects. A process-local cache remains part of the design, so the current supported deployment approach should use **one API worker** unless cache consistency is redesigned and tested.

Durability is not the same as high availability. Backups must cover both databases and the associated artifact/key directories with consistent restore procedures. A copied database without required encryption/signing keys may be insufficient to restore a usable installation.

## 7. How Kautilya tracks money — detailed explanation

### 7.1 Required data

An account has an identifier and role/type. Optional attributes include phone, device, IP, address, director, incorporation date, declared turnover, VPA and SIM identifier. A transaction has a transaction ID, sender, receiver, positive integer amount in rupees, timestamp and channel.

```csv
txn_id,from_account,to_account,amount,timestamp,channel
T01,V1,A1,800000,2024-01-15T10:05:00,UPI
T06,A1,CO_X,1000000,2024-01-15T10:40:00,NEFT
```

The two rows above illustrate the schema, not a complete valid case. Account metadata must accompany or be inferred for all referenced accounts. Normalised timestamps should use a consistent time basis; ambiguous timezones and incomplete statements need review.

### 7.2 Represent the ledger as a graph

Each account becomes a node. Each sender-to-receiver relationship becomes a directed edge. Multiple transfers between the same pair are aggregated for graph display, retaining transaction-related metadata. This reveals splitting, merging, circular movement and common collectors. The original transaction sequence remains necessary for correct temporal analysis.

![Canonical sample fund flow](diagrams/money-flow.svg)

### 7.3 Behavioural features

| Feature | Current calculation / meaning | Important interpretation |
|---|---|---|
| Inflow | Sum of supplied credits to an account | Not necessarily the bank's complete credits |
| Outflow | Sum of supplied debits from an account | Not necessarily the bank's complete debits |
| Pass-through ratio, PTR | `outflow / inflow`, or 0 when inflow is zero | High forwarding can warrant review; can exceed 1 with incomplete/opening-fund data |
| Retention | `1 − PTR` | A feature; not a guaranteed available balance |
| Dwell | Time from last credit to the qualifying debit moving at least 50% of inflow, clamped at zero | A specific heuristic, not a per-rupee residence-time calculation |
| Speed | `exp(−dwell_minutes / 120)` when dwell exists | Faster forwarding gives a larger signal |
| Unrelated senders | Count of distinct source account IDs | Distinct IDs are not proof of unrelated real people |
| Fan-in | `min(distinct_senders / 5, 1)` | Normalised consolidation signal |
| New counterparty | Historical novelty signal when the required prior window exists | Defaults to zero without supporting history |

Rules include multiple senders, fast forwarding, high pass-through and collector patterns. Their descriptions make a flag understandable even before the numeric score is considered.

### 7.4 Default explainable risk score

The default case pipeline uses a hand-set logistic baseline:

```text
z = −4.0 + 3.2 × PTR + 2.5 × speed + 1.1 × fan_in + 1.8 × new_counterparty
risk_score = 100 / (1 + exp(−z))
```

The captured A1 account receives ₹15,50,000 and sends ₹15,00,000. Its PTR is approximately 0.967742. Dwell is 35 minutes, speed approximately 0.747, fan-in 0.4 and historical novelty zero. These values produce approximately **80.29/100**.

The baseline explanation reports weighted feature contributions. A compatibility field named `shap_value` exists in some responses, but the default method is explicitly `logistic_weighted_term`; it should not be described as TreeSHAP. TreeSHAP belongs to the separate XGBoost research path. Risk scores are prioritisation signals, not empirically calibrated fraud probabilities.

### 7.5 Trace the ownership of commingled funds

Attribution maintains a running ledger of victim-origin fractions at each account. When several victims' funds enter the same account, an outgoing transfer carries a proportional mixture of those origins. Exact rational arithmetic reduces rounding drift during the calculation.

For example, A1 receives ₹8,00,000 from V1 and ₹7,50,000 from V2. Their proportions are `16/31` and `15/31`. Its ₹10,00,000 transfer to CO_X therefore carries those same ownership proportions at that point in the ledger. When CO_X combines these funds with another victim's money, later transfers are apportioned across the new combined pool.

If a debit requires money not explained by the supplied credits, the system must distinguish unattributed funds rather than invent a victim origin. Transfers returning to victims should not be counted again as fresh victim loss. Loops are handled through sequential ledger movement rather than repeatedly counting the same path as new money.

![Proportional attribution algorithm](diagrams/attribution.svg)

### 7.6 Canonical example: Operation Golden Hour

The bundled example has **13 accounts, 14 transactions and five victims**. The transaction date is part of the historical synthetic scenario; the documentation capture date is different.

| Stage | Supplied transfers | Total |
|---|---|---:|
| Victim payments | V1/V2 → A1; V3 → A2; V4 → A3; V5 → A4 | ₹31,00,000 |
| First layering | A1 → CO_X/CO_Y; A2 → CO_X/Z; A3/A4 → CO_Y | ₹29,50,000 |
| Consolidation from companies | CO_X → Z; CO_Y → Z | ₹21,50,000 |
| Exit from observed domestic chain | Z → OFFRAMP | ₹18,00,000 |

These stage totals must **not** be added together as total fraud loss: the same money moves more than once.

| Intermediary | Ledger-derived remaining amount |
|---|---:|
| A1 | ₹50,000 |
| A2 | ₹0 |
| A3 | ₹50,000 |
| A4 | ₹50,000 |
| CO_X | ₹3,00,000 |
| CO_Y | ₹4,00,000 |
| Z | ₹4,50,000 |
| **Total** | **₹13,00,000** |

The reconciliation is **₹31,00,000 = ₹18,00,000 exited + ₹13,00,000 remaining**. The remaining share is approximately **41.94%**. Z holds ₹4,50,000 of this total; it does not hold the entire ₹13,00,000.

<!-- ATTRIBUTION_TABLE -->

The figures above are captured from the application's default `traced` attribution response. Integer rounding uses a largest-remainder approach so reported shares reconcile with the target total. The API's historical field name `total_held` should be interpreted in context: this response can describe ledger-derived remaining funds before any bank acknowledgment.

### 7.7 Why traced attribution differs from loss-pro-rata

Loss-pro-rata divides a pot according to each victim's share of total reported loss. Transaction tracing follows the money that actually remains attributable through the supplied transfers. If one branch loses more money to an off-ramp, victims using that branch can have a lower recovery percentage. That is why the default traced results need not give every victim the same percentage of their loss.

An allocation method is still a proposal. Applicable legal directions, verified bank balances, competing claims and officer review can affect an actual distribution. The system does not settle the distribution itself.

### 7.8 Freeze priority and what-if analysis

Recovery prioritisation combines victim-attributed remaining balance with account risk, conceptually `attributed_balance × risk_score / 100`. Victims and off-ramps are not ordinary intermediate freeze candidates in this ranking. The resulting list is a review aid.

The what-if engine replays the supplied ledger under a hypothetical freeze time. Selected accounts stop sending, later incoming funds can be trapped, and downstream transfers are bounded by simulated available funds. Changing the delay shows how much could remain under that counterfactual. This is a simulation over known transactions, not a prediction of future criminal behaviour or a guarantee of recoverable cash.

### 7.9 Three separate recovery facts

| Term | What it establishes | What it does not establish |
|---|---|---|
| Traced remaining | Supplied ledger attributes money to intermediate accounts | Bank has confirmed that amount is available |
| Bank-confirmed hold | An officer recorded a bank reference, document and confirmed amounts | Money has been paid back to victims |
| Refunded / settled | External disbursement has actually occurred and is evidenced | Automatically implied by an attribution table or dispatched letter |

## 8. Maker-checker, signing and bank follow-up

### 8.1 State machine

![Freeze-request lifecycle](diagrams/freeze-lifecycle.svg)

The implemented states are `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `RETURNED_FOR_CHANGES`, `LETTERS_SIGNED`, `DISPATCHED`, `HOLD_ACTIVE`, `EXTENDED`, and `EXPIRED`. A returned request can return to draft; rejection and expiry are terminal states in the transition map. Valid transitions are checked in the backend.

### 8.2 Immutable review basis

A proposal includes a canonical snapshot and a case-state fingerprint. Hashing a stable representation allows the checker to detect a changed request or underlying case. The workflow verifies that the checker is not the maker. This separates preparation from approval and prevents an old analysis from being silently approved after case edits.

### 8.3 Letters and dispatch

Approved material is grouped by bank for document generation. PDF signing uses PKCS#7-related tooling through pyHanko and locally configured certificate material. Demo certificate generation makes the workflow demonstrable, but it is not equivalent to a certificate issued to an authorised institution.

The default dispatch path produces a local email/outbox artifact. Optional SMTP requires explicit configuration. “Dispatched” in the prototype must be read together with that transport mode: a local `.eml` file does not prove delivery to a bank, and a sent message does not prove the bank applied a hold.

### 8.4 Bank acknowledgment and deadlines

Confirmation records a reference, date, PDF acknowledgment and account-specific confirmed amounts, bounded by the proposal. Only this recorded confirmation advances the workflow to an active hold. In this book, any such confirmation is synthetic and was created solely to illustrate the interface.

Hold and notice clocks exist in the code, including 90-day and 15-day settings and extension handling. The source itself marks their legal basis for verification. They are documented here as application behaviour, not as universal legal requirements. The operational review SLA is a separate configurable timer.

## 9. Evidence, audit and reports

### 9.1 Evidence chain

![Evidence and report production flow](diagrams/evidence.svg)

Original source bytes, normalised transactions, analysis outputs and workflow events serve different purposes. A source hash identifies an uploaded file. An audit chain connects recorded actions. A Merkle root summarises a collection of evidence leaves. A PDF signature protects a signed document under the configured certificate. These mechanisms complement each other; none replaces the others.

### 9.2 Report types

| Report type | Main purpose | Review requirement |
|---|---|---|
| `freeze_letter` | Bank-oriented freeze/hold proposal or letter | Authorised supervisor and correct institution details |
| `refund_attribution` | Victim loss and proposed share calculations | Method, balances and external legal directions checked |
| `crypto_str` | Watchlist-related investigation/reporting draft | Source reliability and filing applicability verified |
| `evidence_dossier` | Consolidated analysis, citations and integrity information | Source completeness, custody and document accuracy reviewed |

The repository includes bundle-verification tooling. Preserve exported artifacts and their verification inputs together. A locally valid signature or hash demonstrates a technical property; describe evidence as **tamper-evident** rather than automatically “court-admissible.”

### 9.3 Source-document handling

The upload path archives original source material and exposes source-document retrieval/verification. A preloaded demo case may have no archived upload files, even though its normalised records and analysis exist. This distinction explains an empty source-document panel without implying that the graph failed to load.

## 10. Intelligence, entities and research modules

### 10.1 Entity resolution

Entity modules look for shared attributes such as phones, devices/SIMs, IPs and directors, and for company-related patterns. These signals can connect accounts beyond direct transfers. Shared identifiers must be investigated in context: shared infrastructure, households, business services and input errors can also create links. An in-memory entity store is not a complete deployed cross-agency identity registry.

### 10.2 Optional model research

The repository contains model training, XGBoost and Isolation Forest scoring, blended scores, explanations and evaluation scripts. The default case path remains the deterministic logistic baseline unless the optional ML path is explicitly selected. Model artifacts and saved evaluation results should be versioned with their dataset, feature definition and threshold.

### 10.3 Federated and graph research

Federated-learning code demonstrates client partitioning and model aggregation in a controlled simulation. It does not provide a running distributed network between independent institutions or a formal differential-privacy guarantee. The graph comparison is a structural/random-walk feature experiment with a classifier; it should not be presented as a fully trained production graph neural network without additional evidence.

### 10.4 Feedback and retraining

Feedback/retraining modules demonstrate how reviewed outcomes could improve models and how regression checks could protect quality. A complete operational loop still needs durable feedback governance, reviewer attribution, representative labels, controlled deployment and monitoring. These are engineering/research components rather than an end-to-end feedback-management screen.

## 11. Local LLM integration: present state and useful future role

### 11.1 Present state

The project includes an LLM abstraction, a working template drafter, Ollama configuration and placeholder model-based extraction/drafting methods. The Ollama drafter is not a completed inference integration. Running Ollama or setting `OLLAMA_HOST` alone does not turn the current Copilot or legal search into a generative assistant.

### 11.2 Where a local model would help

| Use case | Useful model contribution | Deterministic check that should remain |
|---|---|---|
| Complaint intake | Convert narrative wording into structured candidate fields | Schema, amounts, dates, account IDs and source-span verification |
| Plain-language case summary | Explain a complex graph to an officer or reviewer | Every amount and path resolved from case data |
| Query interpretation | Map varied wording to allowed read-only tools | Intent allowlist, role checks and tool argument validation |
| Draft notices / reports | Assemble readable drafts from approved facts | Legal citations, templates, supervisor approval and signing |
| Multilingual assistance | Translate/summarise complaint text and explanations | Human verification of names, numbers and legal terminology |
| Evidence navigation | Point to relevant records or cited passages | Source identifiers and retrievable evidence links |

Local execution can reduce the need to send sensitive case material to an external model service and can support disconnected operation when all model assets are already installed. It does not automatically ensure privacy: logs, telemetry, cloud fallbacks, model downloads, permissions and hardware access must also be controlled. CPU memory, model size and latency must be measured on the target machine.

### 11.3 Recommended integration flow

![Proposed local-LLM integration](diagrams/local-llm.svg)

1. Retrieve only permitted, relevant case facts and legal passages.
2. Send a bounded prompt to a local inference adapter.
3. Require structured output containing facts, source IDs and uncertainty.
4. Validate amounts, account references, paths and citations against deterministic data.
5. Reject unsupported content or fall back to the template drafter.
6. Present a draft to the officer; retain existing supervisor/signing gates.
7. Audit the model version, prompt/template version and accepted output without unnecessary sensitive logging.

The LLM should never calculate authoritative balances, invent legal authority, autonomously freeze funds, or modify source evidence. Its best role is **interpretation and drafting around verified calculations**. For implementation reference, Ollama documents [structured outputs](https://docs.ollama.com/capabilities/structured-outputs); this link describes an available mechanism, not a feature already completed in Kautilya.

## 12. Data contracts and API organisation

### 12.1 Principal data objects

| Object | Essential content |
|---|---|
| Account | ID, type, optional identity and company attributes |
| Transaction | ID, source, destination, integer amount, timestamp, channel |
| Case | Metadata, accepted accounts/transactions, analysis result and workflow state |
| Alert | Account, score, features, triggered rules and explanation method |
| Attribution result | Method, victim loss, remaining amount, unattributed amount, victim shares and paths |
| Freeze request | Maker/checker identities, state, sealed snapshot, fingerprint and decision history |
| Bank confirmation | Reference, date, acknowledgment artifact and confirmed amounts |
| Citation | Source/chunk identifiers, passage, score and available provenance metadata |
| Audit/evidence item | Event or payload, hash linkage and verification material |

### 12.2 API groups

The app includes authentication routes, case loading/upload, analysis views, approval/hold actions, report generation, source-document access and Nexus operations. Frontend development normally accesses them through the `/api` proxy; backend route paths and mounted prefixes are defined in Python. FastAPI's local `/docs` and `/openapi.json` are the runtime contract.

An automatically generated route inventory appears in Appendix B. It records declared paths and source files; mounted prefixes are listed separately so a declaration is not confused with a final URL. The inventory is a navigation aid, not a replacement for the typed request/response schemas.

### 12.3 Validation and error handling

Parsing reports row-level errors rather than assuming every input row is valid. Missing or inconsistent identifiers, unsupported fractional amounts, malformed timestamps and OCR noise require review. Duplicate transaction IDs keep the first occurrence, which means conflicting duplicates should be investigated rather than treated as a complete reconciliation policy.

Authentication failures, forbidden roles, missing cases, stale snapshots and illegal transitions are separate failure classes. Client-side success messages should be interpreted alongside the actual backend state. Sensitive mutation requests require a valid session and CSRF token.

## 13. Folder structure and module guide

```text
Kautilya/
├── backend/
│   ├── kautilya/
│   │   ├── api/             HTTP routes, request/response schemas, roles
│   │   ├── auth/            Passwords, TOTP, sessions, CLI provisioning
│   │   ├── agents/          Deterministic workflow stages and approval halt
│   │   ├── audit/           Hash-chained event recording
│   │   ├── copilot/         Restricted query interpretation
│   │   ├── crypto/          Offline watchlist matching
│   │   ├── datagen/         Synthetic cases, camouflage and typologies
│   │   ├── db/              SQLite case-state persistence
│   │   ├── drafting/        Template-oriented drafting helpers
│   │   ├── entities/        Shared-identifier and company analysis
│   │   ├── evaluation/      Model evaluation utilities
│   │   ├── evidence/        Merkle evidence and verification
│   │   ├── features/        Behavioural features and rules
│   │   ├── federated/       Federated/structural research experiments
│   │   ├── feedback/        Feedback storage experiment
│   │   ├── graph/           Graph construction and analysis
│   │   ├── ingestion/       Parsing, validation, extraction, source evidence
│   │   ├── legal_rag/       Local reference retrieval and provenance
│   │   ├── llm/             Drafter abstraction and incomplete Ollama adapter
│   │   ├── nexus/           Hashed identifier correlation demonstration
│   │   ├── recovery/        Attribution, balances, priority, requests, deadlines
│   │   ├── reports/         PDF composition, signing and dispatch
│   │   ├── scoring/         Baseline, optional ML, explanations, retraining
│   │   ├── config.py        Runtime defaults and paths
│   │   ├── formulas.py      Shared financial/analytical formulas
│   │   └── pipeline.py      Case analysis orchestration
│   ├── models/              Saved research model artifacts
│   ├── scripts/             Training, checks, benchmark and verification tools
│   └── tests/               Backend regression and workflow tests
├── frontend/
│   ├── src/
│   │   ├── api/             Typed client and response definitions
│   │   ├── components/      Feature screens and reusable controls
│   │   ├── hooks/           Case-data and application hooks
│   │   ├── lib/             Shared libraries/helpers
│   │   ├── styles/          Design tokens and styling
│   │   ├── utils/           Mapping and presentation utilities
│   │   ├── __tests__/       Component tests
│   │   ├── test/            Test setup
│   │   └── App.tsx          Application shell and view composition
│   ├── e2e/                Browser smoke and maker-checker scenarios
│   ├── public/             Local fonts and public assets
│   ├── package.json        Frontend scripts/dependencies
│   └── vite.config.ts      Development proxy/build configuration
├── data/
│   ├── sample/             Canonical CSV/PDF/complaint examples and test cases
│   └── legal/              Local corpus and provenance manifest
├── evaluation/             Saved metrics and benchmark output
├── docker/                 Container build/proxy files
├── scripts/                Repository-level utilities
├── streamlit_fallback/     Legacy fallback; not the primary supported UI
├── docs/
│   ├── assets/             Existing documentation assets
│   ├── screenshots/        Older screenshots; not used for this book
│   └── documentation/      This book, fresh images, diagrams and build tools
├── .github/workflows/      Continuous-integration configuration
├── .env.example            Configuration examples
├── docker-compose.yml      Local service orchestration
├── README.md               Existing repository overview
└── KAUTILYA_REVIEW.readme   Separate prior engineering/hackathon review
```

Appendix C contains an automatically generated source-file inventory for precise navigation. Dependencies, caches, generated binaries and private runtime state are intentionally excluded. This prevents a folder listing from exposing credentials or becoming dominated by `node_modules`.

## 14. Installation and local operation

### 14.1 Prerequisites

Use a Python version supported by the repository's dependency/CI setup, Node.js compatible with the frontend lockfile, and a modern browser. PDF/OCR functionality may require additional system packages. Offline deployment requires pre-installing Python/Node dependencies, fonts, OCR assets and any future model weights before disconnecting the machine.

### 14.2 Windows PowerShell development setup

Run from the repository root. The commands below are a setup guide, not an instruction to overwrite an existing installation's keys or data.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
$env:PYTHONPATH = Join-Path (Get-Location) 'backend'
$env:DATA_DIR = Join-Path (Get-Location) 'data'
$env:KAUTILYA_AUTH_DIR = Join-Path (Get-Location) 'auth_data'
$env:KAUTILYA_CERT_DIR = Join-Path (Get-Location) 'certs'
python -m kautilya.auth.cli init-keys
python -m kautilya.auth.cli create-user --username investigator1 --role investigator --display-name 'Investigator One'
python -m kautilya.auth.cli create-user --username supervisor1 --role supervisor --display-name 'Supervisor One'
python -m uvicorn kautilya.api.main:app --host 127.0.0.1 --port 8000 --workers 1
```

The user-creation command prompts for a password when one is not supplied. Use separate identities for maker and checker. In a second terminal:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The application uses the configured development proxy to reach the backend. A `.env.example` file is documentation; Python's `os.getenv` does not automatically load it. Export variables explicitly or use a deployment mechanism that loads them.

### 14.3 Configuration guide

| Setting | Purpose |
|---|---|
| `DATA_DIR` | Root containing sample and legal data |
| `KAUTILYA_AUTH_DIR` | Local authentication/key storage root |
| `KAUTILYA_AUTH_DB` | Optional explicit authentication database path |
| `KAUTILYA_STATE_DB` | Optional case-state database path |
| `KAUTILYA_FREEZE_DB` | Optional freeze-request database path |
| `KAUTILYA_CERT_DIR` | Signing certificate storage |
| `KAUTILYA_REVIEW_ALERT_MINUTES` | Operational review-time alert threshold |
| `KAUTILYA_NEXUS_SALT` | Controlled shared secret for Nexus demonstration matching |
| `KAUTILYA_DEV_API` | Frontend development backend target |
| `VITE_API_BASE` | Frontend API base configuration |
| `OLLAMA_HOST`, `OLLAMA_MODEL` | Future/local-LLM adapter configuration; not a completed integration |

Use the source configuration modules for all supported options and defaults. Do not commit authentication secrets, databases, production certificates or real case records.

### 14.4 Container and production considerations

Compose and Dockerfiles provide local packaging, but a production deployment additionally needs TLS, restricted network exposure, managed secrets, persistent volumes, backups, resource limits, monitoring and institution-specific access controls. Keep one backend worker under the current cache design. The Streamlit fallback is legacy and has compatibility/security limitations; use the React application as the primary interface.

### 14.5 Troubleshooting

| Symptom | First checks |
|---|---|
| Authentication unavailable | Key initialization, auth directory and service environment |
| TOTP rejected | Correct enrolled identity, system/authenticator clock and current code |
| Empty legal or sample data | Explicit absolute `DATA_DIR`, expected files and access permissions |
| Frontend cannot reach API | Backend health, proxy target, port and browser network response |
| PDF extraction fails | PDF layout/text content, OCR installation and parsing errors |
| Approval rejected | Maker/checker identity, current request state, fingerprint and verification results |
| Letter exists but no hold | Dispatch transport and separate bank-confirmation step |
| Source panel empty for demo | Demo loader may not archive original upload bytes |
| Results differ from old README | Current code, selected scoring path, data and thresholds take precedence |

## 15. Testing, validation and measured limits

### 15.1 Test layers in the repository

Backend tests cover parsing, financial formulas, attribution, graph/scoring behaviour, authentication, persistence, reports, dispatch, trust checks and maker-checker transitions. Frontend tests cover application shell, login/upload, graphs, recovery, attribution and feature screens. Playwright scenarios cover browser workflows, including multi-role review.

Typical commands, run with the appropriate dependencies and environment:

```powershell
python -m pytest backend/tests
python -m ruff check backend
```

From `frontend/`:

```powershell
npm test
npm run build
npm run test:e2e
```

Browser-test server management depends on `frontend/playwright.config.ts`; inspect its environment flags and browser requirements. These commands are documented entry points. This documentation task is not a claim that the entire regression suite was rerun or passed.

### 15.2 Evidence gathered for this book

Fresh browser captures exercised authentication, demo loading, investigation views, Nexus, Copilot, legal search, attribution and the maker-checker workflow. The capture manifest records completed screenshots and errors. Captured API facts support the worked money-tracing example. Documentation checks verify image references and generated artifact integrity. Synthetic acknowledgment artifacts, if present, are clearly marked as such.

### 15.3 Saved performance and model results

The repository's saved core benchmark reports an attribution run over **100,000 transactions and 42 accounts in approximately 2.79 seconds** on its recorded environment. That is a stored microbenchmark, not a new load test performed for this book. It excludes important production costs such as concurrent HTTP traffic, report signing, storage pressure and larger graph cardinality.

Saved research evaluation files contain model precision/recall/F1 figures from synthetic datasets. They are useful experiment records but do not establish operational fraud-detection accuracy. Dataset provenance, leakage checks, representative negatives, threshold selection, class imbalance and temporal holdouts matter before making an accuracy claim to judges or users.

## 16. Security, privacy and responsible use

### 16.1 Implemented mechanisms

Local password hashing, encrypted TOTP secrets, session cookies, CSRF verification, role checks, maker/checker identity separation, immutable snapshots, audit hashes and report signing form several layers of protection. These address different threats and should be tested independently.

### 16.2 Remaining deployment requirements

Before real institutional use, validate case-level authorisation, organisation isolation, artifact access controls, secret rotation, trusted certificates, secure transport, upload/resource limits, backup restoration, retention policy, audit anchoring and incident response. Local processing does not protect against an already compromised workstation or an authorised user exporting sensitive data.

### 16.3 Interpretation safeguards

Do not equate an alert with guilt, a graph edge with beneficial ownership, a shared identifier with a single person, a legal retrieval hit with applicable authority, a simulated balance with a bank balance, or a generated report with a completed legal process. Kautilya should support informed investigation and review, with visible uncertainty and source evidence.

## 17. Scaling roadmap and practical enhancements

### 17.1 Improve product clarity first

Use consistent terms for traced remaining, proposed freeze, approved amount, bank-confirmed hold and refund. Surface data-quality warnings near the decision they affect. Carry legal provenance through API schemas and UI badges. Align risk bands across backend and frontend. Clearly label synthetic geography, watchlists and Nexus presets.

### 17.2 Strengthen correctness and governance

Add explicit opening balances and minor-unit currency support if paise/multi-currency data is required. Define duplicate-conflict and incomplete-statement policies. Harden timezone and temporal-query behaviour. Validate legal corpus naming and source metadata end to end. Expand cross-role/cross-case and stale-snapshot regression scenarios.

### 17.3 Scale the architecture deliberately

| Stage | Suggested evolution | Evidence to require |
|---|---|---|
| Local pilot | One worker, controlled datasets, measured resource limits | Reproducible install, restore test, complete workflow |
| Team deployment | Central durable database, object storage, case assignments | Concurrent authorisation and consistency tests |
| Larger workloads | Background jobs, bounded graph queries, pagination, streamed intake | Latency, memory and throughput by transaction/account count |
| Multi-organisation use | Tenant isolation, approved sharing protocol, managed keys | Independent access-control and privacy review |
| Operational integrations | Authenticated bank/status connectors and reconciliation | Sandbox-to-production acceptance evidence and idempotency |
| Local LLM assistance | Validated structured-output adapter and fallback | Factuality, citation, latency and privacy evaluation |

Avoid simply increasing Uvicorn workers while keeping process-local caches. Separate long-running parsing/signing/model jobs from interactive requests when measurements justify it.

### 17.4 What makes a strong hackathon presentation

A strong demonstration is one coherent story: import a complaint's records, identify a suspicious pass-through account, follow funds to the collector, explain the remaining amount, submit a sealed proposal, switch to a distinct supervisor, and show a signed artifact plus verification. Finish by distinguishing the prototype's implemented workflow from the external bank action it would support.

A 90+/100 score cannot be guaranteed without the actual rubric and competing submissions. The most defensible strengths are an understandable problem, transparent calculations, a clear interface, a functioning multi-role workflow, reproducible artifacts and honest boundaries. Add measured usability/performance evidence rather than claiming that every research module is production-ready.

## 18. Suggested demonstration script

| Time | Action | Explanation |
|---|---|---|
| 0:00–0:30 | Landing and problem | “We connect the complaint-to-recovery investigation workflow.” |
| 0:30–1:00 | Open canonical case | “These are synthetic records: five victims and ₹31 lakh.” |
| 1:00–1:45 | Alert A1 and graph | Explain PTR, 35-minute dwell, collector and off-ramp |
| 1:45–2:15 | Replay and attribution | Reconcile ₹18 lakh exited with ₹13 lakh remaining |
| 2:15–3:00 | Submit and supervisor review | Show different identities, sealed snapshot and checks |
| 3:00–3:45 | Signed letter and acknowledgment form | Separate dispatch from an externally confirmed hold |
| 3:45–4:15 | Evidence verification | Show integrity mechanisms and original-source distinction |
| 4:15–5:00 | Nexus / future LLM and limitations | Explain one extension, its current status and next validation step |

Use pre-provisioned demo identities and synthetic datasets. Never display real enrollment secrets, credentials or case records during a public presentation.

## 19. Glossary

| Term | Meaning in this project |
|---|---|
| Mule account | An account type/label used in the case; suspicious usage still requires investigation |
| Collector | An account consolidating substantial incoming funds in graph analysis |
| Off-ramp | A supplied endpoint where funds leave the observed recoverable network |
| PTR | Pass-through ratio: supplied outflow divided by supplied inflow |
| Dwell | The implemented forwarding-time heuristic |
| Attribution | Assigning remaining funds to victim origins through the supplied chronology |
| Maker-checker | One identity prepares; a different authorised identity reviews |
| Snapshot | Canonical sealed representation of the case at submission |
| Hash chain | Sequence of records linked by cryptographic hashes |
| Merkle root | Compact hash representing a tree of evidence hashes |
| HMAC | Keyed hash used for controlled identifier comparison |
| RAG | Retrieval-augmented generation in general; the current legal module performs retrieval without a completed generative model |
| TOTP | Time-based one-time password used for second-factor verification |
| PKCS#7 | Cryptographic message/signature format used in the PDF-signing workflow |
| SLA | Operational service/review target; distinct from a legal deadline |

## 20. Sources, provenance and maintenance

### 20.1 Primary project evidence

This book is based on the current backend/frontend source, domain models, feature implementations, sample data, test definitions, local configuration, saved evaluation artifacts and newly captured application results. Important implementation entry points include `pipeline.py`, `features/behaviour.py`, `scoring/logistic_core.py`, `recovery/attribution.py`, `recovery/freeze_requests.py`, `legal_rag/rag.py`, `api/schemas.py`, `App.tsx` and the feature component directories.

The capture manifest and API facts reside in `capture/`. Fresh PNGs are in `images/`; editable generated SVGs are in `diagrams/`. The documentation tool scripts are kept in `tools/`. Older screenshots in the repository were not used to illustrate the current interface.

### 20.2 External context sources

- [RBI Annual Report 2024–25](https://www.rbi.org.in/Scripts/AnnualReportPublications.aspx?Id=1431): dated digital-payments context.
- [PIB / Ministry of Home Affairs, 4 February 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2223095&lang=1&reg=3): national financial cyber-fraud response context.
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs): reference for a proposed future adapter.
- [NCRB BNSS index](https://www.ncrb.mha.gov.in/uploads/SankalanPortal/IndexBNSS.html): authoritative-source navigation for legal verification, not a substitute for reviewing the applicable official text.

### 20.3 Rebuilding this documentation

```powershell
node docs/documentation/tools/capture.cjs
python docs/documentation/tools/build.py
node docs/documentation/tools/print.cjs
```

Capture requires installed backend/frontend dependencies and Chrome. It uses disposable synthetic accounts and isolated temporary databases. Build requires Python Markdown support; PDF printing uses the installed Playwright/Chrome tooling. The book describes a dated snapshot, so repeat captures and validate calculations after feature changes. Review the capture manifest before publishing a rebuilt edition.

## Appendix A. Documentation artifact index

<!-- ARTIFACT_INDEX -->

## Appendix B. Declared API route inventory

<!-- API_INVENTORY -->

## Appendix C. Source-file inventory

<!-- FILE_INVENTORY -->
