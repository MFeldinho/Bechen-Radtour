import { describe, expect, it } from "vitest";
import { frameStats, perfHoldSecond, perfOverlayWanted, perfRideBlocksSave } from "../../src/game/perfRide";

describe("Handy-Messung", () => {
  it("zeigt die Anzeige nur mit perf=1", () => {
    expect(perfOverlayWanted("")).toBe(false);
    expect(perfOverlayWanted("?qa=1")).toBe(false);
    expect(perfOverlayWanted("?perf=1")).toBe(true);
  });

  it("mittelt die fps als Bildzahl durch Gesamtzeit und lässt die erste Sekunde weg", () => {
    const frames = [
      { t: 0.2, dt: 0.2 },
      { t: 0.9, dt: 0.7 },
      { t: 1.2, dt: 0.05 },
      { t: 1.4, dt: 0.2 },
      { t: 2.4, dt: 1 },
    ];
    const stats = frameStats(frames);
    expect(stats.avgFps).toBeCloseTo(3 / 1.25, 5);
    expect(stats.slowFps).toBeLessThan(stats.avgFps);
  });

  it("hält die Messfahrt an der festen Sekunde an", () => {
    expect(perfHoldSecond("?perf=1")).toBeNull();
    expect(perfHoldSecond("?perf=1&t=10")).toBe(10);
  });

  it("sperrt Speichern während der Messfahrt", () => {
    expect(perfRideBlocksSave("?perf=1")).toBe(true);
    expect(perfRideBlocksSave("")).toBe(false);
  });
});
