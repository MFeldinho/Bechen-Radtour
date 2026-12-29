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

  it("legt das Gesicht auf die Vorderseite des Kopfes", async () => {
    const { faceHeadGeometry } = await import("../../src/world/people");
    const geo = faceHeadGeometry(0.118, 18, 14);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    expect(pos).toBeTruthy();
    expect(uv).toBeTruthy();
    let frontU = 0;
    let bestZ = -Infinity;
    for (let i = 0; i < pos!.count; i++) {
      if (pos!.getZ(i) > bestZ && Math.abs(pos!.getY(i)) < 0.04) {
        bestZ = pos!.getZ(i);
        frontU = uv!.getX(i);
      }
    }
    expect(bestZ).toBeGreaterThan(0.08);
    expect(frontU).toBeGreaterThan(0.42);
    expect(frontU).toBeLessThan(0.58);
  });
});
