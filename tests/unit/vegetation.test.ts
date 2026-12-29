import { describe, expect, it } from "vitest";
import { leafCanopyFaceCount } from "../../src/world/vegetation";

describe("Vegetation", () => {
  it("hält die Laubkrone auf der Detailstufe von main", () => {
    expect(leafCanopyFaceCount()).toBeGreaterThan(400);
    expect(leafCanopyFaceCount()).toBeLessThan(4000);
  });
});
