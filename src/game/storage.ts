import { MUTE_STORAGE_KEY, SCORE_STORAGE_KEY, STORAGE_KEY } from "./constants";
import { createScoreState, type ScoreState } from "./score";

export interface CheckpointSave {
  collected: string[];
}

export function loadCollected(storage: Pick<Storage, "getItem"> | null = globalThis.localStorage): Set<string> {
  if (!storage) {
    return new Set();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return new Set();
    }
    const parsed = JSON.parse(raw) as CheckpointSave;
    if (!Array.isArray(parsed.collected)) {
      return new Set();
    }
    return new Set(parsed.collected.filter((id) => typeof id === "string"));
  } catch {
    return new Set();
  }
}

export function saveCollected(
  collected: Iterable<string>,
  storage: Pick<Storage, "setItem"> | null = globalThis.localStorage,
): void {
  if (!storage) {
    return;
  }
  const payload: CheckpointSave = { collected: [...collected] };
  storage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function resetCollected(storage: Pick<Storage, "removeItem"> | null = globalThis.localStorage): void {
  storage?.removeItem(STORAGE_KEY);
}

export function loadMuted(storage: Pick<Storage, "getItem"> | null = globalThis.localStorage): boolean {
  return storage?.getItem(MUTE_STORAGE_KEY) === "1";
}

export function saveMuted(muted: boolean, storage: Pick<Storage, "setItem"> | null = globalThis.localStorage): void {
  storage?.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
}

export function loadScore(storage: Pick<Storage, "getItem"> | null = globalThis.localStorage): ScoreState {
  if (!storage) {
    return createScoreState();
  }
  try {
    const raw = storage.getItem(SCORE_STORAGE_KEY);
    if (!raw) {
      return createScoreState();
    }
    const parsed = JSON.parse(raw) as Partial<ScoreState>;
    return {
      points: typeof parsed.points === "number" ? parsed.points : 0,
      combo: typeof parsed.combo === "number" ? parsed.combo : 0,
      lastCollectMs: typeof parsed.lastCollectMs === "number" ? parsed.lastCollectMs : 0,
    };
  } catch {
    return createScoreState();
  }
}

export function saveScore(score: ScoreState, storage: Pick<Storage, "setItem"> | null = globalThis.localStorage): void {
  storage?.setItem(SCORE_STORAGE_KEY, JSON.stringify(score));
}

export function resetScore(storage: Pick<Storage, "removeItem"> | null = globalThis.localStorage): void {
  storage?.removeItem(SCORE_STORAGE_KEY);
}
