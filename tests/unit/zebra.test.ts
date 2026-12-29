import { describe, expect, it } from "vitest";
import {
  roadTangent,
  inZebraEdgeClearZone,
  inZebraMarkingClearZone,
  zebraBars,
  zebraLongAxisParallel,
  zebraMeshLongAxis,
  ZEBRA_BAR_LENGTH_M,
  ZEBRA_BAR_WIDTH_M,
  ZEBRA_CROSSING,
} from "../../src/world/zebra";

describe("Zebrastreifen", () => {
  it("legt die lange Balkenseite parallel zur Straßentangente", () => {
    for (const yaw of [0, 0.31, 1.2, -2.4]) {
      const bars = zebraBars(8.2, 16.4, yaw, 3.6);
      expect(bars.length).toBeGreaterThanOrEqual(4);
      for (const bar of bars) {
        expect(zebraLongAxisParallel(bar, yaw)).toBe(true);
        const tangent = roadTangent(yaw);
        const along = Math.abs(bar.longX * tangent.x + bar.longZ * tangent.z);
        expect(along).toBeGreaterThan(0.98);
        const meshAxis = zebraMeshLongAxis(bar.yaw);
        const meshAlong = Math.abs(meshAxis.x * tangent.x + meshAxis.z * tangent.z);
        expect(meshAlong).toBeGreaterThan(0.98);
      }
    }
  });

  it("verteilt etwa 0,5 m breite, 3–4 m lange Balken über die Fahrbahnbreite", () => {
    const bars = zebraBars(0, 0, 0, 3.6);
    expect(ZEBRA_BAR_WIDTH_M).toBeCloseTo(0.5, 5);
    expect(ZEBRA_BAR_LENGTH_M).toBeGreaterThanOrEqual(3);
    expect(ZEBRA_BAR_LENGTH_M).toBeLessThanOrEqual(4);
    const xs = bars.map((bar) => bar.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i]! - xs[i - 1]!).toBeCloseTo(1, 5);
    }
    expect(xs[0]!).toBeGreaterThan(-3.6);
    expect(xs[xs.length - 1]!).toBeLessThan(3.6);
    expect(ZEBRA_BAR_LENGTH_M).toBeGreaterThan(ZEBRA_BAR_WIDTH_M * 4);
  });

  it("hält Leitlinien aus dem Zebrastreifen heraus", () => {
    expect(inZebraMarkingClearZone(ZEBRA_CROSSING.x, ZEBRA_CROSSING.z)).toBe(true);
    expect(inZebraMarkingClearZone(ZEBRA_CROSSING.x + 10, ZEBRA_CROSSING.z)).toBe(true);
    expect(inZebraMarkingClearZone(ZEBRA_CROSSING.x + 13, ZEBRA_CROSSING.z)).toBe(false);
    expect(inZebraEdgeClearZone(ZEBRA_CROSSING.x, ZEBRA_CROSSING.z)).toBe(true);
    expect(inZebraEdgeClearZone(ZEBRA_CROSSING.x + 7, ZEBRA_CROSSING.z)).toBe(false);
  });
});
