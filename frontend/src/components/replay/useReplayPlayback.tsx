import { useCallback, useEffect, useState } from "react";
import {
    advanceReplayStep,
    clampStep,
    createInitialReplayState,
    getReplayIntervalMs,
    stepBackward,
    togglePlay,
    type ReplaySpeed,
    type ReplayState,
} from "../../utils/replay";

/** Playback state shared by Fund-trail replay and Network timeline. */
export function useReplayPlayback(
    caseId: string,
    totalSteps: number,
    startAt: "first" | "last" = "first"
) {
    const initialState = useCallback((): ReplayState => {
        const base = createInitialReplayState(totalSteps);
        return startAt === "last" ? { ...base, currentStep: totalSteps } : base;
    }, [totalSteps, startAt]);

    const [state, setState] = useState<ReplayState>(initialState);

    useEffect(() => {
        setState(initialState());
    }, [caseId, initialState]);

    useEffect(() => {
        if (!state.isPlaying) return;
        const id = window.setInterval(() => {
            setState((s) => advanceReplayStep(s, totalSteps));
        }, getReplayIntervalMs(state.speed));
        return () => window.clearInterval(id);
    }, [state.isPlaying, state.speed, totalSteps]);

    const toggle = useCallback(() => {
        setState((s) => {
            // Pressing play on the last step starts again from the beginning.
            const atEnd = !s.isPlaying && s.currentStep >= totalSteps;
            return togglePlay(atEnd ? { ...s, currentStep: 1 } : s, totalSteps);
        });
    }, [totalSteps]);

    const seek = useCallback(
        (step: number) => {
            setState((s) => ({
                ...s,
                isPlaying: false,
                currentStep: clampStep(step, totalSteps),
            }));
        },
        [totalSteps]
    );

    const previous = useCallback(() => {
        setState((s) => stepBackward(s, totalSteps));
    }, [totalSteps]);

    const next = useCallback(() => {
        setState((s) => ({
            ...s,
            isPlaying: false,
            currentStep: clampStep(s.currentStep + 1, totalSteps),
        }));
    }, [totalSteps]);

    const reset = useCallback(() => {
        seek(totalSteps > 0 ? 1 : 0);
    }, [seek, totalSteps]);

    const setSpeed = useCallback((speed: ReplaySpeed) => {
        setState((s) => ({ ...s, speed }));
    }, []);

    return { ...state, totalSteps, toggle, seek, previous, next, reset, setSpeed };
}

export type ReplayPlayback = ReturnType<typeof useReplayPlayback>;