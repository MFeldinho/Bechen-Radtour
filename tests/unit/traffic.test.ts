import { describe, expect, it } from "vitest";
import { rightHandOffset, trafficSpacingOk } from "../../src/world/traffic";

describe("KI-Verkehr", () => {
  it("erkennt zu dichten Abstand zwischen Fahrzeugen", () => {
    expect(trafficSpacingOk([{ x: 0, z: 0 }, { x: 12, z: 0 }], 8)).toBe(true);
    expect(trafficSpacingOk([{ x: 0, z: 0 }, { x: 3, z: 0 }], 8)).toBe(false);
  });

  it("legt den Rechtsverkehr bei Fahrt nach Norden auf die Ostseite", () => {
    const offset = rightHandOffset(0, 1.5);
    expect(offset.x).toBeGreaterThan(1.4);
    expect(Math.abs(offset.z)).toBeLessThan(0.05);
  });
});
