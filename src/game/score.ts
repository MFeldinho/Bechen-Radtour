export interface ScoreState {
  points: number;
  combo: number;
  lastCollectMs: number;
}

export function createScoreState(): ScoreState {
  return { points: 0, combo: 0, lastCollectMs: 0 };
}

export function applyCollect(state: ScoreState, basePoints: number, nowMs: number): { state: ScoreState; gained: number } {
  const combo = nowMs - state.lastCollectMs <= 8000 && state.lastCollectMs > 0 ? state.combo + 1 : 1;
  const gained = basePoints * combo;
  return {
    gained,
    state: {
      points: state.points + gained,
      combo,
      lastCollectMs: nowMs,
    },
  };
}

export function decayCombo(state: ScoreState, nowMs: number): ScoreState {
  if (state.combo > 0 && nowMs - state.lastCollectMs > 8000) {
    return { ...state, combo: 0 };
  }
  return state;
}
