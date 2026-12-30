import { describe, expect, it } from "vitest";
import {
  riderGripGaps,
  riderHandOnGrip,
  riderHip,
  torsoPoint,
  RIDER_GRIP_L,
  RIDER_GRIP_R,
  RIDER_SHOULDER_LOCAL_L,
  RIDER_SHOULDER_LOCAL_R,
} from "../../src/bike/riderPose";

describe("Fahrerhaltung", () => {
  it("legt beide Hände unter 4 cm an die Lenkergriffe", () => {
    const hip = riderHip(0, 0);
    const torsoPitch = -Math.atan2(0.21, 0.32);
    const gaps = riderGripGaps(0, hip.y, hip.z, torsoPitch);
    expect(gaps.left).toBeLessThan(0.04);
    expect(gaps.right).toBeLessThan(0.04);
    expect(gaps.max).toBeLessThan(0.04);
  });

  it("hält die Ellbogen leicht gebeugt statt den Arm zu strecken", () => {
    const hip = riderHip(0, 0);
    const shoulder = torsoPoint(RIDER_SHOULDER_LOCAL_L, 0, hip.y, hip.z, -Math.atan2(0.21, 0.32));
    const pose = riderHandOnGrip(shoulder, RIDER_GRIP_L);
    expect(pose.gap).toBeLessThan(0.04);
    expect(pose.elbowBend).toBeGreaterThan(0.12);
    expect(pose.elbowBend).toBeLessThan(0.85);
  });

  it("hält die Griffe außerhalb der Schultern, damit beide Hände von hinten sichtbar bleiben", () => {
    expect(Math.abs(RIDER_GRIP_L.x)).toBeGreaterThan(0.36);
    expect(Math.abs(RIDER_GRIP_R.x)).toBeGreaterThan(0.36);
    expect(RIDER_GRIP_L.x).toBeLessThan(RIDER_SHOULDER_LOCAL_L.x - 0.18);
    expect(RIDER_GRIP_R.x).toBeGreaterThan(RIDER_SHOULDER_LOCAL_R.x + 0.18);
  });
});
