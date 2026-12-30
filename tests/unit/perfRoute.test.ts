import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERF_ROUTE, rideAlongRoute, routeLengthM } from "../../src/game/perfRide";
import type { BuildingFeature, RoadFeature } from "../../src/game/worldData";
import { buildBuildingIndex, insideBuilding } from "../../src/world/spatial";
import { roadWidthFor } from "../../src/world/roads";

function distanceToRoad(x: number, z: number, road: RoadFeature): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < road.pts.length; i++) {
    const a = road.pts[i - 1]!;
    const b = road.pts[i]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const span = dx * dx + dz * dz;
    const t = span < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / span));
    best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)));
  }
  return best;
}

describe("Messstrecke", () => {
  it("liegt etwa 300 m auf der Kölner Straße und schneidet weder Gebäude noch den Esel", () => {
    const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as {
      buildings: BuildingFeature[];
      roads: RoadFeature[];
    };
    const roads = data.roads.filter((road) => road.name === "Kölner Straße");
    const houses = buildBuildingIndex(data.buildings);
    expect(routeLengthM()).toBeGreaterThan(280);
    expect(routeLengthM()).toBeLessThan(340);
    expect(PERF_ROUTE.length).toBeGreaterThan(4);

    const ground = () => 10;
    let previousHeading: number | null = null;
    for (let second = 0; second <= 30; second += 0.5) {
      const ride = rideAlongRoute(second, ground);
      const onRoad = roads.some((road) => distanceToRoad(ride.x, ride.z, road) <= roadWidthFor(road) * 0.5);
      expect(onRoad, `${ride.x.toFixed(1)},${ride.z.toFixed(1)}`).toBe(true);
      expect(insideBuilding(ride.x, ride.z, houses.index, houses.buildings)).toBe(false);
      expect(Math.hypot(ride.x - 19.68, ride.z + 13.03)).toBeGreaterThan(6);
      if (previousHeading !== null) {
        let delta = ride.headingDeg - previousHeading;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        expect(Math.abs(delta)).toBeLessThan(25);
      }
      previousHeading = ride.headingDeg;
    }
  });
});
