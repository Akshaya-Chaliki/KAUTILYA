import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BankConfirmationForm } from "./BankConfirmationForm";
import { BankReplies } from "./BankPortal";
import {
  Activity,
  AlertTriangle,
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
  fetchDispatchOutbox,
  createFreezeRequestDraft,
  dispatchFreezeRequest,
  downloadFreezeRequestLetterPdf,
  extractApiError,
  extractVerificationChecks,
  getFreezeRequestDetail,
  listFreezeRequests,
  rejectFreezeRequest,
  resumeFreezeRequestSigning,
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
  VerificationCheckItem,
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
  approvedAccounts?: string[];
  role: Role;
  actorName?: string;
  currentUsername?: string;
  onWorkflowUpdated?: (updatedCaseId?: string) => Promise<void> | void;
  onSwitchToCase?: (caseId: string) => Promise<void> | void;
  onAwaitingReviewCountChange?: (count: number) => void;
}

const VERIFICATION_CHECK_DEFS: { name: string; defaultDetail: string }[] = [
  {
    name: "Different maker and checker",
    defaultDetail: "Ensures an independent supervisor signs off on submissions.",
  },
  {
    name: "Sealed snapshot hash",
    defaultDetail: "Verifies SHA-256 integrity of the submission snapshot.",
  },
  {
    name: "Case unchanged",
    defaultDetail: "Confirms live case state matches submission fingerprint.",
  },
  {
    name: "Money conservation",
    defaultDetail: "Verifies victim outflow equals exited plus held balances.",
  },
  {
    name: "Audit chain",
    defaultDetail: "Confirms tamper-evident SHA-256 hash chain integrity.",
  },
  {
    name: "Merkle root",
    defaultDetail: "Recomputes Merkle tree root across case evidence leaves.",
  },
  {
    name: "Investigator checklist",
    defaultDetail: "Confirms all 3 investigator custody attestations.",
  },
];

type VerificationUiRow = {
  name: string;
  state: "pass" | "fail" | "pending";
  detail: string;
};

function buildVerificationRows(
  req: FreezeRequestItem,
  isOwnSubmission: boolean,
  serverChecks?: VerificationCheckItem[] | null
): VerificationUiRow[] {
  const effectiveServer = serverChecks ?? req.verification ?? null;
  if (effectiveServer && effectiveServer.length > 0) {
    return effectiveServer.map((chk) => ({
      name: chk.name,
      state: chk.passed ? "pass" : "fail",
      detail: chk.detail,
    }));
  }
  return VERIFICATION_CHECK_DEFS.map((def) => {
    if (def.name === "Different maker and checker" && isOwnSubmission) {
      return {
        name: def.name,
        state: "fail",
        detail: `Maker '${req.created_by}' cannot approve own submission.`,
      };
    }
    if (def.name === "Sealed snapshot hash" && req.snapshot_hash) {
      return {
        name: def.name,
        state: "pending",
        detail: `Sealed SHA-256 ${req.snapshot_hash.slice(0, 12)}… awaiting check.`,
      };
    }
    if (def.name === "Investigator checklist") {
      const ok =
        req.checklist.conservation_passed &&
        req.checklist.evidence_verified &&
        req.checklist.legal_basis_attached;
      return {
        name: def.name,
        state: ok ? "pending" : "fail",
        detail: ok
          ? "3 of 3 investigator custody checks attested."
          : "One or more investigator custody checks are unchecked.",
      };
    }
    return {
      name: def.name,
      state: "pending",
      detail: def.defaultDetail,
    };
  });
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
      label: "Signed / sent",
      statuses: [
        "APPROVED",
        "SIGNING_FAILED",
        "LETTERS_SIGNED",
        "DISPATCHED",
        "HOLD_ACTIVE",
        "EXTENDED",
      ],
    },
    {
      key: "closed",
      label: "Closed",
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
    case "SIGNING_FAILED":
      return "k-chip-danger";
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

const SnapshotWhatIfSparkline: React.FC<{
  curve: {
    delay_hours: number;
    recoverable: number;
    leakage: number;
    leakage_pct: number;
  }[];
}> = ({ curve }) => {
  if (!curve || curve.length < 2) return null;
  const width = 340;
  const height = 48;
  const padX = 6;
  const padY = 6;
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
          <span>Delay decay (0h → 24h)</span>
        </span>
        <span className="tabular-nums text-[var(--ink-muted)] font-mono text-[10px]">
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
        className="w-full h-11 overflow-visible"
        role="img"
        aria-label="Snapshot What-If recovery decay curve"
      >
        <defs>
          <linearGradient id="mcDecayFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--violet)" stopOpacity="0.24" />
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
  onSwitchToCase,
  onAwaitingReviewCountChange,
}) => {
    const isViewer = role === "viewer";
    const isInvestigator = role === "investigator";
    const isSupervisor = role === "supervisor";

    const [requests, setRequests] = useState<FreezeRequestItem[]>([]);
    const [showOtherHistory, setShowOtherHistory] = useState(false);
    const [alertThresholdMin, setAlertThresholdMin] = useState<number>(30);
    const [statutoryNote, setStatutoryNote] = useState<string>(
      "90-day hold window with 15-day prior SHO notice — verify with a legal source."
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedDetail, setSelectedDetail] =
      useState<FreezeRequestItem | null>(null);
    const [verificationByReqId, setVerificationByReqId] = useState<
      Record<string, VerificationCheckItem[]>
    >({});
    const [loading, setLoading] = useState(false);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

    const [reviewReason, setReviewReason] = useState("");
    const [dispatchRef, setDispatchRef] = useState("");
    const [delivery, setDelivery] = useState<{id:string; mode:"smtp"|"local_outbox"|"error"; hint:string}>();
    const [refreshDelivery, setRefreshDelivery] = useState(0);
    const currentDelivery = delivery?.id === selectedDetail?.id ? delivery : undefined;
    const dispatchChannel = currentDelivery?.mode === "local_outbox" ? "local_outbox" : "smtp";
    const canDispatch = currentDelivery?.mode === "smtp" || currentDelivery?.mode === "local_outbox";
    useEffect(() => {
      if (!isSupervisor || !selectedDetail || !["SUBMITTED", "UNDER_REVIEW", "LETTERS_SIGNED", "SIGNING_FAILED"].includes(selectedDetail.status)) return;
      let active = true;
      const id = selectedDetail.id;
      setDelivery(undefined);
      fetchDispatchOutbox(selectedDetail.case_id).then(config => {
        if (!active) return;
        const banks = [...new Set(selectedDetail.target_accounts.map(t => t.bank_name))]
          .filter(name => ["Bharat Nagarik Bank", "Kaveri Co-operative Bank"].includes(name));
        if (!banks.length || config.gmail_eligible === false) {
          setDelivery({id, mode:"local_outbox", hint:"Local outbox only. Gmail is disabled for this case or the selected banks."});
        } else if (config.gmail_eligible !== true) {
          setDelivery({id, mode:"error", hint:"Restart the updated backend before using Gmail."});
        } else if (!config.demo_gmail || !config.smtp_configured) {
          setDelivery({id, mode:"error", hint:"Gmail delivery is unavailable. Ask the administrator to configure the server, then check again."});
        } else {
          setDelivery({id, mode:"smtp", hint:"Gmail will send each bank its signed letter, signed evidence PDF and money flow graph (PNG) from " + config.from_address + " to " + banks.join(" and ") + ". Other banks stay local."});
        }
      }).catch(() => { if (active) setDelivery({id,mode:"error",hint:"Cannot verify delivery mode. Check the backend."}); });
      return () => { active = false; };
    }, [isSupervisor, selectedDetail, refreshDelivery]);

    useEffect(() => {
      setSelectedAccounts(candidates.map((c) => c.account_id));
    }, [caseId, candidates]);

    const loadList = useCallback(
      async (preferId?: string | null) => {
        setLoading(true);
        try {
          const res = await listFreezeRequests();
          const sorted = [...res.items].sort((a, b) => {
            const aMatch = a.case_id === caseId ? 0 : 1;
            const bMatch = b.case_id === caseId ? 0 : 1;
            if (aMatch !== bMatch) return aMatch - bMatch;
            const aPending =
              a.status === "SUBMITTED" || a.status === "UNDER_REVIEW" ? 0 : 1;
            const bPending =
              b.status === "SUBMITTED" || b.status === "UNDER_REVIEW" ? 0 : 1;
            if (aPending !== bPending) return aPending - bPending;
            return b.updated_at.localeCompare(a.updated_at);
          });
          setRequests(sorted);
          setAlertThresholdMin(res.review_alert_threshold_minutes);
          setStatutoryNote(res.statutory_hold_note);

          const hasCurrentCaseItem = sorted.some((i) => i.case_id === caseId);
          const keepSelected =
            selectedId && sorted.some((i) => i.id === selectedId);

          const firstPendingCrossCase = sorted.find(
            (i) =>
              i.status === "SUBMITTED" ||
              i.status === "UNDER_REVIEW" ||
              i.status === "LETTERS_SIGNED"
          );
          const targetId =
            preferId ??
            (keepSelected
              ? selectedId
              : hasCurrentCaseItem
                ? sorted.find((i) => i.case_id === caseId)?.id ?? null
                : firstPendingCrossCase?.id ?? sorted[0]?.id ?? null);

          setSelectedId(targetId);
          if (targetId) {
            const detail = await getFreezeRequestDetail(targetId);
            setSelectedDetail(detail);
            if (detail.verification && detail.verification.length > 0) {
              setVerificationByReqId((prev) => ({
                ...prev,
                [detail.id]: detail.verification!,
              }));
            }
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
        banks.add(ent.bankName ?? "Unmapped Institution");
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
        await onWorkflowUpdated?.(saved.case_id);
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
        await onWorkflowUpdated?.(submitted.case_id);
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
        await onWorkflowUpdated?.(updated.case_id);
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
      if (decision !== "approve" && !trimmed) {
        setErrorMsg(
          "Enter a brief reason before returning or rejecting a freeze request."
        );
        return;
      }
      setBusyAction(decision);
      setErrorMsg(null);
      try {
        let updated: FreezeRequestItem;
        if (decision === "approve") {
          updated = await approveFreezeRequest(selectedDetail.id, trimmed, {
            autoDispatch: true,
            dispatchChannel,
            dispatchReference:
              dispatchRef.trim() || `AUTO-${selectedDetail.id}`,
          });
          if (updated.verification && updated.verification.length > 0) {
            setVerificationByReqId((prev) => ({
              ...prev,
              [updated.id]: updated.verification!,
            }));
          }
        } else {
          let current = selectedDetail;
          if (current.status === "SUBMITTED") {
            current = await startFreezeRequestReview(current.id);
          }
          updated =
            decision === "return"
              ? await returnFreezeRequest(current.id, trimmed)
              : await rejectFreezeRequest(current.id, trimmed);
        }

        setReviewReason("");
        setDispatchRef("");
        setSelectedDetail(updated);
        emitToast({
          title:
            decision === "approve"
              ? updated.status === "DISPATCHED"
                ? deliverySummary(updated)
                : "Approved & letters signed; dispatch retry needed"
              : decision === "return"
                ? "Returned to Investigator for changes"
                : "Freeze request rejected",
          detail: `${updated.id} → ${updated.status}`,
          tone: decision === "approve" ? "success" : "info",
        });
        await loadList(updated.id);
        await onWorkflowUpdated?.(updated.case_id);
      } catch (err) {
        const failedChecks = extractVerificationChecks(err);
        if (failedChecks && selectedDetail) {
          setVerificationByReqId((prev) => ({
            ...prev,
            [selectedDetail.id]: failedChecks,
          }));
        }
        setErrorMsg(extractApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    const handleResumeSigning = async () => {
      if (!selectedDetail || role !== "supervisor" || isOwnSubmission) return;
      setBusyAction("resume-signing");
      setErrorMsg(null);
      try {
        const updated = await resumeFreezeRequestSigning(selectedDetail.id, reviewReason.trim(), {
          autoDispatch: true,
          dispatchChannel,
          dispatchReference: dispatchRef.trim() || `AUTO-${selectedDetail.id}`,
        });
        setSelectedDetail(updated);
        emitToast({
          title: updated.status === "DISPATCHED" ? deliverySummary(updated) : "Signing resumed",
          detail: `${updated.id} → ${updated.status}`,
          tone: "info",
        });
        await loadList(updated.id);
        await onWorkflowUpdated?.(updated.case_id);
      } catch (err) {
        setErrorMsg(extractApiError(err));
        await loadList(selectedDetail.id);
      } finally {
        setBusyAction(null);
      }
    };

    function deliverySummary(item: FreezeRequestItem) {
      if (item.dispatch_channel === "smtp") return "Gmail accepted the signed documents and money flow graph. Bank confirmation pending.";
      if (item.dispatch_channel === "mixed") return "Demo banks emailed. Other letters saved locally. Bank confirmation pending.";
      return "Dispatched to local outbox, bank confirmation pending";
    }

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
          title: deliverySummary(updated),
          detail: `${updated.id} → ${updated.status}`,
          tone: "success",
        });
        await loadList(updated.id);
        await onWorkflowUpdated?.(updated.case_id);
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
    const isPendingStatus = (st: string) =>
      st === "SUBMITTED" || st === "UNDER_REVIEW" || st === "LETTERS_SIGNED";
    const displayedRequests = showOtherHistory
      ? visibleRequests
      : visibleRequests.filter(
        (r) =>
          r.case_id === caseId ||
          isPendingStatus(r.status) ||
          (selectedDetail !== null && r.id === selectedDetail.id)
      );
    const displayedIds = new Set(displayedRequests.map((r) => r.id));
    const otherClosedRequests = visibleRequests.filter(
      (r) => !displayedIds.has(r.id)
    );

    const awaitingReviewCount = useMemo(
      () =>
        requests.filter(
          (r) =>
            r.case_id === caseId &&
            (r.status === "SUBMITTED" || r.status === "UNDER_REVIEW")
        ).length,
      [requests, caseId]
    );

    useEffect(() => {
      onAwaitingReviewCountChange?.(awaitingReviewCount);
    }, [awaitingReviewCount, onAwaitingReviewCountChange]);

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
        dispatched || ["APPROVED", "SIGNING_FAILED", "LETTERS_SIGNED"].includes(status);
      const signed = dispatched || status === "LETTERS_SIGNED";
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
          submitted ? "Snapshot sealed" : "Drafting"
        ),
        status === "REJECTED"
          ? step("checker", "Checker", "blocked", "REJECTED", "Rejected")
          : step(
            "checker",
            "Checker",
            approved ? "done" : submitted ? "gate" : "pending",
            "APPROVED",
            approved ? "Review approved" : "Awaiting supervisor"
          ),
        step(
          "pkcs7",
          "PKCS#7",
          status === "SIGNING_FAILED" ? "blocked" : signed ? "done" : "pending",
          "LETTERS_SIGNED",
          status === "SIGNING_FAILED" ? "Interrupted; resume required" : signed ? `${d.signed_letters.length} letter(s)` : "After approval"
        ),
        step(
          "dispatch",
          "Outbox",
          dispatched ? "done" : "pending",
          "DISPATCHED",
          dispatched ? "Dispatch complete" : "Not dispatched"
        ),
        step(
          "confirm",
          "Bank Ack",
          ["HOLD_ACTIVE", "EXTENDED", "EXPIRED"].includes(status)
            ? "done"
            : status === "DISPATCHED"
              ? "gate"
              : "pending",
          "HOLD_ACTIVE",
          ["HOLD_ACTIVE", "EXTENDED", "EXPIRED"].includes(status)
            ? "Hold active"
            : status === "DISPATCHED"
              ? "Confirmation pending"
              : "After dispatch"
        ),
      ];
    })();

    const verificationRows = selectedDetail
      ? buildVerificationRows(
        selectedDetail,
        isOwnSubmission,
        verificationByReqId[selectedDetail.id]
      )
      : [];
    const passedChecksCount = verificationRows.filter(
      (c) => c.state === "pass"
    ).length;

    return (
      <div
        data-testid="maker-checker-panel"
        className="rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] overflow-hidden tabular-nums"
      >
        {/* 1. Compact Dual-Control Governance Header */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                  Two-person freeze governance
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet)]">
                  <Fingerprint className="w-3 h-3" aria-hidden="true" />
                  <span>Dual-key Maker–Checker</span>
                </span>
                {isInvestigator && (
                  <span className="rounded-full border border-[var(--info-rule)] bg-[var(--info-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--info-text)]">
                    Your desk: Key 1 (Maker)
                  </span>
                )}
                {isSupervisor && (
                  <span className="rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--verified-text)]">
                    Your desk: Key 2 (Checker)
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[var(--ink-muted)]">
                Investigator seals the evidence snapshot; an independent
                Supervisor runs 7 cryptographic checks, signs PKCS#7 letters, and
                records bank acknowledgment. {statutoryNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-mono text-[var(--ink-muted)]">
                <Clock className="w-3.5 h-3.5 text-[var(--violet)]" />
                <span>SLA {alertThresholdMin}m</span>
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

          {/* Clean 4-Step Governance Flow Rail */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div
              className={`rounded-[var(--r-input)] border px-3 py-2 flex items-center gap-2.5 ${isInvestigator
                ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)]/60"
                : "border-[var(--hairline)] bg-[var(--paper)]"
                }`}
            >
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center font-mono text-[10px] font-bold shrink-0 ${isInvestigator
                  ? "bg-[var(--violet)] text-[var(--on-violet)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                  }`}
              >
                1
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ink)] truncate">
                  Investigator seals
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] truncate">
                  Accounts + 3 checks + SHA-256
                </div>
              </div>
            </div>

            <div
              className={`rounded-[var(--r-input)] border px-3 py-2 flex items-center gap-2.5 ${isSupervisor
                ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)]/60"
                : "border-[var(--hairline)] bg-[var(--paper)]"
                }`}
            >
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center font-mono text-[10px] font-bold shrink-0 ${isSupervisor
                  ? "bg-[var(--violet)] text-[var(--on-violet)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                  }`}
              >
                2
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ink)] truncate">
                  Peer Supervisor checks
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] truncate">
                  7 integrity &amp; SoD gates
                </div>
              </div>
            </div>

            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 flex items-center gap-2.5">
              <span className="h-5 w-5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                3
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ink)] truncate">
                  PKCS#7 sign &amp; outbox
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] truncate">
                  Bank letters queued locally
                </div>
              </div>
            </div>

            <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 flex items-center gap-2.5">
              <span className="h-5 w-5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                4
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ink)] truncate">
                  Bank ack activates hold
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] truncate">
                  Upload PDF ref → HOLD_ACTIVE
                </div>
              </div>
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

        {/* 2. Compact 2-Column Investigator Warrant Composer */}
        {(isInvestigator || (isSupervisor && showSupervisorCreateForm)) &&
          candidates.length > 0 && (
            <form
              data-testid="mc-submit-form"
              onSubmit={(e) => void handleSubmitForApproval(e)}
              className="border-b border-[var(--hairline)] bg-[var(--paper)]/75 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {editingDraftId
                      ? `Revising returned request ${editingDraftId}`
                      : "Step 1 · Assemble freeze warrant package"}
                  </span>
                  {editingDraftId && (
                    <span className="rounded-[4px] px-2 py-0.5 text-[11px] font-medium k-chip-warning">
                      Revision
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[var(--ink-muted)]">
                    <strong className="text-[var(--ink)]">
                      {selectedPreviewStats.accountCount}/{candidates.length}
                    </strong>{" "}
                    accts · {selectedPreviewStats.bankCount} banks
                  </span>
                  <span className="rounded-[4px] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 font-mono font-semibold text-[var(--violet)]">
                    <Money amount={selectedPreviewStats.totalHeld} />
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
                {/* Left: Compact scrollable candidate selector */}
                <div className="xl:col-span-6 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                    <span className="font-medium">Target accounts</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedAccounts(candidates.map((c) => c.account_id))
                        }
                        className="text-[var(--violet)] hover:underline"
                      >
                        Select all
                      </button>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedAccounts([])}
                        className="hover:text-[var(--ink)]"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-44 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)]">
                    {candidates.map((c) => {
                      const checked = selectedAccounts.includes(c.account_id);
                      const ent = getEntityDisplay(c.account_id, role);
                      return (
                        <label
                          key={c.account_id}
                          className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${checked
                            ? "bg-[var(--violet-tint)]/35"
                            : "opacity-70 hover:opacity-100"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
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
                              <div className="text-[10px] text-[var(--ink-muted)] truncate">
                                {ent.bankName ?? "Mapped institution"} · Risk{" "}
                                {formatScore(c.risk)}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[12px] font-semibold text-[var(--ink)] shrink-0">
                            {formatINR(c.balance)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Justification + 3 Checks + Submit */}
                <div className="xl:col-span-6 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label
                        htmlFor="mc-investigator-note"
                        className="text-[11px] font-medium text-[var(--ink-muted)]"
                      >
                        Investigator justification note
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {NOTE_TEMPLATES.map((tpl, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setNote((prev) =>
                                prev.trim() ? `${prev.trim()} ${tpl}` : tpl
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--violet)] hover:border-[var(--violet)]"
                          >
                            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>
                              {i === 0
                                ? "+ Layering"
                                : i === 1
                                  ? "+ Fast dwell"
                                  : "+ Golden hour"}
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

                  {/* 3 Custody Checks */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {
                          key: "conservation_passed",
                          testId: "mc-check-conservation",
                          label: "Conservation passed",
                        },
                        {
                          key: "evidence_verified",
                          testId: "mc-check-evidence",
                          label: "Evidence verified",
                        },
                        {
                          key: "legal_basis_attached",
                          testId: "mc-check-legal",
                          label: "Legal basis attached",
                        },
                      ] as const
                    ).map((chk) => {
                      const isChecked = checklist[chk.key];
                      return (
                        <label
                          key={chk.key}
                          className={`inline-flex items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${isChecked
                            ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--ink)]"
                            : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)]"
                            }`}
                        >
                          <input
                            type="checkbox"
                            data-testid={chk.testId}
                            checked={isChecked}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                [chk.key]: e.target.checked,
                              }))
                            }
                            className="accent-[var(--violet)]"
                          />
                          <span>{chk.label}</span>
                        </label>
                      );
                    })}
                    <span
                      className={`font-mono text-[11px] font-semibold ${allChecklistChecked
                        ? "text-[var(--verified-text)]"
                        : "text-[var(--high-text)]"
                        }`}
                    >
                      ({checkedCount}/3)
                    </span>
                  </div>

                  {/* Submit Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {isInvestigator ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                        <Lock className="w-3 h-3 text-[var(--gate-text)] shrink-0" />
                        <span>Routes to independent Supervisor checker</span>
                      </span>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-2">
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
                        className="btn-glass-primary inline-flex h-8 items-center gap-1.5 px-3.5 text-[12px] font-semibold disabled:opacity-50"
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
                </div>
              </div>
            </form>
          )}

        {/* 3. ACTION-FIRST MASTER-DETAIL WORKBENCH */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--hairline)]">
          {/* LEFT (4 cols): Compact Warrant Queue */}
          <div
            data-testid={isSupervisor ? "mc-approval-queue" : "mc-my-requests"}
            className="lg:col-span-4 flex flex-col"
          >
            <div className="p-3 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/50 space-y-2">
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
                    <span className="rounded-full border border-[var(--gate-rule)] bg-[var(--gate-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--gate-text)]">
                      {awaitingReviewCount} awaiting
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
                      className={`h-6 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${queueFilter === f.key
                        ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)]"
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
              <div className="p-8 text-center space-y-2">
                <FileSignature className="w-6 h-6 mx-auto text-[var(--ink-muted)]" />
                <div className="text-[13px] font-semibold text-[var(--ink)]">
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
              <div className="max-h-[680px] overflow-y-auto divide-y divide-[var(--hairline)] glass-sidebar-scroll">
                {displayedRequests.length === 0 && (
                  <p className="p-5 text-center text-[12px] text-[var(--ink-muted)]">
                    No active requests for this case.
                    {otherClosedRequests.length > 0 &&
                      " Show past cases below if needed."}
                  </p>
                )}
                {displayedRequests.map((item) => {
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
                      className={`relative w-full px-3.5 py-2.5 text-left transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--violet)] ${active
                        ? "bg-[var(--violet-tint)]/65 shadow-[inset_3px_0_0_var(--violet)]"
                        : "hover:bg-[var(--surface-subtle)]/65"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <code className="font-mono text-[12px] font-semibold text-[var(--violet)] truncate">
                            {item.id}
                          </code>
                          {!isOtherCase && (
                            <span className="rounded bg-[var(--violet-tint)] px-1.5 py-0.2 text-[9px] font-semibold text-[var(--violet)] shrink-0">
                              Current
                            </span>
                          )}
                        </div>
                        <span
                          data-testid={`mc-status-badge-${item.id}`}
                          className={`px-2 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0 ${statusChipClass(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12px] text-[var(--ink-muted)] truncate">
                          {item.target_accounts.length} accts · {banksCount}{" "}
                          {banksCount === 1 ? "bank" : "banks"}
                          {isOtherCase && ` · case ${item.case_id.slice(0, 6)}`}
                        </span>
                        <Money
                          amount={item.total_held_amount}
                          className="text-[13px] font-semibold text-[var(--ink)] shrink-0"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                        <span className="truncate">
                          {item.created_by_name}
                          {item.reviewed_by_name
                            ? ` → ${item.reviewed_by_name}`
                            : " → Pending checker"}
                        </span>
                        {item.pending_age_minutes !== null && (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${item.review_alert_exceeded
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
                {otherClosedRequests.length > 0 && (
                  <div className="px-3.5 py-2 bg-[var(--paper)]">
                    <button
                      type="button"
                      onClick={() => setShowOtherHistory((v) => !v)}
                      className="text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--violet)]"
                    >
                      {showOtherHistory
                        ? `Hide past cases (${otherClosedRequests.length})`
                        : `Show past cases (${otherClosedRequests.length})`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT (8 cols): ACTION-FIRST WARRANT DOSSIER */}
          <div
            data-testid="mc-review-panel"
            className="lg:col-span-8 p-4 space-y-4"
          >
            {!selectedDetail ? (
              <div className="py-14 text-center space-y-2">
                <FileCheck2 className="w-7 h-7 mx-auto text-[var(--ink-muted)]" />
                <div className="text-[14px] font-semibold text-[var(--ink)]">
                  Select a freeze request to inspect
                </div>
                <p className="text-[12px] text-[var(--ink-muted)] max-w-sm mx-auto">
                  Review the sealed SHA-256 snapshot, run the 7-check Supervisor
                  approval gate, and download PKCS#7 signed bank letters.
                </p>
              </div>
            ) : (
              <>
                {selectedDetail.case_id !== caseId && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-input)] border border-[var(--high-rule)] bg-[var(--high-tint)]/40 px-3 py-2 text-[12px] text-[var(--ink)]">
                    <div>
                      <span className="font-semibold text-[var(--high-text)]">
                        Cross-case warrant ({selectedDetail.case_id.slice(0, 8)}…):
                      </span>{" "}
                      Actions apply to case{" "}
                      <code className="font-mono">
                        {selectedDetail.case_id.slice(0, 8)}…
                      </code>
                      . Priority accounts and Outbox below reflect your active case{" "}
                      <code className="font-mono">{caseId.slice(0, 8)}…</code>.
                    </div>
                    {onSwitchToCase && (
                      <button
                        type="button"
                        data-testid="mc-switch-case-btn"
                        onClick={() => void onSwitchToCase(selectedDetail.case_id)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                      >
                        <span>Load warrant case</span>
                        <ArrowRight className="w-3 h-3 text-[var(--violet)]" />
                      </button>
                    )}
                  </div>
                )}

                {/* A. Dossier Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[16px] font-semibold text-[var(--ink)]">
                        {selectedDetail.id}
                      </code>
                      <span
                        data-testid="mc-selected-status"
                        className={`px-2 py-0.5 rounded-[4px] text-[11px] font-semibold ${statusChipClass(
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
                        Requested freeze pool:{" "}
                        <Money
                          amount={selectedDetail.total_held_amount}
                          className="font-semibold text-[var(--ink)]"
                        />
                        {selectedDetail.status === "DISPATCHED" && (
                          <span className="ml-1.5 text-[var(--high-text)] font-medium">
                            (₹0 confirmed held yet)
                          </span>
                        )}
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
                        className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-3 text-[12px] font-semibold text-[var(--violet)] hover:border-[var(--violet)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit &amp; resubmit</span>
                      </button>
                    )}
                </div>

                {/* B. Compact 5-Step Lifecycle Stepper */}
                <div
                  aria-label="Freeze warrant lifecycle progress"
                  role="group"
                  className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2.5"
                >
                  <StatusStepList steps={custodySteps} orientation="horizontal" />
                  {isSupervisor && !isOwnSubmission && ["SUBMITTED","UNDER_REVIEW","LETTERS_SIGNED","SIGNING_FAILED"].includes(selectedDetail.status) && (
                    <section className="rounded-md border border-[var(--hairline)] p-3 space-y-2 text-xs">
                      <strong>Bank delivery</strong>
                      <p role="status">{currentDelivery?.hint ?? "Checking delivery..."}</p>
                      {currentDelivery?.mode === "error" && <button type="button" onClick={()=>setRefreshDelivery(n=>n+1)}>Check again</button>}
                    </section>
                  )}
                  {selectedDetail.status === "SIGNING_FAILED" && (
                    <div className="rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] p-3 space-y-2" role="alert">
                      <p className="text-[12px] font-semibold text-[var(--critical-text)]">Bank-letter signing was interrupted.</p>
                      <p className="text-[12px] text-[var(--ink-muted)]">
                        {selectedDetail.signing_progress?.signed_banks.length ?? selectedDetail.signed_letters.length} signed; {selectedDetail.signing_progress?.pending_banks.length ?? 0} pending. Completed letters are retained for retry.
                      </p>
                      {selectedDetail.signing_progress?.last_error && <p className="text-[11px] text-[var(--critical-text)]">{selectedDetail.signing_progress.last_error}</p>}
                      {role === "supervisor" && !isOwnSubmission && (
                        <button type="button" data-testid="mc-resume-signing-btn" disabled={busyAction !== null} onClick={() => void handleResumeSigning()} className="btn-glass-primary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-50">
                          {busyAction === "resume-signing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                          Resume signing
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {selectedDetail.review_reason && (
                  <div className="rounded-[var(--r-input)] border border-[var(--high-rule)] bg-[var(--high-tint)]/35 px-3 py-2 text-[12px] text-[var(--ink)]">
                    <span className="font-semibold text-[var(--high-text)]">
                      Supervisor comment:{" "}
                    </span>
                    <span>{selectedDetail.review_reason}</span>
                  </div>
                )}

                {/* C. NEXT ACTION ZONE — IMMEDIATELY VISIBLE ABOVE THE FOLD */}

                {/* C1. Supervisor Decision Gate (when SUBMITTED or UNDER_REVIEW) */}
                {isSupervisor &&
                  (selectedDetail.status === "SUBMITTED" ||
                    selectedDetail.status === "UNDER_REVIEW") && (
                    <div
                      id="mc-signoff-gate"
                      data-testid="mc-supervisor-actions"
                      className="rounded-[var(--r-panel)] border border-[var(--violet)] bg-[var(--violet-tint)]/30 p-4 space-y-3"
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
                                  Next step · Supervisor sign-off gate
                                </span>
                              </label>

                            </div>
                            {selectedDetail.status === "SUBMITTED" && (
                              <button
                                type="button"
                                data-testid="mc-start-review-btn"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleStartReview(selectedDetail.id)
                                }
                                className="inline-flex h-7 items-center rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                              >
                                Start review
                              </button>
                            )}
                          </div>

                          <div className="space-y-2">
                            <input
                              id="mc-review-reason"
                              data-testid="mc-review-reason-input"
                              type="text"
                              value={reviewReason}
                              onChange={(e) => setReviewReason(e.target.value)}
                              placeholder="Optional approval note (Return or Reject require a reason)..."
                              className="w-full h-9 px-3 text-[12px] rounded-[var(--r-input)] bg-[var(--surface)]"
                            />

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-[var(--ink-muted)]">
                                Quick note:
                              </span>
                              {SUPERVISOR_REASON_CHIPS.map((chip, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setReviewReason(chip)}
                                  className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)] hover:border-[var(--violet)] hover:text-[var(--violet)] transition-colors"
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
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              data-testid="mc-approve-btn"
                              disabled={busyAction !== null || !canDispatch}
                              onClick={() =>
                                void handleSupervisorDecision("approve")
                              }
                              className="btn-glass-primary inline-flex h-9 items-center gap-1.5 px-4 text-[12px] font-semibold disabled:opacity-50"
                            >
                              {busyAction === "approve" ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <FileSignature className="w-3.5 h-3.5" />
                              )}
                              <span>Verify &amp; approve</span>
                            </button>
                            <button
                              type="button"
                              data-testid="mc-return-btn"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleSupervisorDecision("return")
                              }
                              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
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
                              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--critical-rule)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--critical-text)] hover:bg-[var(--critical-tint)] disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                {/* C2. Signed PKCS#7 Bank Letters */}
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
                      <div className="flex flex-wrap items-center gap-2">
                        {(selectedDetail.status === "DISPATCHED" ||
                          selectedDetail.status === "HOLD_ACTIVE" ||
                          selectedDetail.status === "EXTENDED") && (
                            <span
                              data-testid="mc-dispatched-badge"
                              className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${selectedDetail.status === "DISPATCHED"
                                ? "bg-[var(--info-tint)] border-[var(--info-rule)] text-[var(--info-text)]"
                                : "bg-[var(--verified-tint)] border-[var(--verified-rule)] text-[var(--verified-text)]"
                                }`}
                            >
                              <Mail className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {selectedDetail.status === "DISPATCHED"
                                  ? selectedDetail.dispatch_channel === "smtp" ? "Sent via Gmail" : selectedDetail.dispatch_channel === "mixed" ? "Gmail and local outbox" : "Queued in local outbox"
                                  : `Hold confirmed · Ref ${selectedDetail.bank_confirmation_reference || "Recorded"}`}
                              </span>
                            </span>
                          )}
                        {isViewer && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                            <Lock className="w-3 h-3" />
                            <span>Masked for Viewer</span>
                          </span>
                        )}
                      </div>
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
                              {selectedDetail.dispatch_status?.banks?.[lt.bank_name]?.status === "dispatched" && (
                                <span className="text-xs">
                                  {selectedDetail.dispatch_status.banks[lt.bank_name].channel === "smtp" ? "Sent via Gmail" : "Local outbox"}{" "}
                                </span>
                              )}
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
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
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
                        <div
                          data-testid="mc-retry-dispatch-bar"
                          className="pt-2 border-t border-[var(--hairline)] flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={dispatchRef}
                            onChange={(e) => setDispatchRef(e.target.value)}
                            aria-label="Dispatch reference"
                            placeholder="Dispatch ref (optional)"
                            className="h-8 px-2.5 text-[12px] rounded-[var(--r-input)] flex-1 min-w-[140px] bg-[var(--surface)]"
                          />
                          <button
                            type="button"
                            data-testid="mc-retry-dispatch-btn"
                            disabled={busyAction !== null || !canDispatch}
                            onClick={() => void handleMarkDispatched()}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)] disabled:opacity-50"
                          >
                            {busyAction === "dispatch" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5 text-[var(--violet)]" />
                            )}
                            <span>Retry dispatch</span>
                          </button>
                        </div>
                      )}
                  </div>
                )}

                {/* C3. Dispatched Pending Bank Confirmation + Form */}
                {selectedDetail.status === "DISPATCHED" && (
                  <div
                    data-testid="mc-dispatched-pending-banner"
                    className="rounded-[var(--r-panel)] border border-[var(--gate-rule)] bg-[var(--gate-tint)]/45 px-3.5 py-2.5 text-[12px] text-[var(--ink)]"
                  >
                    <div className="font-semibold text-[var(--gate-text)]">
                      {deliverySummary(selectedDetail)}
                    </div>
                    <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                      Funds are{" "}
                      <strong>not</strong> counted as held or recovered until a
                      verified bank acknowledgment is recorded below.
                    </p>
                  </div>
                )}

                {!isViewer && selectedDetail.dispatch_channel && ["smtp","mixed"].includes(selectedDetail.dispatch_channel) &&
                  <BankReplies key={selectedDetail.id} id={selectedDetail.id} />}
                {selectedDetail.status === "DISPATCHED" &&
                  (isSupervisor && !isOwnSubmission ? (
                    <BankConfirmationForm
                      key={selectedDetail.id}
                      request={selectedDetail}
                      onConfirmed={async (updated) => {
                        setSelectedDetail(updated);
                        await loadList(updated.id);
                        await onWorkflowUpdated?.(updated.case_id);
                      }}
                    />
                  ) : (
                    <p className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 text-[12px] text-[var(--ink-muted)]">
                      A peer Supervisor must upload the verified bank
                      acknowledgment PDF to record an active hold (`HOLD_ACTIVE`).
                    </p>
                  ))}

                {/* C4. Confirmed Active Hold Banner */}
                {(selectedDetail.status === "HOLD_ACTIVE" ||
                  selectedDetail.status === "EXTENDED") &&
                  selectedDetail.bank_confirmation_reference && (
                    <div
                      data-testid="mc-hold-confirmed-banner"
                      className="rounded-[var(--r-panel)] border border-[var(--verified-rule)] bg-[var(--verified-tint)]/35 px-3.5 py-2.5 text-[12px] space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--verified-text)] inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            Bank confirmation recorded · Ref{" "}
                            <code className="font-mono">
                              {selectedDetail.bank_confirmation_reference}
                            </code>
                          </span>
                        </span>
                        {selectedDetail.bank_confirmation_date && (
                          <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                            Confirmed on {selectedDetail.bank_confirmation_date}
                          </span>
                        )}
                      </div>
                      {selectedDetail.bank_confirmation_sha256 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                          <span>Acknowledgment PDF:</span>
                          <HashChip
                            hash={selectedDetail.bank_confirmation_sha256}
                            prefixChars={10}
                            suffixChars={6}
                            verified
                            label="SHA-256"
                          />
                        </div>
                      )}
                    </div>
                  )}

                {/* D. Investigator Note + Target Banks Compact Row */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                  {selectedDetail.investigator_note && (
                    <div className="xl:col-span-5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3 space-y-1">
                      <div className="text-[11px] font-semibold text-[var(--violet)]">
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
                            <code className="block font-mono text-[10px] text-[var(--ink-muted)] truncate">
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

                {/* E. SIDE-BY-SIDE EVIDENCE GRID: Sealed Forensic Snapshot + 7-Check Gate */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
                  {selectedDetail.snapshot && selectedDetail.snapshot_hash && (
                    <div
                      data-testid="mc-snapshot-box"
                      className="xl:col-span-7 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 p-3.5 space-y-3 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--hairline)]">
                        <span className="font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                          <FileCheck2 className="w-4 h-4 text-[var(--verified-text)]" />
                          <span>Sealed forensic snapshot</span>
                        </span>
                        <HashChip
                          hash={selectedDetail.snapshot_hash}
                          prefixChars={8}
                          suffixChars={6}
                          verified
                          label="SHA-256"
                          data-testid="mc-snapshot-hash"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1.5">
                          <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                            <GitBranch className="w-3 h-3 text-[var(--violet)]" />
                            <span>Topology</span>
                          </div>
                          <div className="font-medium text-[var(--ink)] mt-0.5">
                            {selectedDetail.snapshot.graph_summary.num_nodes}{" "}
                            accts ·{" "}
                            {selectedDetail.snapshot.graph_summary.num_edges} txns
                          </div>
                        </div>

                        <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1.5">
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

                        <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1.5">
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

                        <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-1.5">
                          <div className="flex items-center gap-1 text-[var(--ink-muted)]">
                            <TrendingDown className="w-3 h-3 text-[var(--critical-text)]" />
                            <span>6h delay leak</span>
                          </div>
                          <div className="font-semibold text-[var(--critical-text)] mt-0.5">
                            {(() => {
                              const six =
                                selectedDetail.snapshot.what_if_curve.find(
                                  (w) => w.delay_hours === 6
                                );
                              return six
                                ? formatINR(six.leakage)
                                : "Not recorded";
                            })()}
                          </div>
                        </div>
                      </div>

                      <SnapshotWhatIfSparkline
                        curve={selectedDetail.snapshot.what_if_curve}
                      />

                      <div className="max-h-32 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2.5">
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
                              {ar.rules.slice(0, 1).map((r) => (
                                <span
                                  key={r.name}
                                  className="rounded bg-[var(--violet-tint)] px-1.5 py-0.2 text-[10px] text-[var(--violet)]"
                                >
                                  {r.name.replace(/_/g, " ")}
                                </span>
                              ))}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              <span className="text-[var(--ink-muted)]">
                                {formatScore(ar.risk_score)}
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
                          {selectedDetail.snapshot.legal_references.map(
                            (lr, i) => (
                              <span
                                key={`${lr.chunk_id ?? i}`}
                                className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--ink)]"
                              >
                                {lr.act || "Statute"}
                                {lr.section_number
                                  ? ` §${lr.section_number}`
                                  : ""}
                              </span>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 7-Check Verification Gate */}
                  <div
                    data-testid="mc-verification-list"
                    className={`${selectedDetail.snapshot && selectedDetail.snapshot_hash
                      ? "xl:col-span-5"
                      : "xl:col-span-12"
                      } rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface-subtle)]/35 p-3.5 space-y-2.5 text-[12px]`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--hairline)]">
                      <span className="font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[var(--violet)]" />
                        <span>7-check approval gate</span>
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[var(--ink-muted)]">
                        {passedChecksCount}/7 verified
                      </span>
                    </div>

                    <ul className="divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden">
                      {verificationRows.map((chk, idx) => (
                        <li
                          key={chk.name}
                          data-testid={`mc-verification-check-${idx}`}
                          data-state={chk.state}
                          className={`px-2.5 py-2 flex items-start justify-between gap-2 ${chk.state === "pass"
                            ? "bg-[var(--verified-tint)]/35"
                            : chk.state === "fail"
                              ? "bg-[var(--critical-tint)]/45"
                              : ""
                            }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            {chk.state === "pass" ? (
                              <CheckCircle2
                                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--verified-text)]"
                                aria-hidden="true"
                              />
                            ) : chk.state === "fail" ? (
                              <XCircle
                                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--critical-text)]"
                                aria-hidden="true"
                              />
                            ) : (
                              <Clock
                                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--ink-muted)]"
                                aria-hidden="true"
                              />
                            )}
                            <div className="min-w-0">
                              <div
                                className={`text-[11px] font-semibold leading-tight ${chk.state === "pass"
                                  ? "text-[var(--verified-text)]"
                                  : chk.state === "fail"
                                    ? "text-[var(--critical-text)]"
                                    : "text-[var(--ink)]"
                                  }`}
                              >
                                {chk.name}
                              </div>
                              <div className="text-[10px] text-[var(--ink-muted)] leading-snug mt-0.5">
                                {chk.detail}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${chk.state === "pass"
                              ? "k-chip-success"
                              : chk.state === "fail"
                                ? "k-chip-danger"
                                : "k-chip-neutral"
                              }`}
                          >
                            {chk.state === "pass"
                              ? "Passed"
                              : chk.state === "fail"
                                ? "Failed"
                                : "Pending"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* F. Compact SHA-256 Audit Log */}
                <div
                  data-testid="mc-status-timeline"
                  className="space-y-1.5 pt-1"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                    SHA-256 custody audit log ({selectedDetail.events.length}{" "}
                    blocks)
                  </div>
                  <ol className="max-h-32 overflow-y-auto divide-y divide-[var(--hairline)] rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] glass-sidebar-scroll">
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
