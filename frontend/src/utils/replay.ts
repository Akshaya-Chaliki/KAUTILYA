import type { ReplayStep } from "../api/types";

export type ReplaySpeed = 0.5 | 1 | 2;

export interface ReplayState {
  currentStep: number; // 1-based index into steps when totalSteps > 0
  isPlaying: boolean;
  speed: ReplaySpeed;
}

export const REPLAY_SPEEDS: readonly ReplaySpeed[] = [0.5, 1, 2];

export function createInitialReplayState(totalSteps: number): ReplayState {
  return {
    currentStep: totalSteps > 0 ? totalSteps : 0,
    isPlaying: false,
    speed: 1,
  };
}

export function clampStep(step: number, totalSteps: number): number {
  if (totalSteps <= 0) {
    return 0;
  }
  return Math.max(1, Math.min(totalSteps, Math.trunc(step)));
}

export function advanceReplayStep(
  state: ReplayState,
  totalSteps: number
): ReplayState {
  if (totalSteps <= 0) {
    return { ...state, currentStep: 0, isPlaying: false };
  }
  if (state.currentStep >= totalSteps) {
    return { ...state, isPlaying: false };
  }
  const next = state.currentStep + 1;
  return {
    ...state,
    currentStep: next,
    isPlaying: next < totalSteps ? state.isPlaying : false,
  };
}

export function stepBackward(
  state: ReplayState,
  totalSteps: number
): ReplayState {
  if (totalSteps <= 0) {
    return { ...state, currentStep: 0, isPlaying: false };
  }
  return {
    ...state,
    currentStep: clampStep(state.currentStep - 1, totalSteps),
    isPlaying: false,
  };
}

export function togglePlay(
  state: ReplayState,
  totalSteps: number
): ReplayState {
  if (totalSteps <= 0) {
    return { ...state, isPlaying: false };
  }
  // Restart from step 1 if user hits Play at the very end
  if (!state.isPlaying && state.currentStep >= totalSteps) {
    return { ...state, currentStep: 1, isPlaying: true };
  }
  return { ...state, isPlaying: !state.isPlaying };
}

export function getReplayIntervalMs(speed: ReplaySpeed): number {
  const baseMs = 1000;
  return Math.round(baseMs / speed);
}

export function getVisibleSteps(
  steps: ReplayStep[],
  currentStep: number
): ReplayStep[] {
  if (currentStep <= 0 || steps.length === 0) {
    return [];
  }
  return steps.slice(0, clampStep(currentStep, steps.length));
}
