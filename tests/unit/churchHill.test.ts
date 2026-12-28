import { describe, expect, it } from "vitest";
import { CHURCH_HILL, churchHillLift } from "../../src/game/churchHill";

describe("Kirchhügel St. Antonius", () => {
  it("hebt den Kirchplatz um etwa 2,5 m an", () => {
    expect(churchHillLift(CHURCH_HILL.x, CHURCH_HILL.z, 20)).toBeCloseTo(2.5, 5);
  });

  it("lässt die angrenzende Straße auf DGM1-Höhe", () => {
    expect(churchHillLift(-110, 2, 0)).toBe(0);
  });

  it("läuft außerhalb des Hügels auf null aus", () => {
    expect(churchHillLift(CHURCH_HILL.x, CHURCH_HILL.z - CHURCH_HILL.outerR - 1, 20)).toBe(0);
  });

  it("steigt zwischen Straße und Platz weich an", () => {
    const mid = churchHillLift(CHURCH_HILL.x, CHURCH_HILL.z, 4);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(2.2);
  });
});
