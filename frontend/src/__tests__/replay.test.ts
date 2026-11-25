import { describe, expect, it } from "vitest";
import type { ReplayStep } from "../api/types";
import {
  advanceReplayStep,
  clampStep,
  createInitialReplayState,
  getReplayIntervalMs,
  getVisibleSteps,
  stepBackward,
  togglePlay,
  type ReplayState,
} from "../utils/replay";

const MOCK_STEPS: ReplayStep[] = [
  {
    step: 1,
    txn_id: "T01",
    from_account: "V1",
    to_account: "A1",
    amount: 800_000,
    timestamp: "2024-01-15T10:05:00",
    channel: "UPI",
    cumulative_balances: { V1: -800_000, A1: 800_000 },
    active_accounts: ["A1", "V1"],
  },
  {
    step: 2,
    txn_id: "T02",
    from_account: "V2",
    to_account: "A1",
    amount: 750_000,
    timestamp: "2024-01-15T10:05:00",
    channel: "UPI",
    cumulative_balances: { V1: -800_000, V2: -750_000, A1: 1_550_000 },
    active_accounts: ["A1", "V1", "V2"],
  },
  {
    step: 3,
    txn_id: "T06",
    from_account: "A1",
    to_account: "CO_X",
    amount: 1_000_000,
    timestamp: "2024-01-15T10:40:00",
    channel: "NEFT",
    cumulative_balances: {
      V1: -800_000,
      V2: -750_000,
      A1: 550_000,
      CO_X: 1_000_000,
    },
    active_accounts: ["A1", "CO_X", "V1", "V2"],
  },
];

describe("Fund-trail replay state machine", () => {
  it("initializes at full trace paused", () => {
    const state = createInitialReplayState(MOCK_STEPS.length);
    expect(state).toEqual({ currentStep: 3, isPlaying: false, speed: 1 });
  });

  it("restarts from step 1 when Play is pressed at end", () => {
    const state = createInitialReplayState(MOCK_STEPS.length);
    const playing = togglePlay(state, MOCK_STEPS.length);
    expect(playing.isPlaying).toBe(true);
    expect(playing.currentStep).toBe(1);
  });

  it("advances step-by-step and stops automatically at final step", () => {
    let state: ReplayState = { currentStep: 1, isPlaying: true, speed: 2 };
    state = advanceReplayStep(state, 3);
    expect(state.currentStep).toBe(2);
    expect(state.isPlaying).toBe(true);

    state = advanceReplayStep(state, 3);
    expect(state.currentStep).toBe(3);
    expect(state.isPlaying).toBe(false);
  });

  it("steps backward cleanly and clamps out-of-range steps", () => {
    const s = stepBackward({ currentStep: 2, isPlaying: true, speed: 1 }, 3);
    expect(s.currentStep).toBe(1);
    expect(s.isPlaying).toBe(false);
    expect(clampStep(99, 3)).toBe(3);
    expect(clampStep(-5, 3)).toBe(1);
    expect(clampStep(1, 0)).toBe(0);
  });

  it("computes correct visible edges and interval timing for 0.5x/1x/2x", () => {
    expect(getVisibleSteps(MOCK_STEPS, 2).map((s) => s.txn_id)).toEqual([
      "T01",
      "T02",
    ]);
    expect(getReplayIntervalMs(0.5)).toBe(2000);
    expect(getReplayIntervalMs(1)).toBe(1000);
    expect(getReplayIntervalMs(2)).toBe(500);
  });
});
