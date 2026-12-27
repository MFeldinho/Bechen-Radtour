import { MUTE_STORAGE_KEY, STORAGE_KEY } from "./constants";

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
