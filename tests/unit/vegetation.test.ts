import { describe, expect, it } from "vitest";
import { leafCanopyFaceCount } from "../../src/world/vegetation";

describe("Vegetation", () => {
  it("hält die Laubkrone günstig genug für Software-WebGL", () => {
    expect(leafCanopyFaceCount()).toBeLessThan(4000);
  });
});
