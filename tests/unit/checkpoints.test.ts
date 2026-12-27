import { describe, expect, it } from "vitest";
import { CHECKPOINTS, collectNearby } from "../../src/game/checkpoints";
import { POIS } from "../../src/game/pois";
import { loadCollected, loadMuted, resetCollected, saveCollected, saveMuted } from "../../src/game/storage";
import { MUTE_STORAGE_KEY, STORAGE_KEY } from "../../src/game/constants";
import { applyCollect, createScoreState } from "../../src/game/score";

describe("Checkpoints und Persistenz", () => {
  it("ordnet jeden Checkpoint exakt seinem Bechen-POI zu", () => {
    expect(CHECKPOINTS).toHaveLength(12);
    for (const poi of POIS) {
      const pair = CHECKPOINTS.filter((item) => item.poiId === poi.id);
      expect(pair).toHaveLength(2);
      for (const checkpoint of pair) {
        expect(checkpoint.lon).toBe(poi.lon);
        expect(checkpoint.lat).toBe(poi.lat);
      }
      expect(pair.some((item) => item.aerial)).toBe(true);
      expect(pair.some((item) => !item.aerial)).toBe(true);
    }
  });

  it("sammelt einen Boden-Checkpoint in Reichweite", () => {
    const collected = new Set<string>();
    const start = CHECKPOINTS[0];
    const gained = collectNearby(collected, start.lon, start.lat, 230.2, 228);
    expect(gained).toContain(start.id);
    expect(collected.has(start.id)).toBe(true);
  });

  it("sammelt denselben Checkpoint nicht zweimal", () => {
    const collected = new Set<string>([CHECKPOINTS[0].id]);
    const gained = collectNearby(collected, CHECKPOINTS[0].lon, CHECKPOINTS[0].lat, 230.2, 228);
    expect(gained).toHaveLength(0);
  });

  it("steigert Punkte über die Kombo", () => {
    let score = createScoreState();
    const first = applyCollect(score, 250, 1000);
    score = first.state;
    const second = applyCollect(score, 250, 2000);
    expect(first.gained).toBe(250);
    expect(second.gained).toBe(500);
    expect(second.state.combo).toBe(2);
  });

  it("speichert und lädt Fortschritt sowie Stummschaltung", () => {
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
    saveCollected(["cp-esel", "air-esel"], storage);
    expect(loadCollected(storage)).toEqual(new Set(["cp-esel", "air-esel"]));
    resetCollected(storage);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(loadCollected(storage).size).toBe(0);
    saveMuted(true, storage);
    expect(loadMuted(storage)).toBe(true);
    expect(storage.getItem(MUTE_STORAGE_KEY)).toBe("1");
  });
});
