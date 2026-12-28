import { describe, expect, it } from "vitest";
import { CHURCH_HILL, churchHillLift } from "../../src/game/churchHill";
import { CHURCH_STREET, CHURCH_WALL_OFFSET_M, churchWallPolyline } from "../../src/world/landmarks";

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

  it("setzt die Stützmauer hangseitig hinter Gehweg und Fahrbahn", () => {
    const wall = churchWallPolyline();
    expect(wall.length).toBe(CHURCH_STREET.length);
    for (let i = 0; i < wall.length; i++) {
      const street = CHURCH_STREET[i]!;
      const point = wall[i]!;
      const dist = Math.hypot(point[0] - street[0], point[1] - street[1]);
      expect(dist).toBeGreaterThan(5.4);
      expect(dist).toBeCloseTo(CHURCH_WALL_OFFSET_M, 1);
      expect(point[1]).toBeLessThan(street[1] - 4.2);
    }
  });
});
