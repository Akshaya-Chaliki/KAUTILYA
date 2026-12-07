import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import type { FreezeItem, FreezeRequestItem } from "../api/types";
import { MakerCheckerFreezePanel } from "../components/freeze/MakerCheckerFreezePanel";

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

    expect(await screen.findByTestId("mc-my-requests")).toHaveTextContent(
      "Attach bank UTR reference in note."
    );
    expect(screen.queryByTestId("mc-supervisor-actions")).not.toBeInTheDocument();

    const user = userEvent.setup();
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

  it("enforces separation of duties on Supervisor's own request and approves peer request with required reason", async () => {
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
    const signedReq = makeSampleRequest({
      id: "FRQ-PEER002",
      status: "LETTERS_SIGNED",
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

    vi.spyOn(apiClient, "listFreezeRequests")
      .mockResolvedValueOnce({
        items: [ownReq, peerReq],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      })
      .mockResolvedValue({
        items: [ownReq, signedReq],
        review_alert_threshold_minutes: 30,
        statutory_hold_note: "VERIFY WITH A LEGAL SOURCE",
        masked: false,
      });
    vi.spyOn(apiClient, "getFreezeRequestDetail")
      .mockResolvedValueOnce(ownReq)
      .mockResolvedValueOnce(peerReq)
      .mockResolvedValue(signedReq);
    vi.spyOn(apiClient, "startFreezeRequestReview").mockResolvedValue({
      ...peerReq,
      status: "UNDER_REVIEW",
    });
    const approveSpy = vi
      .spyOn(apiClient, "approveFreezeRequest")
      .mockResolvedValue(signedReq);

    render(
      <MakerCheckerFreezePanel
        caseId="case-demo-1"
        candidates={CANDIDATES}
        role="supervisor"
        currentUsername="sup_1"
      />
    );

    // Own submission shows separation-of-duties warning and no Approve button
    expect(await screen.findByTestId("mc-sod-warning")).toBeInTheDocument();
    expect(screen.queryByTestId("mc-approve-btn")).not.toBeInTheDocument();

    // Switch to peer investigator request
    const user = userEvent.setup();
    await user.click(screen.getByTestId("mc-request-card-FRQ-PEER002"));
    expect(await screen.findByTestId("mc-snapshot-hash")).toHaveTextContent(
      "778899aabbccddee"
    );

    // Clicking Approve without reason shows validation error
    await user.click(screen.getByTestId("mc-approve-btn"));
    expect(await screen.findByTestId("mc-error-banner")).toHaveTextContent(
      "reason is required"
    );
    expect(approveSpy).not.toHaveBeenCalled();

    // Enter reason and approve -> signed letters appear
    await user.type(
      screen.getByTestId("mc-review-reason-input"),
      "Verified snapshot hash and Merkle root."
    );
    await user.click(screen.getByTestId("mc-approve-btn"));

    await waitFor(() =>
      expect(approveSpy).toHaveBeenCalledWith(
        "FRQ-PEER002",
        "Verified snapshot hash and Merkle root."
      )
    );
    expect(
      await screen.findByTestId("mc-signed-letters-list")
    ).toHaveTextContent("Bharat Nagarik Bank");
    expect(screen.getByTestId("mc-dispatch-btn")).toBeInTheDocument();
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
});
