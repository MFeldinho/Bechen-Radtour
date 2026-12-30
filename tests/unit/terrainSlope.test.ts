import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeDgm1, sampleDgm1, type Dgm1Meta } from "../../src/game/dgm1";
import { createRideState, emptyInput, speedKmh, stepRide } from "../../src/game/physics";
import { slopeSpanM, terrainSlope } from "../../src/game/terrainSlope";
import type { RoadFeature } from "../../src/game/worldData";

function terrainSampler() {
  const meta = JSON.parse(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.json", "utf8")) as Dgm1Meta;
  const raw = gunzipSync(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.bin.gz"));
  const grid = decodeDgm1(meta, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return (x: number, z: number) => sampleDgm1(grid, x, z);
}

describe("Geländesteigung", () => {
  it("misst die Steigung über etwa 8 m aus dem Gelände, nicht über eine Bordsteinkante", () => {
    expect(slopeSpanM).toBeGreaterThanOrEqual(7);
    expect(slopeSpanM).toBeLessThanOrEqual(9);
    const flat = () => 10;
    const curb = (x: number) => (x > 1 ? 10.16 : 10);
    expect(Math.abs(terrainSlope(flat, 0, 0, 90))).toBeLessThan(0.005);
    expect(Math.abs(terrainSlope(curb, 0, 0, 90))).toBeLessThan(0.04);
    const ramp = (_x: number, z: number) => 10 - z * 0.1;
    expect(terrainSlope(ramp, 0, 0, 0)).toBeCloseTo(0.1, 2);
  });

  it("schafft den steilsten Weg im Ort ohne Turbo", () => {
    const sample = terrainSampler();
    const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { roads: RoadFeature[] };
    let steepest = { slope: 0, x: 0, z: 0, heading: 0 };
    for (const road of data.roads) {
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        if (Math.hypot(mx - 5, mz - 24) > 700) continue;
        const heading = (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI;
        const slope = terrainSlope(sample, mx, mz, heading);
        if (slope > steepest.slope) steepest = { slope, x: mx, z: mz, heading };
      }
    }
    expect(steepest.slope).toBeGreaterThan(0.04);
    let state = createRideState(sample(steepest.x, steepest.z));
    state.x = steepest.x;
    state.z = steepest.z;
    state.headingDeg = steepest.heading;
    const input = emptyInput();
    input.throttle = 1;
    for (let i = 0; i < 480; i++) {
      const slope = terrainSlope(sample, state.x, state.z, state.headingDeg);
      state = stepRide(state, input, 1 / 60, { groundHeight: sample(state.x, state.z), slope });
    }
    expect(speedKmh(state)).toBeGreaterThanOrEqual(8);
    expect(state.speedMps).toBeGreaterThan(0.4);
    const climbed = (state.x - steepest.x) * Math.sin((steepest.heading * Math.PI) / 180) + (state.z - steepest.z) * -Math.cos((steepest.heading * Math.PI) / 180);
    expect(climbed).toBeGreaterThan(4);
  });
});
