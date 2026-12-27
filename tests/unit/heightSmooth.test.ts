import { describe, expect, it } from "vitest";
import { createHeightSmoother, smoothHeight } from "../../src/game/heightSmooth";

describe("Höhen-Glättung", () => {
  it("übernimmt den ersten gültigen Wert sofort", () => {
    const smoother = createHeightSmoother();
    expect(smoothHeight(smoother, 182.4, 0.016)).toBeCloseTo(182.4);
  });

  it("hält den letzten gültigen Wert wenn Kacheln fehlen", () => {
    const smoother = createHeightSmoother();
    smoothHeight(smoother, 180, 0.05);
    const held = smoothHeight(smoother, undefined, 0.05);
    expect(held).toBeCloseTo(180);
  });

  it("nähert sich neuen Höhen ohne Sprung", () => {
    const smoother = createHeightSmoother();
    smoothHeight(smoother, 180, 0.05);
    const next = smoothHeight(smoother, 190, 0.05, 8);
    expect(next).toBeGreaterThan(180);
    expect(next).toBeLessThan(190);
  });
});
