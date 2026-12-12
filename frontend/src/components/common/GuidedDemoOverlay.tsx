import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { ScreenTab } from "../../hooks/useCaseData";
import { formatINR, formatSharePercent } from "../../utils/format";
import { Logo } from "./Logo";

export interface GuidedStep {
  step: number;
  title: string;
  tab: ScreenTab;
  durationSec: number;
  narration: string;
  highlight: string;
}

function buildGuidedSteps(
  totalRecoverable?: number | null,
  recoveryShare?: number | null,
  topCollector?: string | null
): GuidedStep[] {
  const freezeSummary =
    totalRecoverable != null && recoveryShare != null
      ? `Golden-Hour prioritization ranks suspected accounts to trap ${formatINR(totalRecoverable)} (${formatSharePercent(recoveryShare)} recovery share) before off-ramp dissipation.`
      : "Golden-Hour prioritization ranks suspected accounts by priority to freeze remaining balances before off-ramp dissipation.";
  const collectorLabel = topCollector || "the primary collector";
  return [
    {
      step: 1,
      title: "1. Ingest & Detect Mules",
      tab: "ingest",
      durationSec: 7,
      narration:
        "Kautilya ingests bank CSVs, pdfplumber PDFs, and English complaints using strict integer rupee math—flagging suspicious accounts with zero cloud calls.",
      highlight: "Open the Canonical Demo or import custom ledgers in 1 click.",
    },
    {
      step: 2,
      title: "2. Trace the Suspected Collector Hub",
      tab: "graph",
      durationSec: 8,
      narration: `The directional Money-Flow Graph isolates the central suspected collector node ${collectorLabel} receiving layered proceeds from intermediary accounts.`,
      highlight: "Click any node to inspect logistic contribution risk attribution and statutory citations.",
    },
    {
      step: 3,
      title: "3. Execute Golden-Hour Freeze",
      tab: "freeze",
      durationSec: 8,
      narration: freezeSummary,
      highlight: "Only Supervisor clearance can sign off and unlock freeze execution.",
    },
    {
      step: 4,
      title: "4. Verify Cryptographic Audit",
      tab: "evidence",
      durationSec: 7,
      narration:
        "Every pipeline step, freeze decision, and court-ready evidence packet is sealed in an offline SHA-256 hash chain and verifiable Merkle root QR.",
      highlight: "Zero hallucinated numbers. Tamper-evident custody ready for FIU/LEA filing.",
    },
  ];
}

interface GuidedDemoOverlayProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: ScreenTab) => void;
  hasCaseLoaded: boolean;
  totalRecoverable?: number | null;
  recoveryShare?: number | null;
  topCollector?: string | null;
  onLoadDemo: () => Promise<void>;
}

export const GuidedDemoOverlay: React.FC<GuidedDemoOverlayProps> = ({
  open,
  onClose,
  onNavigateTab,
  hasCaseLoaded,
  totalRecoverable = null,
  recoveryShare = null,
  topCollector = null,
  onLoadDemo,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  const steps = useMemo(
    () => buildGuidedSteps(totalRecoverable, recoveryShare, topCollector),
    [totalRecoverable, recoveryShare, topCollector]
  );
  const current = steps[stepIdx];
  const speechSupported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined";

  useEffect(() => {
    if (!speechSupported) return;
    if (!open || !voiceEnabled) {
      window.speechSynthesis.cancel();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(
      `${current.title}. ${current.narration}`
    );
    utterance.rate = 1.03;
    window.speechSynthesis.speak(utterance);
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [open, voiceEnabled, stepIdx, current.title, current.narration, speechSupported]);

  useEffect(() => {
    if (!open) return;
    if (!hasCaseLoaded) {
      void onLoadDemo();
    }
  }, [open, hasCaseLoaded, onLoadDemo]);

  useEffect(() => {
    if (!open) return;
    if (hasCaseLoaded || current.tab === "ingest") {
      onNavigateTab(current.tab);
    }
  }, [open, stepIdx, current.tab, hasCaseLoaded, onNavigateTab]);

  useEffect(() => {
    if (!open || !autoPlay) return;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        if (prev + 1 >= current.durationSec) {
          if (stepIdx < steps.length - 1) {
            setStepIdx((s) => s + 1);
            return 0;
          }
          setAutoPlay(false);
          return current.durationSec;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, autoPlay, stepIdx, current.durationSec]);

  if (!open) return null;

  const progressPct = Math.round((elapsed / current.durationSec) * 100);

  return (
    <div
      data-testid="guided-demo-overlay"
      role="dialog"
      aria-label="30-second Guided Demo Walkthrough"
      className="fixed bottom-4 sm:bottom-6 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-md k-glass-3 k-modal-enter !border-[var(--border-control)] p-5 sm:p-6 space-y-4 transition-all duration-150"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--link)]">
          <Logo variant="mark" size="xs" />
          <span>Guided 30-Second Demo ({stepIdx + 1} / 4)</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="guided-voice-toggle"
            disabled={!speechSupported}
            onClick={() => setVoiceEnabled((v) => !v)}
            aria-label={voiceEnabled ? "Mute voice narration" : "Enable voice narration"}
            title={
              speechSupported
                ? voiceEnabled
                  ? "Mute offline voice narration"
                  : "Enable offline voice narration"
                : "Speech synthesis unavailable in this browser"
            }
            className={`p-1.5 rounded-lg transition-colors ${
              voiceEnabled
                ? "bg-[var(--selected)] text-[var(--link)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text)]"
            } disabled:opacity-40`}
          >
            {voiceEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Guided Demo"
            className="text-[var(--text-secondary)] hover:text-[var(--text)] p-1 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-base font-bold text-[var(--text)]">{current.title}</h3>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {current.narration}
        </p>
        <p className="text-xs text-[var(--link)] font-medium pt-1">
          {current.highlight}
        </p>
      </div>

      {/* Step progress bar */}
      <div className="space-y-1.5">
        <div className="h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
          <div
            className="h-full bg-[var(--primary)] transition-all duration-300"
            style={{ width: `${Math.min(100, progressPct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span>
            Step {stepIdx + 1} of {steps.length}
          </span>
          <span className="font-mono">
            {elapsed}s / {current.durationSec}s
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => {
              setStepIdx((s) => Math.max(0, s - 1));
              setElapsed(0);
            }}
            className="k-btn-secondary !h-9 !px-3 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoPlay((p) => !p)}
            className="k-btn-secondary !h-9 !px-3"
          >
            {autoPlay ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Play</span>
              </>
            )}
          </button>
        </div>

        {stepIdx < steps.length - 1 ? (
          <button
            type="button"
            onClick={() => {
              setStepIdx((s) => s + 1);
              setElapsed(0);
            }}
            className="k-btn-primary !h-9 !px-4"
          >
            <span>Next Step</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="k-btn-primary !h-9 !px-4"
          >
            <span>Finish Tour</span>
          </button>
        )}
      </div>
    </div>
  );
};
