import { describe, expect, it } from "vitest";
import { PED_ARM_X, PED_COAT_RADIUS, PED_HIP_X, PED_THIGH_RADIUS } from "../../src/world/people";

describe("Passanten", () => {
  it("setzt die Ärmel am Mantel an", () => {
    expect(PED_ARM_X).toBeGreaterThan(PED_COAT_RADIUS - 0.01);
    expect(PED_ARM_X).toBeLessThan(PED_COAT_RADIUS + 0.03);
  });

  it("gibt den Hosenbeinen eine plausible Dicke", () => {
    expect(PED_THIGH_RADIUS).toBeGreaterThanOrEqual(0.075);
    expect(PED_THIGH_RADIUS).toBeLessThanOrEqual(0.095);
  });

  it("lässt die Beine unter dem Mantelsaum verschwinden", () => {
    expect(PED_HIP_X + PED_THIGH_RADIUS).toBeLessThan(PED_COAT_RADIUS - 0.02);
  });
});
