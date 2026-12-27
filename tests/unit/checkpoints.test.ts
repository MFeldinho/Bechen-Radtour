import { describe, expect, it } from "vitest";
import { CHECKPOINTS, collectNearby } from "../../src/game/checkpoints";
import { loadCollected, resetCollected, saveCollected } from "../../src/game/storage";
import { STORAGE_KEY } from "../../src/game/constants";

describe("Checkpoints und Persistenz", () => {
  it("sammelt einen Boden-Checkpoint in Reichweite", () => {
    const collected = new Set<string>();
    const start = CHECKPOINTS[0];
    const gained = collectNearby(collected, start.lon, start.lat, 182, 180);
    expect(gained).toContain(start.id);
    expect(collected.has(start.id)).toBe(true);
  });

  it("sammelt denselben Checkpoint nicht zweimal", () => {
    const collected = new Set<string>([CHECKPOINTS[0].id]);
    const gained = collectNearby(collected, CHECKPOINTS[0].lon, CHECKPOINTS[0].lat, 182, 180);
    expect(gained).toHaveLength(0);
  });

  it("speichert und lädt den Fortschritt", () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
    };
    saveCollected(["cp-esel", "air-mitte"], storage);
    expect(loadCollected(storage)).toEqual(new Set(["cp-esel", "air-mitte"]));
    resetCollected(storage);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(loadCollected(storage).size).toBe(0);
  });
});
