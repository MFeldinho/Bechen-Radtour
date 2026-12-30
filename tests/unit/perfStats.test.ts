import { describe, expect, it } from "vitest";
import { frameStats, perfOverlayWanted, perfRideBlocksSave } from "../../src/game/perfRide";

describe("Handy-Messung", () => {
  it("zeigt die Anzeige nur mit perf=1", () => {
    expect(perfOverlayWanted("")).toBe(false);
    expect(perfOverlayWanted("?qa=1")).toBe(false);
    expect(perfOverlayWanted("?perf=1")).toBe(true);
  });

  it("mittelt die fps und die langsamsten 5 Prozent der Bilder", () => {
    const frames = Array.from({ length: 100 }, (_, i) => (i < 5 ? 0.05 : 1 / 60));
    const stats = frameStats(frames);
    expect(stats.avgFps).toBeGreaterThan(40);
    expect(stats.slowFps).toBeLessThan(25);
    expect(stats.slowFps).toBeGreaterThan(15);
  });

  it("sperrt Speichern während der Messfahrt", () => {
    expect(perfRideBlocksSave("?perf=1")).toBe(true);
    expect(perfRideBlocksSave("")).toBe(false);
  });
});
