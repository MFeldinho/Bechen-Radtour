import { describe, expect, it } from "vitest";
import {
  collectRoadSamples,
  indexRoadSamples,
  onCarriageway,
  onCarriagewayIndexed,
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
});
