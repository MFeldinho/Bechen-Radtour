import { describe, expect, it } from "vitest";
import {
  RIDER_SHIN_M,
  RIDER_THIGH_M,
  riderGripGaps,
  riderHip,
  sampleRiderLegs,
  type RiderPoint,
} from "../../src/bike/riderPose";

const MODES = [
  { name: "Sitzen", sprint: 0, hop: 0 },
  { name: "Turbo", sprint: 1, hop: 0 },
  { name: "Sprung", sprint: 0, hop: 1 },
  { name: "Sprung im Turbo", sprint: 1, hop: 1 },
] as const;

function dist(a: RiderPoint, b: RiderPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function kneeAngle(hip: RiderPoint, knee: RiderPoint, foot: RiderPoint): number {
  const ax = hip.x - knee.x;
  const ay = hip.y - knee.y;
  const az = hip.z - knee.z;
  const bx = foot.x - knee.x;
  const by = foot.y - knee.y;
  const bz = foot.z - knee.z;
  const dot = ax * bx + ay * by + az * bz;
  const denom = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
  return (Math.acos(Math.min(1, Math.max(-1, dot / denom))) * 180) / Math.PI;
}

function torsoPitch(sprint: number, hop: number): number {
  return -Math.atan2(0.21, 0.32) - sprint * 0.2 - hop * 0.12;
}

function shinClearance(knee: RiderPoint, foot: RiderPoint): number {
  let nearest = Math.min(Math.abs(knee.x), Math.abs(foot.x));
  for (let step = 1; step < 8; step++) {
    const t = step / 8;
    nearest = Math.min(nearest, Math.abs(knee.x + (foot.x - knee.x) * t));
  }
  return nearest;
}

function assertCycle(sprint: number, hop: number): void {
  for (let i = 0; i <= 24; i++) {
    const crank = (i / 24) * Math.PI * 2;
    const pose = sampleRiderLegs(crank, sprint, hop);
    for (const side of [pose.left, pose.right]) {
      const minX = Math.min(side.hip.x, side.pedal.x) - 0.01;
      const maxX = Math.max(side.hip.x, side.pedal.x) + 0.01;
      const inside = side.knee.x >= minX && side.knee.x <= maxX;
      const outward = Math.abs(side.knee.x) - Math.abs(side.pedal.x);
      expect(inside || (outward >= -0.01 && outward <= 0.1)).toBe(true);
      expect(dist(side.foot, side.pedal)).toBeLessThanOrEqual(0.01);
      expect(side.knee.z).toBeLessThan(side.hip.z + 0.02);
      expect(Math.abs(side.knee.x)).toBeGreaterThanOrEqual(0.08);
      expect(shinClearance(side.knee, side.foot)).toBeGreaterThanOrEqual(0.08);
    }
    const hip = riderHip(sprint, hop);
    const sway = sprint * Math.sin(crank * 2) * 0.045;
    const grips = riderGripGaps(sway, hip.y, hip.z, torsoPitch(sprint, hop));
    expect(grips.left).toBeLessThanOrEqual(0.01);
    expect(grips.right).toBeLessThanOrEqual(0.01);
  }
}

describe("Fahrerbeine", () => {
  it("hält Knie und Füße über eine volle Kurbelumdrehung am Pedal", () => {
    assertCycle(0, 0);
  });

  it("hält Knie und Füße auch im Wiegetritt und beim Sprung", () => {
    assertCycle(1, 0);
    assertCycle(0, 1);
  });

  it("hält Beinlänge, Kniewinkel und Hüfthub in jeder Fahrlage", () => {
    expect(RIDER_THIGH_M + RIDER_SHIN_M).toBeGreaterThanOrEqual(0.88);
    expect(RIDER_THIGH_M + RIDER_SHIN_M).toBeLessThanOrEqual(0.92);
    const seated = riderHip(0, 0);
    const lifted = riderHip(1, 1);
    expect(lifted.y - seated.y).toBeLessThanOrEqual(0.045);
    expect(lifted.y - seated.y).toBeGreaterThanOrEqual(0);

    for (const mode of MODES) {
      assertCycle(mode.sprint, mode.hop);
    }

    for (const crank of [0, Math.PI]) {
      const pose = sampleRiderLegs(crank, 0, 0);
      const side = crank === 0 ? pose.left : pose.right;
      expect(side.pedal.y).toBeLessThan(0.17);
      const angle = kneeAngle(side.hip, side.knee, side.foot);
      expect(angle).toBeGreaterThanOrEqual(140);
      expect(angle).toBeLessThanOrEqual(150);
    }
  });
});
