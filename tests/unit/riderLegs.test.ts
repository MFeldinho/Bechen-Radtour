import { describe, expect, it } from "vitest";
import { sampleRiderLegs } from "../../src/bike/riderPose";

function assertCycle(sprint: number, hop: number): void {
  for (let i = 0; i <= 24; i++) {
    const crank = (i / 24) * Math.PI * 2;
    const pose = sampleRiderLegs(crank, sprint, hop);
    for (const side of [pose.left, pose.right]) {
      const minX = Math.min(side.hip.x, side.pedal.x) - 0.01;
      const maxX = Math.max(side.hip.x, side.pedal.x) + 0.01;
      expect(side.knee.x).toBeGreaterThanOrEqual(minX);
      expect(side.knee.x).toBeLessThanOrEqual(maxX);
      expect(Math.hypot(side.foot.x - side.pedal.x, side.foot.y - side.pedal.y, side.foot.z - side.pedal.z)).toBeLessThan(0.012);
      expect(side.knee.z).toBeLessThan(side.hip.z + 0.02);
    }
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
});
