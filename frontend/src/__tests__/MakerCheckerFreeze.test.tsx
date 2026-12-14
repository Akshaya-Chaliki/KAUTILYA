import { AxiosError, AxiosHeaders } from "axios";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import type { FreezeItem, FreezeRequestItem, VerificationCheckItem } from "../api/types";
import { MakerCheckerFreezePanel } from "../components/freeze/MakerCheckerFreezePanel";

const ALL_7_CHECKS_PASS: VerificationCheckItem[] = [
  { name: "Different maker and checker", passed: true, detail: "inv_1 vs sup_1" },
  { name: "Sealed snapshot hash", passed: true, detail: "SHA-256 verified" },
  { name: "Case unchanged", passed: true, detail: "Fingerprint matches" },
  { name: "Money conservation", passed: true, detail: "Conserved ₹31,00,000" },
  { name: "Audit chain", passed: true, detail: "Hash chain intact" },
  { name: "Merkle root", passed: true, detail: "Root verified" },
  { name: "Investigator checklist", passed: true, detail: "All 3 attested" },
];

const CANDIDATES: FreezeItem[] = [
  { account_id: "CO_Y", balance: 400_000, risk: 91.2, priority: 364_800 },
  { account_id: "Z", balance: 350_000, risk: 94.5, priority: 330_750 },
];

function makeSampleRequest(
  overrides: Partial<FreezeRequestItem> = {}
): FreezeRequestItem {
  return {
    id: "FRQ-11223344",
    case_id: "case-demo-1",
    created_by: "inv_1",
    created_by_name: "Insp. Kavita",
    created_by_role: "investigator",
    status: "SUBMITTED",
    target_accounts: [
      {
        account_id: "CO_Y",
        display_name: "Apex Logistics Shell",
        bank_name: "Deccan Union Bank",
        held_amount: 400_000,
        risk_score: 91.2,
        priority: 364_800,
      },
      {
        account_id: "Z",
        display_name: "Bluepeak Enterprises",
        bank_name: "Bharat Nagarik Bank",
        held_amount: 350_000,
        risk_score: 94.5,
        priority: 330_750,
      },
    ],
    total_held_amount: 750_000,
    investigator_note: "Rapid 4-hop layering into Collector Z.",
    checklist: {
      conservation_passed: true,
      evidence_verified: true,
      legal_basis_attached: true,
    },
    snapshot: {
      case_id: "case-demo-1",
      case_fingerprint: "fp-abc123",
      investigator_note: "Rapid 4-hop layering into Collector Z.",
      conservation: {
        conserved: true,
        victim_outflow: 3_100_000,
        offramp_inflow: 1_800_000,
        intermediary_balances: 1_300_000,
      },
      graph_summary: {
        num_nodes: 13,
        num_edges: 14,
        top_collector: "Z",
        victim_offramp_paths: [["V1", "A1", "Z"]],
        edges: [],
      },
      balances: {
        total_recoverable: 1_300_000,
        recovery_share: 0.4194,
        targeted_total: 750_000,
        by_account: { CO_Y: 400_000, Z: 350_000 },
      },
      bank_groups: [
        { bank_name: "Deccan Union Bank", account_ids: ["CO_Y"], total_held: 400_000 },
        { bank_name: "Bharat Nagarik Bank", account_ids: ["Z"], total_held: 350_000 },
      ],
      account_reasons: [
        {
          account_id: "Z",
          display_name: "Bluepeak Enterprises",
          bank_name: "Bharat Nagarik Bank",
          role: "company",
          held_amount: 350_000,
          risk_score: 94.5,
          rules: [{ name: "collector_node", reason: "3+ senders" }],
          shap_reasons: [],
        },
      ],
      what_if_curve: [
        { delay_hours: 0, recoverable: 750_000, leakage: 0, leakage_pct: 0 },
        { delay_hours: 6, recoverable: 250_000, leakage: 500_000, leakage_pct: 66.7 },
      ],
      evidence: {
        merkle_root: "99aabbccddeeff0011223344",
        merkle_valid: true,
        audit_chain_valid: true,
        latest_audit_hash: "deadbeef12345678",
      },
      legal_references: [
        {
          chunk_id: "bnss_2023::s106",
          act: "BNSS 2023",
          section_number: "106",
          heading: "Provisional seizure",
          source_file: "bnss_2023.txt",
        },
      ],
      statutory_hold_note:
        "Hold clock (90-day window) — VERIFY WITH A LEGAL SOURCE.",
    },
    snapshot_hash: "778899aabbccddeeff00112233445566778899aabbccddeeff00112233445566",
    submitted_at: "2026-12-06T10:00:00+00:00",
    review_started_at: null,
    reviewed_by: null,
    reviewed_by_name: null,
    reviewed_at: null,
    review_reason: null,
    signed_letters: [],
    dispatched_by: null,
    dispatched_at: null,
    dispatch_channel: null,
    dispatch_reference: null,
    created_at: "2026-12-06T09:58:00+00:00",
    updated_at: "2026-12-06T10:00:00+00:00",
    pending_age_minutes: 34.5,
    review_alert_threshold_minutes: 30,
    review_alert_exceeded: true,
    statutory_hold_note:
      "Hold clock (90-day window) — VERIFY WITH A LEGAL SOURCE.",
    masked: false,
    events: [
      {
        id: 1,
        old_status: null,
        new_status: "DRAFT",
        actor: "inv_1",
        actor_name: "Insp. Kavita",
        role: "investigator",
        reason: "Draft created",
        audit_block_hash: "1111222233334444",
        timestamp: "2026-12-06T09:58:00+00:00",
      },
      {
        id: 2,
        old_status: "DRAFT",
        new_status: "SUBMITTED",
        actor: "inv_1",
        actor_name: "Insp. Kavita",
        role: "investigator",
        reason: "Rapid 4-hop layering into Collector Z.",
        audit_block_hash: "5555666677778888",
        timestamp: "2026-12-06T10:00:00+00:00",
      },
    ],
    ...overrides,
  };
}

describe("MakerCheckerFreezePanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient, "fetchDispatchOutbox").mockResolvedValue({
      gmail_eligible: true, demo_gmail: true, smtp_configured: true,
      from_address: "demo.sender@gmail.com", targets: [], dispatches: [],
      case_id: "case-demo-1", masked: false, smtp_host: "smtp.gmail.com", smtp_port: 587,
    });
  });

  it("allows Investigator to fill note, verify checklist, submit request, and view supervisor return comments", async () => {
    const returnedItem = makeSampleRequest({
      status: "RETURNED_FOR_CHANGES",
      review_reason: "Attach bank UTR reference in note.",
      pending_age_minutes: null,
      review_alert_exceeded: false,
    });
    const submittedItem = makeSampleRequest({ status: "SUBMITTED" });

    vi.spyOn(apiClient, "listFreezeRequests")
      .mockResolvedValueOnce({
        items: [returnedItem],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      })
      .mockResolvedValue({
        items: [submittedItem],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      });
    vi.spyOn(apiClient, "getFreezeRequestDetail")
      .mockResolvedValueOnce(returnedItem)
      .mockResolvedValue(submittedItem);
    const createSpy = vi
      .spyOn(apiClient, "createFreezeRequestDraft")
      .mockResolvedValue(makeSampleRequest({ status: "DRAFT" }));
    const submitSpy = vi
      .spyOn(apiClient, "submitFreezeRequest")
      .mockResolvedValue(submittedItem);

    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="investigator"
        currentUsername="inv_1"
      />
    );

    expect(await screen.findByTestId("mc-review-panel")).toHaveTextContent(
      "Attach bank UTR reference in note."
    );
    expect(screen.queryByTestId("mc-supervisor-actions")).not.toBeInTheDocument();

    const user = userEvent.setup({ delay: null });
    await user.type(
      screen.getByTestId("mc-note-input"),
      "Added UTR chain for collector freeze."
    );
    await user.click(screen.getByTestId("mc-submit-btn"));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId("mc-status-timeline")).toHaveTextContent(
      "SUBMITTED"
    );
  });

  it("enforces separation of duties on Supervisor's own request and approves peer request in one Verify & approve call with optional note", async () => {
    const ownReq = makeSampleRequest({
      id: "FRQ-OWN0001",
      created_by: "sup_1",
      created_by_name: "SP Arjun",
    });
    const peerReq = makeSampleRequest({
      id: "FRQ-PEER002",
      created_by: "inv_1",
      created_by_name: "Insp. Kavita",
    });
    const dispatchedReq = makeSampleRequest({
      id: "FRQ-PEER002",
      status: "DISPATCHED",
      dispatch_channel: "local_outbox",
      verification: ALL_7_CHECKS_PASS,
      signed_letters: [
        {
          bank_name: "Bharat Nagarik Bank",
          report_number: "KTY-FRL-CASEDE-AABBCCDD",
          filename: "freeze_bharat_signed.pdf",
          pdf_sha256: "abcdef0123456789abcdef0123456789",
          cert_fingerprint: "fp123",
          signed_by: "SP Arjun",
          signed_at_ist: "06 Dec 2026, 04:00 PM IST",
          account_ids: ["Z"],
          total_held: 350_000,
        },
      ],
    });
    const confirmedReq = makeSampleRequest({
      ...dispatchedReq,
      status: "HOLD_ACTIVE",
      bank_confirmation_reference: "BNB-HOLD-ACK-01",
      bank_confirmation_date: "2026-12-10",
      bank_confirmation_sha256: "a".repeat(64),
      bank_confirmed_amounts: { CO_Y: 400_000, Z: 350_000 },
    });

    vi.spyOn(apiClient, "listFreezeRequests")
      .mockResolvedValueOnce({
        items: [ownReq, peerReq],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      })
      .mockResolvedValueOnce({
        items: [ownReq, dispatchedReq],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      })
      .mockResolvedValue({
        items: [ownReq, confirmedReq],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      });
    vi.spyOn(apiClient, "getFreezeRequestDetail")
      .mockResolvedValueOnce(ownReq)
      .mockResolvedValueOnce(peerReq)
      .mockResolvedValueOnce(dispatchedReq)
      .mockResolvedValue(confirmedReq);
    const startReviewSpy = vi
      .spyOn(apiClient, "startFreezeRequestReview")
      .mockResolvedValue({
        ...peerReq,
        status: "UNDER_REVIEW",
      });
    const approveSpy = vi
      .spyOn(apiClient, "approveFreezeRequest")
      .mockResolvedValue(dispatchedReq);
    const confirmHoldSpy = vi
      .spyOn(apiClient, "confirmBankHold")
      .mockResolvedValue(confirmedReq);

    const onWorkflowUpdated = vi.fn().mockResolvedValue(undefined);
    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="supervisor"
        currentUsername="sup_1"
        onWorkflowUpdated={onWorkflowUpdated}
      />
    );

    // Own submission shows separation-of-duties warning, failed check #0, and no Verify & approve button
    expect(await screen.findByTestId("mc-sod-warning")).toBeInTheDocument();
    expect(screen.queryByTestId("mc-approve-btn")).not.toBeInTheDocument();
    expect(screen.getByTestId("mc-verification-check-0")).toHaveAttribute(
      "data-state",
      "fail"
    );

    // Switch to peer investigator request
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByTestId("mc-request-card-FRQ-PEER002"));
    expect(await screen.findByTestId("mc-snapshot-hash")).toHaveTextContent(
      "778899aa"
    );

    // Exactly ONE approve button labeled "Verify & approve"
    const approveBtn = screen.getByTestId("mc-approve-btn");
    expect(approveBtn).toHaveTextContent("Verify & approve");

    // Return & Reject still require a brief reason
    await user.click(screen.getByTestId("mc-reject-btn"));
    expect(await screen.findByTestId("mc-error-banner")).toHaveTextContent(
      "brief reason"
    );
    await user.click(screen.getByTestId("mc-return-btn"));
    expect(await screen.findByTestId("mc-error-banner")).toHaveTextContent(
      "brief reason"
    );
    expect(approveSpy).not.toHaveBeenCalled();

    // Approve note is optional: click Verify & approve directly with empty input
    await user.click(approveBtn);

    await waitFor(() =>
      expect(approveSpy).toHaveBeenCalledWith("FRQ-PEER002", "", {
        autoDispatch: true,
        dispatchChannel: "smtp",
        dispatchReference: "AUTO-FRQ-PEER002",
      })
    );
    expect(startReviewSpy).not.toHaveBeenCalled();

    // Status becomes DISPATCHED with bank confirmation pending, 7 green checks, and Record bank confirmation form
    expect(await screen.findByTestId("mc-selected-status")).toHaveTextContent(
      "DISPATCHED"
    );
    expect(screen.getByTestId("mc-dispatched-badge")).toHaveTextContent(
      "Queued in local outbox"
    );
    expect(screen.getByTestId("mc-dispatched-pending-banner")).toHaveTextContent(
      "Dispatched to local outbox, bank confirmation pending"
    );
    expect(document.body.textContent ?? "").not.toContain("1. 1. Maker");
    expect(onWorkflowUpdated).toHaveBeenCalledWith("case-demo-1");
    for (let i = 0; i < 7; i += 1) {
      expect(screen.getByTestId(`mc-verification-check-${i}`)).toHaveAttribute(
        "data-state",
        "pass"
      );
    }

    // Complete Record bank confirmation -> HOLD_ACTIVE
    await user.type(
      screen.getByTestId("bank-confirm-reference-input"),
      "BNB-HOLD-ACK-01"
    );
    await user.clear(screen.getByTestId("bank-confirm-amount-Z"));
    await user.type(screen.getByTestId("bank-confirm-amount-Z"), "350000");
    const pdfFile = new File(["%PDF-1.4\n%%EOF"], "ack.pdf", {
      type: "application/pdf",
    });
    await user.upload(screen.getByTestId("bank-confirm-pdf-input"), pdfFile);
    expect(screen.getByTestId("bank-confirm-submit-btn")).toBeEnabled();
    await user.click(screen.getByTestId("bank-confirm-submit-btn"));
    expect(screen.queryByTestId("bank-confirm-error")).not.toBeInTheDocument();

    await waitFor(() => expect(confirmHoldSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId("mc-selected-status")).toHaveTextContent(
      "HOLD_ACTIVE"
    );
    expect(screen.getByTestId("mc-hold-confirmed-banner")).toHaveTextContent(
      "BNB-HOLD-ACK-01"
    );
  });

  it("shows failed verification check detail and leaves status unchanged when backend verification fails, and exposes Retry dispatch only when LETTERS_SIGNED", async () => {
    const submittedReq = makeSampleRequest({
      id: "FRQ-FAIL001",
      status: "SUBMITTED",
      created_by: "inv_1",
    });
    const signedOnlyReq = makeSampleRequest({
      id: "FRQ-SIGN002",
      status: "LETTERS_SIGNED",
      created_by: "inv_1",
      signed_letters: [
        {
          bank_name: "Bharat Nagarik Bank",
          report_number: "KTY-FRL-RETRY01",
          filename: "freeze_bharat_signed.pdf",
          pdf_sha256: "abcdef0123456789abcdef0123456789",
          cert_fingerprint: "fp123",
          signed_by: "SP Arjun",
          signed_at_ist: "06 Dec 2026, 04:00 PM IST",
          account_ids: ["Z"],
          total_held: 350_000,
        },
      ],
    });

    vi.spyOn(apiClient, "listFreezeRequests").mockResolvedValue({
      items: [submittedReq, signedOnlyReq],
      review_alert_threshold_minutes: 30,
      statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
      masked: false,
    });
    vi.spyOn(apiClient, "getFreezeRequestDetail")
      .mockResolvedValueOnce(submittedReq)
      .mockResolvedValueOnce(signedOnlyReq);

    const failedVerification = ALL_7_CHECKS_PASS.map((c) =>
      c.name === "Case unchanged"
        ? { ...c, passed: false, detail: "Stale snapshot: case mutated after submit." }
        : c
    );
    const axiosErr = new AxiosError(
      "Conflict",
      "409",
      undefined,
      undefined,
      {
        status: 409,
        statusText: "Conflict",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          detail: "Stale snapshot: case mutated after submit.",
          verification: failedVerification,
        },
      }
    );
    vi.spyOn(apiClient, "approveFreezeRequest").mockRejectedValueOnce(axiosErr);
    const dispatchSpy = vi
      .spyOn(apiClient, "dispatchFreezeRequest")
      .mockResolvedValue({ ...signedOnlyReq, status: "DISPATCHED" });

    const onWorkflowUpdated = vi.fn().mockResolvedValue(undefined);
    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="supervisor"
        currentUsername="sup_1"
        onWorkflowUpdated={onWorkflowUpdated}
      />
    );

    const user = userEvent.setup({ delay: null });
    await screen.findByTestId("mc-approve-btn");
    expect(screen.queryByTestId("mc-retry-dispatch-btn")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("mc-approve-btn"));
    expect(await screen.findByTestId("mc-error-banner")).toHaveTextContent(
      "Stale snapshot"
    );
    expect(screen.getByTestId("mc-selected-status")).toHaveTextContent("SUBMITTED");
    expect(screen.getByTestId("mc-verification-check-2")).toHaveAttribute(
      "data-state",
      "fail"
    );

    // Switch to LETTERS_SIGNED request -> shows Retry dispatch button cleanly
    await user.click(screen.getByTestId("mc-request-card-FRQ-SIGN002"));
    const retryBtn = await screen.findByTestId("mc-retry-dispatch-btn");
    expect(retryBtn).toHaveTextContent("Retry dispatch");
    await user.click(retryBtn);
    await waitFor(() => expect(dispatchSpy).toHaveBeenCalledTimes(1));
  });

  it("masks Viewer data and hides submit, review, and signed-PDF download controls", async () => {
    const maskedReq = makeSampleRequest({
      status: "LETTERS_SIGNED",
      masked: true,
      target_accounts: [
        {
          account_id: "****",
          display_name: "Redacted Entity",
          bank_name: "Bharat Nagarik Bank",
          held_amount: 350_000,
          risk_score: 94.5,
          priority: 330_750,
        },
      ],
      signed_letters: [
        {
          bank_name: "Bharat Nagarik Bank",
          report_number: "KTY-FRL-CASEDE-AABBCCDD",
          filename: "freeze_bharat_signed.pdf",
          pdf_sha256: "abcdef0123456789abcdef0123456789",
          cert_fingerprint: "fp123",
          signed_by: "SP Arjun",
          signed_at_ist: "06 Dec 2026, 04:00 PM IST",
          account_ids: ["****"],
          total_held: 350_000,
        },
      ],
    });

    vi.spyOn(apiClient, "listFreezeRequests").mockResolvedValue({
      items: [maskedReq],
      review_alert_threshold_minutes: 30,
      statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
      masked: true,
    });
    vi.spyOn(apiClient, "getFreezeRequestDetail").mockResolvedValue(maskedReq);

    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="viewer"
        currentUsername="view_1"
      />
    );

    expect(
      await screen.findByTestId("mc-signed-letters-list")
    ).toHaveTextContent("Masked for Viewer");
    expect(screen.queryByTestId("mc-submit-form")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("mc-download-letter-KTY-FRL-CASEDE-AABBCCDD")
    ).not.toBeInTheDocument();
  });

  it("keeps selected HOLD_ACTIVE cross-case warrant visible in the left queue without double numbering", async () => {
    const activeOtherReq = makeSampleRequest({
      id: "FRQ-HOLD999",
      case_id: "case-other-99",
      status: "HOLD_ACTIVE",
      bank_confirmation_reference: "BNB-HOLD-999",
    });

    vi.spyOn(apiClient, "listFreezeRequests").mockResolvedValue({
      items: [activeOtherReq],
      review_alert_threshold_minutes: 30,
      statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
      masked: false,
    });
    vi.spyOn(apiClient, "getFreezeRequestDetail").mockResolvedValue(
      activeOtherReq
    );

    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="supervisor"
        currentUsername="sup_1"
      />
    );

    expect(
      await screen.findByTestId("mc-request-card-FRQ-HOLD999")
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/No active requests for this case/i)
    ).not.toBeInTheDocument();
    const stepperGroup = screen.getByRole("group", {
      name: /Freeze warrant lifecycle progress/i,
    });
    expect(stepperGroup).toHaveTextContent("1. Maker");
    expect(stepperGroup).not.toHaveTextContent("1. 1. Maker");
  });
});
