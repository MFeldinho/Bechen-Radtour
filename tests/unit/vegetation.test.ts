import { beforeAll, describe, expect, it } from "vitest";
import {
  crownSitsOnTrunk,
  gardenTreeSize,
  treeCrownGeometry,
  treeModelGeometry,
  treeModelSize,
  treeTrunkGeometry,
  trunkStandsOnGround,
} from "../../src/world/vegetation";
import { loadTreeFixtures } from "./treeFixtures";

beforeAll(async () => {
  await loadTreeFixtures();
});

function triangleCount(kind: "leaf" | "pine" | "bush", lod: "nah" | "fern"): number {
  const geometry = treeModelGeometry(kind, lod);
  const count = geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3;
  geometry.dispose();
  return count;
}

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

  it("hält Gartenbäume in der Höhe nahe am Stand auf main", () => {
    const size = gardenTreeSize(1);
    expect(Math.abs(size.height - MAIN_GARDEN.height) / MAIN_GARDEN.height).toBeLessThanOrEqual(0.15);
  });

  it("gibt der fernen Stufe deutlich weniger Dreiecke", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      const nah = triangleCount(kind, "nah");
      const fern = triangleCount(kind, "fern");
      expect(fern, `${kind} fern`).toBeLessThanOrEqual(450);
      expect(fern, `${kind} weniger`).toBeLessThan(nah * 0.35);
    }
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
