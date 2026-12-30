import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { RoadFeature } from "../../src/game/worldData";
import { decodeDgm1, sampleDgm1, type Dgm1Meta } from "../../src/game/dgm1";
import { carSpec } from "../../src/world/carSize";
import { PARK_LIFT_EXTRA, roadLiftFor } from "../../src/world/roads";
import { parkingBayContains } from "../../src/world/parkingBay";
import { createSurfaceSampler, WHEEL_CLEARANCE_M } from "../../src/world/surface";
import { parkedSurfaceSampler } from "../../src/world/parkedSurface";
import { createTrafficSim } from "../../src/world/trafficSim";
import { buildBuildingIndex, insideBuilding } from "../../src/world/spatial";
import type { BuildingFeature } from "../../src/game/worldData";

const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as {
  roads: RoadFeature[];
  buildings: BuildingFeature[];
};

function terrainSampler() {
  const meta = JSON.parse(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.json", "utf8")) as Dgm1Meta;
  const raw = gunzipSync(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.bin.gz"));
  const grid = decodeDgm1(meta, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return (x: number, z: number) => sampleDgm1(grid, x, z);
}

const BLOCKED = [
  [-5.7, 80.4],
  [8.0, 85.2],
  [-4.7, 89.7],
  [12.6, 128.8],
  [16.3, 162.1],
  [-13.7, -11.2],
  [-23.2, -11.1],
] as const;

describe("Geparkte Autos", () => {
  it("setzt jedes Rad höchstens 3 cm neben die gezeichnete Buchtfläche", () => {
    const terrain = terrainSampler();
    const drawn = createSurfaceSampler(data.roads, terrain);
    const parkedSample = parkedSurfaceSampler(data.roads, terrain, drawn);
    const sim = createTrafficSim(data.roads);
    const parked = sim.cars.filter((car) => car.parked);
    expect(parked.length).toBeGreaterThan(0);
    for (const car of parked) {
      const spec = carSpec(car.kind);
      const right = { x: Math.cos(car.yaw), z: -Math.sin(car.yaw) };
      const forward = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
      for (const side of [-1, 1]) {
        for (const along of [spec.axle, -spec.axle]) {
          const x = car.x + right.x * side * spec.halfTrack + forward.x * along;
          const z = car.z + right.z * side * spec.halfTrack + forward.z * along;
          const wheelBottom = parkedSample(x, z) + WHEEL_CLEARANCE_M;
          let drawnY = drawn(x, z);
          if (parkingBayContains(data.roads, x, z)) {
            const road = data.roads.find((item) => parkingBayContains([item], x, z));
            if (road) drawnY = Math.max(drawnY, terrain(x, z) + roadLiftFor(road) + PARK_LIFT_EXTRA);
          }
          expect(Math.abs(wheelBottom - (drawnY + WHEEL_CLEARANCE_M))).toBeLessThanOrEqual(0.03);
        }
      }
    }
  });

  it("lässt gemeldete und belegte Plätze frei", () => {
    const houses = buildBuildingIndex(data.buildings);
    const sim = createTrafficSim(data.roads, {
      spotFree: (x, z) => {
        if (insideBuilding(x, z, houses.index, houses.buildings)) return false;
        for (const id of houses.index.query(x, z, 8)) {
          const building = houses.buildings[id];
          if (!building) continue;
          const pts = building.pts;
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i]!;
            const b = pts[(i + 1) % pts.length]!;
            const dx = b[0] - a[0];
            const dz = b[1] - a[1];
            const len2 = dx * dx + dz * dz || 1;
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
            if (Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) < 0.35) return false;
          }
        }
        return true;
      },
    });
    const parked = sim.cars.filter((car) => car.parked);
    for (const [x, z] of BLOCKED) {
      expect(parked.some((car) => Math.hypot(car.x - x, car.z - z) < 2.4)).toBe(false);
    }
    for (const car of parked) {
      expect(insideBuilding(car.x, car.z, houses.index, houses.buildings)).toBe(false);
    }
  });
});
