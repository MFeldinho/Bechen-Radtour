import { describe, expect, it } from "vitest";
import { crownSitsOnTrunk, trunkStandsOnGround, treeCrownGeometry, treeTrunkGeometry } from "../../src/world/vegetation";

describe("Vegetation", () => {
  it("setzt jede Krone auf einen Stamm und jeden Stamm auf den Boden, nah und fern", () => {
    for (const lod of ["nah", "fern"] as const) {
      for (const kind of ["leaf", "pine", "bush"] as const) {
        const trunk = treeTrunkGeometry(kind, lod);
        const crown = treeCrownGeometry(kind, lod);
        expect(trunkStandsOnGround(trunk), `${kind} ${lod} Stamm`).toBe(true);
        expect(crownSitsOnTrunk(crown, trunk), `${kind} ${lod} Krone`).toBe(true);
        trunk.dispose();
        crown.dispose();
      }
    }
  });
});
