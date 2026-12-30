import { describe, expect, it } from "vitest";
import {
  crownSitsOnTrunk,
  gardenTreeSize,
  treeCrownGeometry,
  treeModelSize,
  treeTrunkGeometry,
  trunkStandsOnGround,
} from "../../src/world/vegetation";

const MAIN_GARDEN = { height: 2.1379, width: 1.3551 };

describe("Vegetation", () => {
  it("setzt jede Krone auf einen Stamm und jeden Stamm auf den Boden, nah und fern", () => {
    for (const lod of ["nah", "fern"] as const) {
      for (const kind of ["leaf", "pine", "bush"] as const) {
        const trunk = treeTrunkGeometry(kind, lod);
        const crown = treeCrownGeometry(kind, lod);
        expect(trunkStandsOnGround(trunk), `${kind} ${lod} Stamm`).toBe(true);
        expect(crownSitsOnTrunk(crown, trunk), `${kind} ${lod} Krone`).toBe(true);
        crown.computeBoundingBox();
        trunk.computeBoundingBox();
        expect(crown.boundingBox!.min.y, `${kind} ${lod} Lücke`).toBeLessThanOrEqual(trunk.boundingBox!.max.y + 0.02);
        trunk.dispose();
        crown.dispose();
      }
    }
  });

  it("hält Gartenbäume in Höhe und Breite nahe am Stand auf main", () => {
    const size = gardenTreeSize(1);
    expect(Math.abs(size.height - MAIN_GARDEN.height) / MAIN_GARDEN.height).toBeLessThanOrEqual(0.15);
    expect(Math.abs(size.width - MAIN_GARDEN.width) / MAIN_GARDEN.width).toBeLessThanOrEqual(0.15);
  });

  it("hält Höhe und Breite zwischen naher und ferner Stufe innerhalb von 5 Prozent", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      const nah = treeModelSize(kind, "nah");
      const fern = treeModelSize(kind, "fern");
      expect(Math.abs(nah.height - fern.height) / nah.height, `${kind} Höhe`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(nah.width - fern.width) / nah.width, `${kind} Breite`).toBeLessThanOrEqual(0.05);
    }
  });
});
