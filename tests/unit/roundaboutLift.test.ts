import { describe, expect, it } from "vitest";
import { ASPHALT_MAIN_LIFT, ROUNDABOUT_RING_LIFT } from "../../src/world/roads";

describe("Kreiselhöhe", () => {
  it("legt den Fahrbahnring höchstens 5 cm über die Zufahrt", () => {
    expect(ROUNDABOUT_RING_LIFT - ASPHALT_MAIN_LIFT).toBeLessThan(0.05);
    expect(ROUNDABOUT_RING_LIFT).toBeGreaterThanOrEqual(ASPHALT_MAIN_LIFT);
  });
});
