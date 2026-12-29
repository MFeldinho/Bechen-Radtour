import { describe, expect, it } from "vitest";
import { binSidewalkOffset, SIDEWALK_INNER_M, SIDEWALK_WIDTH_M } from "../../src/world/bench";
import {
  collectRoadSamples,
  indexRoadSamples,
  nearestRoad,
  onCarriageway,
  onCarriagewayIndexed,
  placeOnSidewalk,
  sidewalkPointAlong,
} from "../../src/world/roadside";
import type { RoadFeature } from "../../src/game/worldData";

const road: RoadFeature = {
  type: "primary",
  name: "Kölner Straße",
  surface: "asphalt",
  pts: [
    [0, 0],
    [40, 0],
    [40, 30],
  ],
};

describe("Fahrbahn-Index", () => {
  it("liefert dieselben Fahrbahn-Treffer wie die volle Stichprobe", () => {
    const samples = collectRoadSamples([road], 80);
    const index = indexRoadSamples(samples);
    const probes: [number, number][] = [
      [0, 0],
      [10, 1.2],
      [10, 6],
      [40, 12],
      [48, 12],
      [-8, -8],
    ];
    for (const [x, z] of probes) {
      expect(onCarriagewayIndexed(index, x, z, 0.45)).toBe(onCarriageway(samples, x, z, 0.45));
    }
  });

  it("hält einen längs versetzten Mülleimer auf dem Gehweg", () => {
    const samples = collectRoadSamples([road], 80);
    const straight = samples.find((sample) => Math.abs(sample.x - 20) < 0.2 && Math.abs(sample.z) < 0.2);
    const corner = samples.find((sample) => Math.hypot(sample.x - 40, sample.z) < 0.2);
    expect(straight).toBeTruthy();
    expect(corner).toBeTruthy();
    const placed = sidewalkPointAlong(samples, straight!.x, straight!.z, straight!.yaw, 1, 1.35, binSidewalkOffset(straight!.half));
    const near = nearestRoad(samples, placed.x, placed.z);
    expect(near).toBeTruthy();
    const beyond = near!.dist - near!.sample.half;
    expect(beyond).toBeGreaterThan(SIDEWALK_INNER_M + 0.12);
    expect(beyond).toBeLessThan(SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08);
    expect(onCarriageway(samples, placed.x, placed.z, 0.05)).toBe(false);

    const cornerBin = placeOnSidewalk(
      samples,
      corner!.x,
      corner!.z,
      corner!.yaw,
      1,
      1.35,
      binSidewalkOffset(corner!.half),
      SIDEWALK_INNER_M + 0.12,
      SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08,
    );
    expect(cornerBin).toBeTruthy();
    expect(onCarriageway(samples, cornerBin!.x, cornerBin!.z, 0.05)).toBe(false);
    const cornerNear = nearestRoad(samples, cornerBin!.x, cornerBin!.z);
    const cornerBeyond = cornerNear!.dist - cornerNear!.sample.half;
    expect(cornerBeyond).toBeGreaterThan(SIDEWALK_INNER_M + 0.12);
    expect(cornerBeyond).toBeLessThan(SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08);
  });
});
