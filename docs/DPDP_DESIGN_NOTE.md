# Kautilya DPDP Compliance Design Note

> **Status**: Design note only. No legal claims are made.
> This document outlines how Kautilya's architecture addresses the
> Digital Personal Data Protection Act, 2023 (DPDP Act) principles.
> All statements below are engineering design intentions and must be
> reviewed by qualified legal counsel before deployment. VERIFY.

---

## 1. Consent (Section 6, DPDP Act 2023)

**Design principle**: Kautilya processes personal data (account numbers,
phone numbers, device identifiers, transaction records) under the lawful
purpose exemption for prevention and detection of financial crime, as
provided under Section 7(i) of the DPDP Act and the Prevention of Money
Laundering Act, 2002.

**Implementation**:
- The system does NOT collect data directly from data principals.
- All data is ingested from banking institutions who are the Data
  Fiduciaries and are responsible for obtaining necessary consent or
  relying on lawful processing grounds.
- The system logs the legal basis for each data processing action
  in the cryptographic audit trail.

> [!WARNING]
> VERIFY: Whether the law enforcement / regulatory exemption under
> Section 7 of the DPDP Act covers all data processing activities
> performed by Kautilya. Consult legal counsel.

---

## 2. Purpose Limitation (Section 5, DPDP Act 2023)

**Design principle**: Data is processed only for the specified purpose
of financial crime investigation and regulatory compliance.

**Implementation**:
- The copilot query engine enforces a strict allow-list of read-only
  queries. No ad-hoc analytics or profiling beyond the investigation
  scope is permitted.
- Role-based access control limits data visibility by user role
  (viewer / investigator / supervisor).
- All queries and their results are logged to the audit trail.
- The system does not perform marketing, advertising, or any
  secondary processing of personal data.

---

## 3. Data Minimisation

**Design principle**: Only data necessary for the investigation is
processed and retained.

**Implementation**:
- Account details are masked for viewer-role users (only last 4 digits
  of account numbers and phone numbers are visible).
- The synthetic data generator creates realistic but entirely fictional
  data for testing and training — no real personal data is used.
- Feature extraction reduces raw data to aggregate statistical measures
  (pass-through ratios, dwell times) rather than retaining individual
  transaction details longer than necessary.

---

## 4. Data Retention (Section 8(7), DPDP Act 2023)

**Design principle**: Personal data is retained only as long as
necessary for the investigation purpose or as required by law.

**Implementation recommendations** (not yet implemented):
- [ ] Add configurable retention periods per data category.
- [ ] Implement automated archival after case closure + retention period.
- [ ] PMLA Section 12 requires banks to maintain records for 5 years
      from the date of transaction. The system should align with this.
- [ ] Implement data aging policies that redact personal identifiers
      after the retention period while preserving aggregate statistics.

> [!NOTE]
> VERIFY: Exact retention periods for different data categories
> under PMLA vs DPDP Act. These may conflict; legal counsel should
> advise on precedence.

---

## 5. Right to Erasure (Section 12, DPDP Act 2023)

**Design principle**: Data principals have the right to request erasure
of their personal data, subject to legal retention requirements.

**Implementation considerations**:
- The immutable SHA-256 hash chain and Merkle tree evidence bundles
  are designed for tamper-evidence. Full erasure of evidence items
  would invalidate the cryptographic chain.
- **Proposed approach**: Implement "cryptographic erasure" — replace
  personal data fields with redacted markers while preserving the
  hash chain integrity by storing the original hashes separately
  under access control.
- Erasure requests during active investigations may be deferred under
  the law enforcement exemption.

> [!CAUTION]
> VERIFY: Whether cryptographic erasure (redaction preserving hash
> integrity) satisfies the DPDP Act's erasure requirements. This is
> an open legal question.

---

## 6. Security Safeguards (Section 8, DPDP Act 2023)

**Implementation**:
- All data processing is on-premise (air-gapped, no cloud dependencies).
- Role-based access control with supervisor approval gates.
- SHA-256 hash chain provides tamper-evident audit logging.
- Merkle tree evidence bundles with QR-verifiable root hashes.
- No personal data leaves the system without explicit export action
  logged in the audit trail.

---

## 7. Open Questions for Legal Review

| # | Question | Status |
|---|----------|--------|
| 1 | Does Section 7 exemption cover all Kautilya processing activities? | VERIFY |
| 2 | What retention period applies: PMLA 5 years or DPDP default? | VERIFY |
| 3 | Is cryptographic erasure sufficient under Section 12? | VERIFY |
| 4 | Must the system notify data principals when their data is processed? | VERIFY |
| 5 | Does cross-case entity memory require additional consent? | VERIFY |
| 6 | What is the Data Fiduciary vs Processor boundary for Kautilya? | VERIFY |
