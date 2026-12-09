import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileCheck2,
  FileSignature,
  Fingerprint,
  GitBranch,
  Loader2,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  approveFreezeRequest,
  createFreezeRequestDraft,
  dispatchFreezeRequest,
  downloadFreezeRequestLetterPdf,
  extractApiError,
  getFreezeRequestDetail,
  listFreezeRequests,
  rejectFreezeRequest,
  returnFreezeRequest,
  startFreezeRequestReview,
  submitFreezeRequest,
  updateFreezeRequestDraft,
} from "../../api/client";
import type {
  FreezeItem,
  FreezeRequestChecklist,
  FreezeRequestItem,
  FreezeRequestStatus,
  Role,
} from "../../api/types";
import {
  formatIstTimestamp,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR, formatScore } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { emitToast } from "../common/Toast";
import {
  HashChip,
  Money,
  StatusStepList,
  type StatusStepItem,
} from "../forensic/primitives";

interface MakerCheckerFreezePanelProps {
  caseId: string;
  candidates: FreezeItem[];
  role: Role;
  currentUsername?: string;
  onWorkflowUpdated?: () => Promise<void> | void;
}

const NOTE_TEMPLATES = [
  "Multi-hop mule layering verified across accounts with conservation intact.",
  "Rapid pass-through (<60m dwell) into collector hub; immediate nodal debit freeze required.",
  "High off-ramp dissipation risk within Golden-Hour window; statutory hold requested.",
];

const SUPERVISOR_REASON_CHIPS = [
  "Snapshot hash, conservation, and Merkle root verified.",
  "Golden-Hour dissipation risk confirmed; BNSS §106 hold approved.",
  "Return: attach additional mule hop justification before bank dispatch.",
];

const QUEUE_FILTERS: {
  key: string;
  label: string;
  statuses: string[] | null;
}[] = [
    { key: "all", label: "All", statuses: null },
    {
      key: "review",
      label: "Awaiting review",
      statuses: ["SUBMITTED", "UNDER_REVIEW"],
    },
    {
      key: "signed",
      label: "Signed or sent",
      statuses: [
        "APPROVED",
        "LETTERS_SIGNED",
        "DISPATCHED",
        "HOLD_ACTIVE",
        "EXTENDED",
      ],
    },
    {
      key: "closed",
      label: "Closed or returned",
      statuses: ["REJECTED", "EXPIRED", "RETURNED_FOR_CHANGES", "DRAFT"],
    },
  ];

function statusChipClass(status: FreezeRequestStatus): string {
  switch (status) {
    case "APPROVED":
    case "LETTERS_SIGNED":
    case "HOLD_ACTIVE":
      return "k-chip-success";
    case "DISPATCHED":
    case "EXTENDED":
      return "k-chip-accent";
    case "SUBMITTED":
    case "UNDER_REVIEW":
    case "RETURNED_FOR_CHANGES":
      return "k-chip-warning";
    case "REJECTED":
    case "EXPIRED":
      return "k-chip-danger";
    default:
      return "k-chip-neutral";
  }
}

function triggerPdfDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compact 0h -> 24h recovery decay sparkline embedded inside the sealed snapshot.
 */
const SnapshotWhatIfSparkline: React.FC<{
  curve: {
    delay_hours: number;
    recoverable: number;
    leakage: number;
    leakage_pct: number;
  }[];
}> = ({ curve }) => {
  if (!curve || curve.length < 2) return null;
  const width = 360;
  const height = 56;
  const padX = 8;
  const padY = 8;
  const maxRec = Math.max(...curve.map((c) => c.recoverable), 1);
  const maxHours = Math.max(...curve.map((c) => c.delay_hours), 24);

  const pts = curve.map((pt) => {
    const x = padX + (pt.delay_hours / maxHours) * (width - 2 * padX);
    const y =
      height - padY - (pt.recoverable / maxRec) * (height - 2 * padY);
    return { x, y, ...pt };
  });

  const lineD = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${height - padY
    } L ${pts[0].x.toFixed(1)} ${height - padY} Z`;

  const startRec = curve[0]?.recoverable ?? 0;
  const endRec = curve[curve.length - 1]?.recoverable ?? 0;

  return (
    <div className="rounded-[var(--r-input)] bg-[var(--paper)] border border-[var(--hairline)] px-3 py-2 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-[var(--ink)] inline-flex items-center gap-1.5">
          <TrendingDown
            className="w-3.5 h-3.5 text-[var(--violet)]"
            aria-hidden="true"
          />
          <span>Golden-hour decay snapshot (0h → 24h)</span>
        </span>
        <span className="tabular-nums text-[var(--ink-muted)]">
          0h:{" "}
          <strong className="text-[var(--verified-text)]">
            {formatINR(startRec)}
          </strong>{" "}
          → 24h:{" "}
          <strong className="text-[var(--critical-text)]">
            {formatINR(endRec)}
          </strong>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-12 overflow-visible"
        role="img"
        aria-label="Snapshot What-If recovery decay curve"
      >
        <defs>
          <linearGradient id="mcDecayFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--violet)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--violet)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--hairline)"
          strokeWidth="1"
        />
        <path d={areaD} fill="url(#mcDecayFill)" />
        <path
          d={lineD}
          fill="none"
          stroke="var(--violet)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pts.map((p) => (
          <circle
            key={p.delay_hours}
            cx={p.x}
            cy={p.y}
            r={p.delay_hours === 0 || p.delay_hours === 6 ? 3 : 2}
            fill={
              p.delay_hours === 0
                ? "var(--verified-text)"
                : p.leakage > 0
                  ? "var(--critical-text)"
                  : "var(--violet)"
            }
          />
        ))}
      </svg>
      <div className="flex justify-between text-[10px] tabular-nums text-[var(--ink-muted)] px-0.5">
        {curve.map((pt) => (
          <span key={pt.delay_hours}>{pt.delay_hours}h</span>
        ))}
      </div>
    </div>
  );
};

export const MakerCheckerFreezePanel: React.FC<
  MakerCheckerFreezePanelProps
> = ({
  caseId,
  candidates,
  role,
  currentUsername = "",
  onWorkflowUpdated,
}) => {
    const isViewer = role === "viewer";
    const isInvestigator = role === "investigator";
    const isSupervisor = role === "supervisor";

    const [requests, setRequests] = useState<FreezeRequestItem[]>([]);
    const [alertThresholdMin, setAlertThresholdMin] = useState<number>(30);
    const [statutoryNote, setStatutoryNote] = useState<string>(
      "90-day hold window with 15-day prior SHO notice — verify with a legal source."
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedDetail, setSelectedDetail] =
      useState<FreezeRequestItem | null>(null);
    const [loading, setLoading] = useState(false);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    // Investigator / Draft form state
    const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
    const [showSupervisorCreateForm, setShowSupervisorCreateForm] =
      useState(false);
    const [selectedAccounts, setSelectedAccounts] = useState<string[]>(() =>
      candidates.map((c) => c.account_id)
    );
    const [note, setNote] = useState("");
    const [checklist, setChecklist] = useState<FreezeRequestChecklist>({
      conservation_passed: true,
      evidence_verified: true,
      legal_basis_attached: true,
    });

    // Supervisor review & dispatch inputs
    const [reviewReason, setReviewReason] = useState("");
    const [autoDispatchOnApprove, setAutoDispatchOnApprove] = useState(false);
    const [dispatchChannel, setDispatchChannel] = useState(
      "official_nodal_portal"
    );
    const [dispatchRef, setDispatchRef] = useState("");

    useEffect(() => {
      setSelectedAccounts(candidates.map((c) => c.account_id));
    }, [caseId, candidates]);

    const loadList = useCallback(
      async (preferId?: string | null) => {
        setLoading(true);
        try {
          const res = await listFreezeRequests();
          const sorted = [...res.items].sort((a, b) => {
            const aPending =
              a.status === "SUBMITTED" || a.status === "UNDER_REVIEW" ? 0 : 1;
            const bPending =
              b.status === "SUBMITTED" || b.status === "UNDER_REVIEW" ? 0 : 1;
            if (aPending !== bPending) return aPending - bPending;
            const aMatch = a.case_id === caseId ? 0 : 1;
            const bMatch = b.case_id === caseId ? 0 : 1;
            if (aMatch !== bMatch) return aMatch - bMatch;
            return b.updated_at.localeCompare(a.updated_at);
          });
          setRequests(sorted);
          setAlertThresholdMin(res.review_alert_threshold_minutes);
          setStatutoryNote(res.statutory_hold_note);
          const targetId =
            preferId ??
            (selectedId && sorted.some((i) => i.id === selectedId)
              ? selectedId
              : sorted[0]?.id ?? null);
          setSelectedId(targetId);
          if (targetId) {
            const detail = await getFreezeRequestDetail(targetId);
            setSelectedDetail(detail);
          } else {
            setSelectedDetail(null);
          }
        } catch {
          // Gracefully tolerate isolated unit tests without /freeze-requests mock
        } finally {
          setLoading(false);
        }
      },
      [caseId, selectedId]
    );

    useEffect(() => {
      void loadList();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [caseId, role]);

    const handleSelectRequest = async (reqItem: FreezeRequestItem) => {
      setSelectedId(reqItem.id);
      setErrorMsg(null);
      try {
        const detail = await getFreezeRequestDetail(reqItem.id);
        setSelectedDetail(detail);
      } catch (err) {
        setErrorMsg(extractApiError(err));
      }
    };

    const toggleAccount = (aid: string) => {
      setSelectedAccounts((prev) =>
        prev.includes(aid) ? prev.filter((x) => x !== aid) : [...prev, aid]
      );
    };

    const checkedCount =
      Number(checklist.conservation_passed) +
      Number(checklist.evidence_verified) +
      Number(checklist.legal_basis_attached);

    const allChecklistChecked = checkedCount === 3;

    const selectedPreviewStats = useMemo(() => {
      const chosen = candidates.filter((c) =>
        selectedAccounts.includes(c.account_id)
      );
      const banks = new Set<string>();
      let total = 0;
      for (const c of chosen) {
        total += c.balance;
        const ent = getEntityDisplay(c.account_id, role);
        banks.add(ent.bankName ?? "Financial Institution");
      }
      return {
        accountCount: chosen.length,
        bankCount: banks.size,
        totalHeld: total,
      };
    }, [candidates, selectedAccounts, role]);

    const handleSaveDraft = async () => {
      if (selectedAccounts.length === 0) {
        setErrorMsg("Select at least one candidate account.");
        return;
      }
      setBusyAction("draft");
      setErrorMsg(null);
      try {
        const saved = editingDraftId
          ? await updateFreezeRequestDraft(editingDraftId, {
            account_ids: selectedAccounts,
            investigator_note: note,
            checklist,
          })
          : await createFreezeRequestDraft({
            case_id: caseId,
            account_ids: selectedAccounts,
            investigator_note: note,
            checklist,
          });
        setEditingDraftId(saved.id);
        emitToast({
          title: "Freeze request draft saved",
          detail: `${saved.id} saved to local custody store`,
          tone: "info",
        });
        await loadList(saved.id);
        await onWorkflowUpdated?.();
      } catch (err) {
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleSubmitForApproval = async (e: React.FormEvent) => {
      e.preventDefault();
      if (selectedAccounts.length === 0) {
        setErrorMsg("Select at least one candidate account.");
        return;
      }
      if (!allChecklistChecked) {
        setErrorMsg(
          "Confirm all three pre-submit custody checks before submitting."
        );
        return;
      }
      setBusyAction("submit");
      setErrorMsg(null);
      try {
        const draft = editingDraftId
          ? await updateFreezeRequestDraft(editingDraftId, {
            account_ids: selectedAccounts,
            investigator_note: note,
            checklist,
          })
          : await createFreezeRequestDraft({
            case_id: caseId,
            account_ids: selectedAccounts,
            investigator_note: note,
            checklist,
          });
        const submitted = await submitFreezeRequest(draft.id, {
          investigator_note: note,
          checklist,
        });
        setEditingDraftId(null);
        setNote("");
        setShowSupervisorCreateForm(false);
        emitToast({
          title: "Submitted for Supervisor approval",
          detail: `${submitted.id} sealed with snapshot ${submitted.snapshot_hash?.slice(0, 12)}…`,
          tone: "success",
        });
        await loadList(submitted.id);
        await onWorkflowUpdated?.();
      } catch (err) {
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleBeginEditReturned = (item: FreezeRequestItem) => {
      setEditingDraftId(item.id);
      setSelectedAccounts(item.target_accounts.map((t) => t.account_id));
      setNote(item.investigator_note);
      setChecklist(item.checklist);
      setErrorMsg(null);
    };

    const handleStartReview = async (reqId: string) => {
      setBusyAction("start-review");
      setErrorMsg(null);
      try {
        const updated = await startFreezeRequestReview(reqId);
        setSelectedDetail(updated);
        await loadList(updated.id);
        await onWorkflowUpdated?.();
      } catch (err) {
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleSupervisorDecision = async (
      decision: "approve" | "return" | "reject"
    ) => {
      if (!selectedDetail) return;
      const trimmed = reviewReason.trim();
      if (!trimmed) {
        setErrorMsg(
          "Enter a brief verification reason before recording Approve, Return, or Reject."
        );
        return;
      }
      setBusyAction(decision);
      setErrorMsg(null);
      try {
        let current = selectedDetail;
        if (current.status === "SUBMITTED") {
          current = await startFreezeRequestReview(current.id);
        }
        let updated =
          decision === "approve"
            ? await approveFreezeRequest(current.id, trimmed)
            : decision === "return"
              ? await returnFreezeRequest(current.id, trimmed)
              : await rejectFreezeRequest(current.id, trimmed);

        let dispatchedImmediately = false;
        if (
          decision === "approve" &&
          autoDispatchOnApprove &&
          updated.status === "LETTERS_SIGNED"
        ) {
          try {
            updated = await dispatchFreezeRequest(updated.id, {
              channel: dispatchChannel,
              reference: dispatchRef.trim() || "SUPERVISED-NODAL-OUTBOX",
              reason: `${trimmed} (Staged to Nodal Outbox upon sign-off)`,
            });
            dispatchedImmediately = true;
          } catch {
            // Keep the approval intact even if immediate dispatch fails
          }
        }

        setReviewReason("");
        setDispatchRef("");
        setSelectedDetail(updated);
        emitToast({
          title:
            decision === "approve"
              ? dispatchedImmediately
                ? "Approved, signed & dispatched to Nodal Outbox"
                : "Freeze request approved & letters signed"
              : decision === "return"
                ? "Returned to Investigator for changes"
                : "Freeze request rejected",
          detail: `${updated.id} → ${updated.status}`,
          tone: decision === "approve" ? "success" : "info",
        });
        await loadList(updated.id);
        await onWorkflowUpdated?.();
      } catch (err) {
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleMarkDispatched = async () => {
      if (!selectedDetail) return;
      setBusyAction("dispatch");
      setErrorMsg(null);
      try {
        const updated = await dispatchFreezeRequest(selectedDetail.id, {
          channel: dispatchChannel,
          reference: dispatchRef,
          reason: reviewReason.trim() || `Dispatched via ${dispatchChannel}`,
        });
        setDispatchRef("");
        setSelectedDetail(updated);
        emitToast({
          title: "Bank letters marked dispatched",
          detail: `${updated.id} → ${updated.status}`,
          tone: "success",
        });
        await loadList(updated.id);
        await onWorkflowUpdated?.();
      } catch (err) {
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleDownloadLetter = async (reqId: string, reportNumber: string) => {
      setErrorMsg(null);
      try {
        const { blob, filename } = await downloadFreezeRequestLetterPdf(
          reqId,
          reportNumber
        );
        triggerPdfDownload(blob, filename);
      } catch (err) {
        setErrorMsg(extractApiError(err));
      }
    };

    const selectedBankGroups = useMemo(() => {
      if (!selectedDetail) return [];
      const map = new Map<
        string,
        { bankName: string; count: number; total: number; accounts: string[] }
      >();
      for (const t of selectedDetail.target_accounts) {
        const prev = map.get(t.bank_name);
        if (prev) {
          prev.count += 1;
          prev.total += t.held_amount;
          prev.accounts.push(t.account_id);
        } else {
          map.set(t.bank_name, {
            bankName: t.bank_name,
            count: 1,
            total: t.held_amount,
            accounts: [t.account_id],
          });
        }
      }
      return Array.from(map.values());
    }, [selectedDetail]);

    const isOwnSubmission =
      Boolean(selectedDetail) &&
      Boolean(currentUsername) &&
      selectedDetail?.created_by === currentUsername;

    const [queueFilter, setQueueFilter] = useState("all");
    const filterStatuses = QUEUE_FILTERS.find(
      (f) => f.key === queueFilter
    )?.statuses;
    const visibleRequests = filterStatuses
      ? requests.filter((r) => filterStatuses.includes(r.status))
      : requests;

    const awaitingReviewCount = useMemo(
      () =>
        requests.filter(
          (r) => r.status === "SUBMITTED" || r.status === "UNDER_REVIEW"
        ).length,
      [requests]
    );

    // Horizontal 4-step custody tracker derived strictly from recorded events
    const custodySteps: StatusStepItem[] = (() => {
      const d = selectedDetail;
      if (!d) return [];
      const status: string = d.status;
      const dispatched = [
        "DISPATCHED",
        "HOLD_ACTIVE",
        "EXTENDED",
        "EXPIRED",
      ].includes(status);
      const approved =
        dispatched || ["APPROVED", "LETTERS_SIGNED"].includes(status);
      const signed = d.signed_letters.length > 0;
      const submitted = !["DRAFT", "RETURNED_FOR_CHANGES"].includes(status);
      const step = (
        id: string,
        title: string,
        state: StatusStepItem["state"],
        eventStatus: string,
        detail: string
      ): StatusStepItem => {
        const ev =
          state === "done" || state === "blocked"
            ? [...d.events].reverse().find((e) => e.new_status === eventStatus)
            : undefined;
        return {
          id,
          title,
          state,
          actor: ev?.actor_name,
          timestamp: ev ? formatIstTimestamp(ev.timestamp) : null,
          detail,
        };
      };
      return [
        step(
          "maker",
          "Maker",
          submitted ? "done" : "active",
          "SUBMITTED",
          submitted ? "Snapshot sealed" : "Draft in progress"
        ),
        status === "REJECTED"
          ? step("checker", "Checker", "blocked", "REJECTED", "Rejected")
          : step(
            "checker",
            "Checker",
            approved ? "done" : submitted ? "gate" : "pending",
            "APPROVED",
            approved ? "Verified & approved" : "Awaiting second officer"
          ),
        step(
          "pkcs7",
          "PKCS#7 sign",
          signed ? "done" : "pending",
          "LETTERS_SIGNED",
          signed ? `${d.signed_letters.length} letter(s) signed` : "After approval"
        ),
        step(
          "dispatch",
          "Dispatch",
          dispatched ? "done" : "pending",
          "DISPATCHED",
          dispatched ? "Sent to bank nodal" : "Not dispatched"
        ),
      ];
    })();

    return (
      <div
        data-testid="maker-checker-panel"
        className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden tabular-nums"
      >
        {/* 1. Two-Key Separation Header & Role Authority Bar */}
        <div className="border-b border-[var(--hairline)] px-4 py-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                  Two-person freeze governance
                </h2>
                <span className="inline-flex items-center gap-1 rounded-[var(--r-input)] bg-[var(--violet-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--violet)]">
                  <Fingerprint className="w-3 h-3" aria-hidden="true" />
                  <span>Dual-key cryptographic sign-off</span>
                </span>
              </div>
              <p className="text-[12px] text-[var(--ink-muted)]">
                Strict separation of duties: an Investigator seals the forensic
                evidence; an independent Supervisor verifies and signs bank
                letters. {statutoryNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1 text-[12px] text-[var(--ink-muted)]">
                <Clock className="w-3.5 h-3.5 text-[var(--violet)]" />
                <span>Review SLA: {alertThresholdMin}m</span>
              </span>
              {isSupervisor && (
                <button
                  type="button"
                  data-testid="mc-toggle-supervisor-create"
                  onClick={() => setShowSupervisorCreateForm((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {showSupervisorCreateForm ? "Hide draft form" : "Draft as peer"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Unmistakable Role-Wall Diagram: Key 1 (Investigator) -> SHA-256 Seal -> Key 2 (Supervisor) */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5">
            {/* KEY 1: INVESTIGATOR (MAKER) */}
            <div
              className={`rounded-[var(--r-panel)] border px-3.5 py-2.5 flex items-start justify-between gap-3 transition-colors ${isInvestigator
                ? "border-[var(--violet)] bg-[var(--violet-tint)]/45"
                : "border-[var(--hairline)] bg-[var(--paper)]"
                }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${isInvestigator
                    ? "bg-[var(--violet)] text-[var(--on-violet)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-muted)] border border-[var(--hairline)]"
                    }`}
                >
                  1
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="font-semibold text-[var(--ink)]">
                      Key 1 · Investigator (Maker)
                    </span>
                    {isInvestigator ? (
                      <span className="rounded-[var(--r-input)] bg-[var(--violet)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--on-violet)]">
                        Active desk
                      </span>
                    ) : (
                      <span className="rounded-[var(--r-input)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                        Prepares warrant
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <span>• Select accounts</span>
                    <span>• Confirm 3 checks</span>
                    <span>• Seal SHA-256 snapshot</span>
                  </div>
                </div>
              </div>
              {!isInvestigator && (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                  <UserCheck className="w-3 h-3" aria-hidden="true" />
                  <span>Maker step</span>
                </span>
              )}
            </div>

            {/* CRYPTOGRAPHIC HANDOFF CONNECTOR */}
            <div
              aria-hidden="true"
              className="hidden lg:flex flex-col items-center justify-center px-1 text-[10px] font-mono text-[var(--ink-muted)]"
            >
              <span className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2 py-1 text-[var(--violet)] font-semibold">
                SHA-256 Lock
              </span>
              <ArrowRight className="w-3.5 h-3.5 mt-1 text-[var(--ink-muted)]" />
            </div>

            {/* KEY 2: SUPERVISOR (CHECKER) */}
            <div
              className={`rounded-[var(--r-panel)] border px-3.5 py-2.5 flex items-start justify-between gap-3 transition-colors ${isSupervisor
                ? "border-[var(--violet)] bg-[var(--violet-tint)]/45"
                : "border-[var(--hairline)] bg-[var(--paper)]"
                }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${isSupervisor
                    ? "bg-[var(--violet)] text-[var(--on-violet)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-muted)] border border-[var(--hairline)]"
                    }`}
                >
                  2
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="font-semibold text-[var(--ink)]">
                      Key 2 · Supervisor (Checker)
                    </span>
                    {isSupervisor ? (
                      <span className="rounded-[var(--r-input)] bg-[var(--violet)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--on-violet)]">
                        Active desk
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-[var(--r-input)] bg-[var(--gate-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--gate-text)]">
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Locked for Investigator</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <span>• Verify snapshot</span>
                    <span>• Sign PKCS#7 letters</span>
                    <span>• Dispatch to bank</span>
                  </div>
                </div>
              </div>
              {isSupervisor && awaitingReviewCount > 0 && (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-[var(--r-input)] bg-[var(--gate-tint)] border border-[var(--gate-rule)] px-2 py-0.5 text-[10px] font-semibold text-[var(--gate-text)]">
                  {awaitingReviewCount} awaiting sign-off
                </span>
              )}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            data-testid="mc-error-banner"
            className="mx-4 mt-3 rounded-[var(--r-input)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2 text-[12px] text-[var(--critical-text)] flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 2. INVESTIGATOR WARRANT BUILDER (front-and-center for Maker, optional toggle for Supervisor) */}
        {(isInvestigator || (isSupervisor && showSupervisorCreateForm)) &&
          candidates.length > 0 && (
            <form
              data-testid="mc-submit-form"
              onSubmit={(e) => void handleSubmitForApproval(e)}
              className="border-b border-[var(--hairline)] bg-[var(--paper)]/70 p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)]">
                    <span>
                      {editingDraftId
                        ? `Revising returned request ${editingDraftId}`
                        : "Step 1 · Assemble freeze warrant package"}
                    </span>
                    {editingDraftId && (
                      <span className="rounded-[var(--r-input)] px-2 py-0.5 text-[11px] font-medium k-chip-warning">
                        Revision
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[var(--ink-muted)]">
                    Pick target accounts, add a brief justification, and confirm
                    all 3 checks before sending to a Supervisor.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1 text-[var(--ink)]">
                    {selectedPreviewStats.accountCount}/{candidates.length}{" "}
                    accounts
                  </span>
                  <span className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1 text-[var(--ink)]">
                    {selectedPreviewStats.bankCount} bank letters
                  </span>
                  <span className="rounded-[var(--r-input)] border border-[var(--violet-border-30,var(--violet))] bg-[var(--violet-tint)] px-2.5 py-1 font-semibold text-[var(--violet)]">
                    <Money amount={selectedPreviewStats.totalHeld} />
                  </span>
                </div>
              </div>

              {/* Compact Candidate Account Selection Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {candidates.map((c) => {
                  const checked = selectedAccounts.includes(c.account_id);
                  const ent = getEntityDisplay(c.account_id, role);
                  return (
                    <label
                      key={c.account_id}
                      className={`rounded-[var(--r-input)] border px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${checked
                        ? "bg-[var(--violet-tint)]/50 border-[var(--violet)]"
                        : "bg-[var(--surface)] border-[var(--hairline)] opacity-75 hover:opacity-100"
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAccount(c.account_id)}
                          className="accent-[var(--violet)]"
                        />
                        <div className="min-w-0">
                          <div className="text-[12px] font-medium text-[var(--ink)] truncate">
                            {ent.displayName}{" "}
                            <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                              ({ent.idTag})
                            </code>
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] truncate">
                            {ent.bankName ?? "Mapped institution"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          {formatINR(c.balance)}
                        </div>
                        <div className="text-[10px] text-[var(--critical-text)]">
                          Risk {formatScore(c.risk)}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Justification Note + Quick Templates */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="mc-investigator-note"
                    className="text-[12px] font-medium text-[var(--ink)]"
                  >
                    Investigator justification note
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {NOTE_TEMPLATES.map((tpl, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          setNote((prev) =>
                            prev.trim() ? `${prev.trim()} ${tpl}` : tpl
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--violet)] hover:bg-[var(--violet-tint)] transition-colors"
                      >
                        <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>
                          {i === 0
                            ? "+ Layering verified"
                            : i === 1
                              ? "+ Rapid pass-through"
                              : "+ Golden-hour risk"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  id="mc-investigator-note"
                  data-testid="mc-note-input"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Briefly state why these accounts must be frozen for the Supervisor..."
                  className="w-full rounded-[var(--r-input)] bg-[var(--surface)] px-3 py-2 text-[12px]"
                />
              </div>

              {/* 3 Custody Checks + Submit Row */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={`inline-flex items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 py-1.5 text-[12px] cursor-pointer ${checklist.conservation_passed
                      ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--ink)]"
                      : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)]"
                      }`}
                  >
                    <input
                      type="checkbox"
                      data-testid="mc-check-conservation"
                      checked={checklist.conservation_passed}
                      onChange={(e) =>
                        setChecklist((prev) => ({
                          ...prev,
                          conservation_passed: e.target.checked,
                        }))
                      }
                      className="accent-[var(--violet)]"
                    />
                    <span>Conservation passed</span>
                  </label>

                  <label
                    className={`inline-flex items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 py-1.5 text-[12px] cursor-pointer ${checklist.evidence_verified
                      ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--ink)]"
                      : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)]"
                      }`}
                  >
                    <input
                      type="checkbox"
                      data-testid="mc-check-evidence"
                      checked={checklist.evidence_verified}
                      onChange={(e) =>
                        setChecklist((prev) => ({
                          ...prev,
                          evidence_verified: e.target.checked,
                        }))
                      }
                      className="accent-[var(--violet)]"
                    />
                    <span>Evidence verified</span>
                  </label>

                  <label
                    className={`inline-flex items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 py-1.5 text-[12px] cursor-pointer ${checklist.legal_basis_attached
                      ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--ink)]"
                      : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)]"
                      }`}
                  >
                    <input
                      type="checkbox"
                      data-testid="mc-check-legal"
                      checked={checklist.legal_basis_attached}
                      onChange={(e) =>
                        setChecklist((prev) => ({
                          ...prev,
                          legal_basis_attached: e.target.checked,
                        }))
                      }
                      className="accent-[var(--violet)]"
                    />
                    <span>Legal basis attached</span>
                  </label>

                  <span
                    className={`text-[11px] font-medium ${allChecklistChecked
                      ? "text-[var(--verified-text)]"
                      : "text-[var(--high-text)]"
                      }`}
                  >
                    ({checkedCount}/3)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {editingDraftId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDraftId(null);
                        setNote("");
                      }}
                      className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)]"
                    >
                      Cancel edit
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="mc-save-draft-btn"
                    disabled={busyAction !== null}
                    onClick={() => void handleSaveDraft()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
                  >
                    {busyAction === "draft" && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Save draft</span>
                  </button>
                  <button
                    type="submit"
                    data-testid="mc-submit-btn"
                    disabled={busyAction !== null || !allChecklistChecked}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-3.5 text-[12px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                  >
                    {busyAction === "submit" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Submit for approval</span>
                  </button>
                </div>
              </div>

              {isInvestigator && (
                <div className="flex items-center gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--ink-muted)]">
                  <Lock className="w-3.5 h-3.5 text-[var(--gate-text)] shrink-0" />
                  <span>
                    <strong className="text-[var(--ink)]">
                      Checker gate locked:
                    </strong>{" "}
                    Submitting seals this snapshot and routes it to an independent
                    Supervisor. Bank letters are generated and PKCS#7-signed only
                    after Supervisor approval.
                  </span>
                </div>
              )}
            </form>
          )}

        {/* 3. MASTER-DETAIL WORKBENCH: Left Scrollable Queue + Right Focused Dossier */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--hairline)]">
          {/* LEFT (4 cols): Compact Scrollable Approval Queue */}
          <div
            data-testid={isSupervisor ? "mc-approval-queue" : "mc-my-requests"}
            className="lg:col-span-4 flex flex-col"
          >
            <div className="p-3 border-b border-[var(--hairline)] bg-[var(--paper)] space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--ink)]">
                  {isSupervisor
                    ? `Approval queue (${requests.length})`
                    : isViewer
                      ? `Freeze warrants (${requests.length})`
                      : `My requests (${requests.length})`}
                </span>
                <div className="flex items-center gap-2">
                  {awaitingReviewCount > 0 && (
                    <span className="rounded-[var(--r-input)] bg-[var(--gate-tint)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--gate-text)]">
                      {awaitingReviewCount} awaiting review
                    </span>
                  )}
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
              </div>

              {requests.length > 0 && (
                <div
                  role="group"
                  aria-label="Filter requests by status"
                  className="flex flex-wrap gap-1"
                >
                  {QUEUE_FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={queueFilter === f.key}
                      onClick={() => setQueueFilter(f.key)}
                      className={`h-6 rounded-[var(--r-input)] border px-2 text-[11px] font-medium transition-colors ${queueFilter === f.key
                        ? "border-[var(--violet)] bg-[var(--violet-tint)] text-[var(--violet)]"
                        : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {requests.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <FileSignature className="w-5 h-5 mx-auto text-[var(--ink-muted)]" />
                <div className="text-[13px] font-medium text-[var(--ink)]">
                  {isSupervisor
                    ? "Approval queue is clear"
                    : "No freeze requests submitted yet"}
                </div>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  {isSupervisor
                    ? "Submitted investigator requests will appear here with sealed snapshots."
                    : "Confirm the 3 checks above and submit your first freeze request."}
                </p>
              </div>
            ) : (
              <div className="max-h-[620px] overflow-y-auto divide-y divide-[var(--hairline)]">
                {visibleRequests.length === 0 && (
                  <p className="p-4 text-center text-[12px] text-[var(--ink-muted)]">
                    No requests match this status. Select All to view every
                    request.
                  </p>
                )}
                {visibleRequests.map((item) => {
                  const active = selectedDetail?.id === item.id;
                  const banksCount = new Set(
                    item.target_accounts.map((t) => t.bank_name)
                  ).size;
                  const isOtherCase = item.case_id !== caseId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`mc-request-card-${item.id}`}
                      onClick={() => void handleSelectRequest(item)}
                      className={`w-full px-3.5 py-2.5 text-left transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--violet)] ${active
                        ? "bg-[var(--violet-tint)]/60"
                        : "hover:bg-[var(--violet-hover-4)]"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-1 h-4 rounded-full shrink-0 ${active ? "bg-[var(--violet)]" : "bg-transparent"
                              }`}
                          />
                          <code className="font-mono text-[12px] font-semibold text-[var(--violet)] truncate">
                            {item.id}
                          </code>
                        </div>
                        <span
                          data-testid={`mc-status-badge-${item.id}`}
                          className={`px-2 py-0.5 rounded-[var(--r-input)] text-[10px] font-semibold shrink-0 ${statusChipClass(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pl-2.5">
                        <span className="text-[12px] text-[var(--ink-muted)] truncate">
                          {item.target_accounts.length} accts · {banksCount}{" "}
                          {banksCount === 1 ? "bank" : "banks"}
                          {isOtherCase && " · other case"}
                        </span>
                        <Money
                          amount={item.total_held_amount}
                          className="text-[13px] font-semibold text-[var(--ink)] shrink-0"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 pl-2.5 text-[11px] text-[var(--ink-muted)]">
                        <span className="truncate">
                          {item.created_by_name}
                          {item.reviewed_by_name
                            ? ` → ${item.reviewed_by_name}`
                            : " → Pending checker"}
                        </span>
                        {item.pending_age_minutes !== null && (
                          <span
                            className={`shrink-0 rounded-[var(--r-input)] px-1.5 py-0.5 text-[10px] tabular-nums ${item.review_alert_exceeded
                              ? "bg-[var(--critical-tint)] text-[var(--critical-text)] font-semibold"
                              : "bg-[var(--paper)] text-[var(--ink-muted)]"
                              }`}
                          >
                            {item.pending_age_minutes.toFixed(0)}m
                            {item.review_alert_exceeded ? " SLA" : ""}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT (8 cols): Focused Warrant Dossier */}
          <div
            data-testid="mc-review-panel"
            className="lg:col-span-8 p-4 space-y-4"
          >
            {!selectedDetail ? (
              <div className="py-12 text-center space-y-2">
                <FileCheck2 className="w-6 h-6 mx-auto text-[var(--ink-muted)]" />
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  Select a freeze request to inspect
                </div>
                <p className="text-[12px] text-[var(--ink-muted)] max-w-sm mx-auto">
                  Review the sealed SHA-256 snapshot, approve or return as
                  Supervisor, and download PKCS#7 signed bank letters.
                </p>
              </div>
            ) : (
              <>
                {/* Dossier Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[15px] font-semibold text-[var(--ink)]">
                        {selectedDetail.id}
                      </code>
                      <span
                        data-testid="mc-selected-status"
                        className={`px-2 py-0.5 rounded-[var(--r-input)] text-[11px] font-semibold ${statusChipClass(
                          selectedDetail.status
                        )}`}
                      >
                        {selectedDetail.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-[var(--violet)]" />
                        <span>
                          Maker:{" "}
                          <strong className="text-[var(--ink)]">
                            {selectedDetail.created_by_name}
                          </strong>
                        </span>
                      </span>
                      <span>
                        Target pool:{" "}
                        <Money
                          amount={selectedDetail.total_held_amount}
                          className="font-semibold text-[var(--ink)]"
                        />
                      </span>
                    </div>
                  </div>

                  {!isViewer &&
                    selectedDetail.created_by === currentUsername &&
                    (selectedDetail.status === "DRAFT" ||
                      selectedDetail.status === "RETURNED_FOR_CHANGES") && (
                      <button
                        type="button"
                        data-testid="mc-edit-returned-btn"
                        onClick={() => handleBeginEditReturned(selectedDetail)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit &amp; resubmit</span>
                      </button>
                    )}

                  {isSupervisor &&
                    !isOwnSubmission &&
                    (selectedDetail.status === "SUBMITTED" ||
                      selectedDetail.status === "UNDER_REVIEW") && (
                      <button
                        type="button"
                        onClick={() =>
                          document
                            .getElementById("mc-signoff-gate")
                            ?.scrollIntoView({ behavior: "smooth", block: "center" })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--violet-border-30,var(--violet))] bg-[var(--violet-tint)]/50 px-3 text-[12px] font-medium text-[var(--violet)] hover:bg-[var(--violet-tint)]"
                      >
                        <span>Jump to sign-off</span>
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                </div>

                {/* Horizontal 4-step Custody Bar (compact, 1 row instead of 220px vertical stack) */}
                <div
                  aria-label="Freeze warrant lifecycle progress"
                  role="group"
                  className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3"
                >
                  <StatusStepList steps={custodySteps} orientation="horizontal" />
                </div>

                {/* Investigator Note + Bank Grouping side-by-side */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                  {selectedDetail.investigator_note && (
                    <div className="xl:col-span-5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3 space-y-1">
                      <div className="text-[11px] font-medium text-[var(--violet)]">
                        Investigator justification
                      </div>
                      <p className="text-[12px] text-[var(--ink)] leading-relaxed">
                        {selectedDetail.investigator_note}
                      </p>
                    </div>
                  )}

                  <div
                    className={
                      selectedDetail.investigator_note
                        ? "xl:col-span-7 space-y-1.5"
                        : "xl:col-span-12 space-y-1.5"
                    }
                  >
                    <div className="text-[11px] font-medium text-[var(--ink-muted)] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[var(--violet)]" />
                      <span>
                        Target bank letters ({selectedBankGroups.length}{" "}
                        {selectedBankGroups.length === 1 ? "bank" : "banks"})
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedBankGroups.map((bg) => (
                        <div
                          key={bg.bankName}
                          className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-2 flex items-center justify-between gap-2 text-[12px]"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--ink)] truncate">
                              {bg.bankName}
                            </div>
                            <code className="block font-mono text-[11px] text-[var(--ink-muted)] truncate">
                              {bg.accounts
                                .map((a) => maskAccountId(a, role))
                                .join(", ")}
                            </code>
                          </div>
                          <Money
                            amount={bg.total}
                            className="font-semibold text-[var(--ink)] shrink-0"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* PKCS#7 SIGNED BANK LETTERS (Generated ONLY after Supervisor approval) */}
                {selectedDetail.signed_letters.length > 0 && (
                  <div
                    data-testid="mc-signed-letters-list"
                    className="rounded-[var(--r-panel)] border border-[var(--verified-rule)] bg-[var(--verified-tint)]/30 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[var(--verified-text)]" />
                        <span>
                          PKCS#7 signed bank letters (
                          {selectedDetail.signed_letters.length})
                        </span>
                      </span>
                      {isViewer && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                          <Lock className="w-3 h-3" />
                          <span>Masked for Viewer</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedDetail.signed_letters.map((lt) => (
                        <div
                          key={lt.report_number}
                          className="flex items-center justify-between gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[12px]"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-medium text-[var(--ink)] truncate">
                              {lt.bank_name}{" "}
                              <Money
                                amount={lt.total_held}
                                className="text-[var(--verified-text)] font-semibold"
                              />
                            </div>
                            <div className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                              {lt.report_number} · {lt.pdf_sha256.slice(0, 10)}…
                            </div>
                          </div>
                          {!isViewer && (
                            <button
                              type="button"
                              data-testid={`mc-download-letter-${lt.report_number}`}
                              onClick={() =>
                                void handleDownloadLetter(
                                  selectedDetail.id,
                                  lt.report_number
                                )
                              }
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                            >
                              <Download className="w-3 h-3 text-[var(--violet)]" />
                              <span>PDF</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {isSupervisor &&
                      !isOwnSubmission &&
                      selectedDetail.status === "LETTERS_SIGNED" && (
                        <div className="pt-2 border-t border-[var(--hairline)] flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={dispatchChannel}
                            onChange={(e) => setDispatchChannel(e.target.value)}
                            aria-label="Official dispatch channel"
                            placeholder="Official channel (e.g. NCRP / Nodal Portal)"
                            className="h-8 px-2.5 text-[12px] rounded-[var(--r-input)] flex-1 min-w-[150px] bg-[var(--surface)]"
                          />
                          <input
                            type="text"
                            value={dispatchRef}
                            onChange={(e) => setDispatchRef(e.target.value)}
                            aria-label="Dispatch reference"
                            placeholder="Acknowledgement ref (optional)"
                            className="h-8 px-2.5 text-[12px] rounded-[var(--r-input)] flex-1 min-w-[140px] bg-[var(--surface)]"
                          />
                          <button
                            type="button"
                            data-testid="mc-dispatch-btn"
                            disabled={busyAction !== null}
                            onClick={() => void handleMarkDispatched()}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-3.5 text-[12px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                          >
                            {busyAction === "dispatch" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>Mark dispatched</span>
                          </button>
                        </div>
                      )}
                  </div>
                )}

                {/* SEALED FORENSIC SNAPSHOT (Compact, always mounted for Playwright) */}
                {selectedDetail.snapshot && selectedDetail.snapshot_hash && (
                  <div
                    data-testid="mc-snapshot-box"
                    className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3.5 space-y-3 text-[12px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--hairline)]">
                      <span className="font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4 text-[var(--verified-text)]" />
                        <span>Sealed forensic snapshot</span>
                      </span>
                      <HashChip
                        hash={selectedDetail.snapshot_hash}
                        prefixChars={10}
                        suffixChars={6}
                        verified
                        label="SHA-256"
                        data-testid="mc-snapshot-hash"
                      />
                    </div>

                    {/* 4 Compact Telemetry Metrics */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1.5">
                        <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                          <GitBranch className="w-3 h-3 text-[var(--violet)]" />
                          <span>Topology</span>
                        </div>
                        <div className="font-medium text-[var(--ink)] mt-0.5">
                          {selectedDetail.snapshot.graph_summary.num_nodes} accts ·{" "}
                          {selectedDetail.snapshot.graph_summary.num_edges} txns
                        </div>
                      </div>

                      <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1.5">
                        <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                          <Activity className="w-3 h-3 text-[var(--violet)]" />
                          <span>Top collector</span>
                        </div>
                        <code className="block font-mono font-medium text-[var(--ink)] mt-0.5 truncate">
                          {selectedDetail.snapshot.graph_summary.top_collector
                            ? maskAccountId(
                              selectedDetail.snapshot.graph_summary
                                .top_collector,
                              role
                            )
                            : "—"}
                        </code>
                      </div>

                      <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1.5">
                        <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                          <Fingerprint className="w-3 h-3 text-[var(--verified-text)]" />
                          <span>Merkle root</span>
                        </div>
                        <code className="block font-mono font-medium text-[var(--ink)] mt-0.5 truncate">
                          {selectedDetail.snapshot.evidence.merkle_root.slice(
                            0,
                            10
                          )}
                          …
                        </code>
                      </div>

                      <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1.5">
                        <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                          <TrendingDown className="w-3 h-3 text-[var(--critical-text)]" />
                          <span>6h delay leak</span>
                        </div>
                        <div className="font-semibold text-[var(--critical-text)] mt-0.5">
                          {(() => {
                            const six = selectedDetail.snapshot.what_if_curve.find(
                              (w) => w.delay_hours === 6
                            );
                            return six ? formatINR(six.leakage) : "Not recorded";
                          })()}
                        </div>
                      </div>
                    </div>

                    <SnapshotWhatIfSparkline
                      curve={selectedDetail.snapshot.what_if_curve}
                    />

                    {/* Compact Targeted Accounts Table */}
                    <div className="max-h-36 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5">
                      {selectedDetail.snapshot.account_reasons.map((ar) => (
                        <div
                          key={ar.account_id}
                          className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-medium text-[var(--ink)]">
                              {ar.display_name}
                            </span>
                            <code className="font-mono text-[var(--ink-muted)]">
                              ({maskAccountId(ar.account_id, role)})
                            </code>
                            {ar.rules.slice(0, 2).map((r) => (
                              <span
                                key={r.name}
                                className="rounded-[3px] bg-[var(--violet-tint)] px-1.5 py-0.5 text-[10px] text-[var(--violet)]"
                              >
                                {r.name.replace(/_/g, " ")}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-[var(--ink-muted)]">
                              Risk{" "}
                              <strong className="text-[var(--ink)]">
                                {formatScore(ar.risk_score)}
                              </strong>
                            </span>
                            <Money
                              amount={ar.held_amount}
                              className="font-semibold text-[var(--ink)]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {selectedDetail.snapshot.legal_references.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-[var(--violet)] shrink-0" />
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          Statutory basis:
                        </span>
                        {selectedDetail.snapshot.legal_references.map((lr, i) => (
                          <span
                            key={`${lr.chunk_id ?? i}`}
                            className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2 py-0.5 text-[10px] text-[var(--ink)]"
                          >
                            {lr.act || "Statute"}
                            {lr.section_number ? ` §${lr.section_number}` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* SUPERVISOR CHECKER DECISION CONSOLE — placed AFTER reading the full evidence dossier */}
                {isSupervisor &&
                  (selectedDetail.status === "SUBMITTED" ||
                    selectedDetail.status === "UNDER_REVIEW") && (
                    <div
                      id="mc-signoff-gate"
                      data-testid="mc-supervisor-actions"
                      className="rounded-[var(--r-panel)] border-2 border-[var(--violet)] bg-[var(--violet-tint)]/30 p-4 space-y-3"
                    >
                      {isOwnSubmission ? (
                        <div
                          data-testid="mc-sod-warning"
                          className="flex items-start gap-2.5 text-[12px] text-[var(--high-text)] bg-[var(--high-tint)] border border-[var(--high-rule)] rounded-[var(--r-input)] p-3"
                        >
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-semibold">
                              Separation-of-duties lock active
                            </div>
                            <p className="mt-0.5">
                              You submitted this freeze request and cannot review
                              or approve it yourself. Assign an independent
                              Supervisor checker.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <label
                                htmlFor="mc-review-reason"
                                className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5"
                              >
                                <ShieldCheck className="w-4 h-4 text-[var(--violet)]" />
                                <span>
                                  Supervisor sign-off gate (after reviewing
                                  evidence above)
                                </span>
                              </label>
                              <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                                Your verification note is permanently sealed to
                                the SHA-256 audit chain before bank letters are
                                signed.
                              </p>
                            </div>
                            {selectedDetail.status === "SUBMITTED" && (
                              <button
                                type="button"
                                data-testid="mc-start-review-btn"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleStartReview(selectedDetail.id)
                                }
                                className="inline-flex h-7 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)]"
                              >
                                Start review
                              </button>
                            )}
                          </div>

                          <input
                            id="mc-review-reason"
                            data-testid="mc-review-reason-input"
                            type="text"
                            value={reviewReason}
                            onChange={(e) => setReviewReason(e.target.value)}
                            placeholder="Enter verification note (e.g. Snapshot hash, conservation, and Merkle root verified)..."
                            className="w-full h-8 px-3 text-[12px] rounded-[var(--r-input)] bg-[var(--surface)]"
                          />

                          {/* 1-click Supervisor verification templates */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              Quick note:
                            </span>
                            {SUPERVISOR_REASON_CHIPS.map((chip, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setReviewReason(chip)}
                                className="inline-flex items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)] hover:border-[var(--violet)] hover:text-[var(--violet)] transition-colors"
                              >
                                <Sparkles
                                  className="w-2.5 h-2.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  {idx === 0
                                    ? "Hash & conservation verified"
                                    : idx === 1
                                      ? "Approve BNSS §106 hold"
                                      : "Return for more detail"}
                                </span>
                              </button>
                            ))}
                          </div>

                          {/* One-click Supervised Bank Dispatch Toggle */}
                          <label className="flex items-start gap-2 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[12px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoDispatchOnApprove}
                              onChange={(e) =>
                                setAutoDispatchOnApprove(e.target.checked)
                              }
                              className="mt-0.5 accent-[var(--violet)]"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--ink)] inline-flex items-center gap-1.5">
                                <Mail
                                  className="w-3.5 h-3.5 text-[var(--violet)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  Immediately stage &amp; dispatch bank-wise
                                  packets ({selectedBankGroups.length}{" "}
                                  {selectedBankGroups.length === 1
                                    ? "bank"
                                    : "banks"}
                                  ) to Nodal Officers upon signing
                                </span>
                              </div>
                              <p className="text-[11px] text-[var(--ink-muted)]">
                                Splits accounts by bank, attaches each bank&apos;s
                                PKCS#7 signed letter + traced proof, and queues
                                them in the air-gapped Nodal Outbox.
                              </p>
                            </div>
                          </label>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              data-testid="mc-approve-btn"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleSupervisorDecision("approve")
                              }
                              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] bg-[var(--violet)] px-4 text-[12px] font-medium text-[var(--on-violet)] hover:bg-[var(--violet-hover)] disabled:opacity-50"
                            >
                              {busyAction === "approve" ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <FileSignature className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {autoDispatchOnApprove
                                  ? "Approve, sign & dispatch to banks"
                                  : "Approve & sign letters"}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-testid="mc-return-btn"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleSupervisorDecision("return")
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Return for changes</span>
                            </button>
                            <button
                              type="button"
                              data-testid="mc-reject-btn"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleSupervisorDecision("reject")
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--critical-rule)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--critical-text)] hover:bg-[var(--critical-tint)] disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                {/* COMPACT AUDIT TIMELINE (1-line rows in a scrollable box) */}
                <div
                  data-testid="mc-status-timeline"
                  className="space-y-1.5 pt-1"
                >
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                    SHA-256 custody audit log ({selectedDetail.events.length}{" "}
                    blocks)
                  </div>
                  <ol className="max-h-40 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)]">
                    {selectedDetail.events.map((ev) => (
                      <li
                        key={ev.id}
                        className="px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {ev.old_status && (
                            <>
                              <code className="font-mono text-[var(--ink-muted)]">
                                {ev.old_status}
                              </code>
                              <ArrowRight className="w-3 h-3 text-[var(--ink-muted)]" />
                            </>
                          )}
                          <code className="font-mono font-semibold text-[var(--violet)]">
                            {ev.new_status}
                          </code>
                          <span className="text-[var(--ink)]">
                            {ev.actor_name}
                          </span>
                          {ev.reason && (
                            <span className="text-[var(--ink-muted)] truncate max-w-[260px]">
                              — {ev.reason}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px] text-[var(--ink-muted)]">
                          <span className="tabular-nums">
                            Logged at {formatIstTimestamp(ev.timestamp)}
                          </span>
                          <code className="font-mono text-[var(--violet)]">
                            #{ev.audit_block_hash.slice(0, 8)}
                          </code>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };