import React, { useEffect, useRef } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { REPLAY_SPEEDS } from "../../utils/replay";
import type { ReplayPlayback } from "./useReplayPlayback";

interface TransportBarProps {
    playback: ReplayPlayback;
    /** Formatted incident time of the current step. */
    clock: string;
    sliderLabel: string;
    counter: React.ReactNode;
    counterTestId: string;
}

// Elements that already use Space or arrow keys for something else.
const OWNS_KEYS =
    'button, a, textarea, select, input:not([type="range"]), [contenteditable="true"], [role="dialog"], [role="menu"], [role="tab"], [role="listbox"]';

const ICON_BUTTON = "k-btn-secondary !w-8 !px-0";

export const TransportBar: React.FC<TransportBarProps> = ({
    playback,
    clock,
    sliderLabel,
    counter,
    counterTestId,
}) => {
    const {
        currentStep,
        totalSteps,
        isPlaying,
        speed,
        toggle,
        seek,
        previous,
        next,
        reset,
        setSpeed,
    } = playback;
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            if (!rootRef.current?.getClientRects().length) return; // page hidden
            const target = e.target instanceof Element ? e.target : null;
            if (target?.closest(OWNS_KEYS)) return;
            const onSlider = target?.matches('input[type="range"]') ?? false;

            if (e.code === "Space") {
                e.preventDefault();
                if (!e.repeat) toggle();
            } else if (!onSlider && e.key === "ArrowLeft") {
                e.preventDefault();
                previous();
            } else if (!onSlider && e.key === "ArrowRight") {
                e.preventDefault();
                next();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [toggle, previous, next]);

    return (
        <div
            ref={rootRef}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        >
            <div className="min-w-[210px]">
                <div className="text-[11px] leading-4 text-[var(--text-secondary)]">
                    Incident time
                </div>
                <div className="text-[20px] font-semibold leading-6 tabular-nums text-[var(--text)] whitespace-nowrap">
                    {clock}
                </div>
            </div>

            <div className="flex items-center gap-1">
                <button
                    type="button"
                    onClick={reset}
                    aria-label="Reset replay to step 1"
                    title="Back to step 1"
                    className={ICON_BUTTON}
                >
                    <RotateCcw className="h-4 w-4" aria-hidden />
                </button>
                <button
                    type="button"
                    onClick={previous}
                    aria-label="Previous step"
                    title="Previous step (Left arrow)"
                    disabled={currentStep <= 1}
                    className={ICON_BUTTON}
                >
                    <SkipBack className="h-4 w-4" aria-hidden />
                </button>
                <button
                    type="button"
                    onClick={toggle}
                    aria-label={isPlaying ? "Pause replay" : "Play replay"}
                    title="Play or pause (Space)"
                    disabled={totalSteps === 0}
                    className="k-btn-primary !w-[88px]"
                >
                    {isPlaying ? (
                        <Pause className="h-4 w-4" aria-hidden />
                    ) : (
                        <Play className="h-4 w-4" aria-hidden />
                    )}
                    <span>{isPlaying ? "Pause" : "Play"}</span>
                </button>
                <button
                    type="button"
                    onClick={next}
                    aria-label="Next step"
                    title="Next step (Right arrow)"
                    disabled={currentStep >= totalSteps}
                    className={ICON_BUTTON}
                >
                    <SkipForward className="h-4 w-4" aria-hidden />
                </button>
            </div>

            <div className="flex min-w-[220px] flex-1 items-center gap-3">
                <input
                    type="range"
                    aria-label={sliderLabel}
                    aria-valuetext={`Step ${currentStep} of ${totalSteps}, ${clock}`}
                    min={totalSteps > 0 ? 1 : 0}
                    max={totalSteps}
                    value={currentStep}
                    onChange={(e) => seek(Number(e.target.value))}
                    className="kautilya-slider flex-1"
                />
                <span
                    data-testid={counterTestId}
                    className="shrink-0 text-[12px] font-medium tabular-nums text-[var(--text)]"
                >
                    {counter}
                </span>
            </div>

            <div
                role="group"
                aria-label="Replay speed"
                className="flex overflow-hidden rounded border border-[var(--border)]"
            >
                {REPLAY_SPEEDS.map((option) => (
                    <button
                        key={option}
                        type="button"
                        onClick={() => setSpeed(option)}
                        aria-pressed={speed === option}
                        className={`h-8 px-2.5 text-[12px] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${speed === option
                            ? "bg-[var(--selected)] font-semibold text-[var(--link)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                            }`}
                    >
                        {option}x
                    </button>
                ))}
            </div>
        </div>
    );
};