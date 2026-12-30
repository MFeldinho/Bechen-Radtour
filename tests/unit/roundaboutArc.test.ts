import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoadFeature } from "../../src/game/worldData";
import { ROUNDABOUT_ISLAND } from "../../src/world/landmarks";
import { isRoundaboutArc } from "../../src/world/roundaboutArc";

const roads = (JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { roads: RoadFeature[] }).roads;

function near(a: [number, number], b: [number, number]): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.2;
}

describe("Kreiselstücke", () => {
  it("hält die nordöstliche Kölner Straße vor dem Kreisel für eine Zufahrt", () => {
    const approach = roads.find(
      (road) =>
        road.name === "Kölner Straße" &&
        road.pts.some((point) => near(point, [46, -34.9])) &&
        road.pts.some((point) => near(point, [28.6, -21.3])),
    );
    expect(approach).toBeTruthy();
    expect(isRoundaboutArc(approach!)).toBe(false);
    const farthest = Math.max(
      ...approach!.pts.map((point) => Math.hypot(point[0] - ROUNDABOUT_ISLAND.x, point[1] - ROUNDABOUT_ISLAND.z)),
    );
    expect(farthest).toBeGreaterThan(15);
  });

  it("erkennt nur Stücke, deren Punkte alle nahe an der Kreiselmitte liegen", () => {
    const ring = roads.filter((road) => isRoundaboutArc(road));
    expect(ring.length).toBeGreaterThan(0);
    for (const road of ring) {
      for (const point of road.pts) {
        expect(Math.hypot(point[0] - ROUNDABOUT_ISLAND.x, point[1] - ROUNDABOUT_ISLAND.z)).toBeLessThanOrEqual(15);
      }
    }
    const drawnApproach = roads.filter(
      (road) => road.name === "Kölner Straße" && road.pts.some((point) => Math.hypot(point[0] - 40, point[1] + 30) < 12),
    );
    expect(drawnApproach.some((road) => !isRoundaboutArc(road))).toBe(true);
  });
});
