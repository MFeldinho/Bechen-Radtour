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
import type { AreaFeature, BuildingFeature } from "../../src/game/worldData";
import { scatterTrees } from "../../src/world/vegetation";
import { createVillageLife } from "../../src/world/village";
import { CAR_COLORS } from "../../src/world/cars";

const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as {
  roads: RoadFeature[];
  buildings: BuildingFeature[];
  areas: AreaFeature[];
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
  [-92.0, -7.1],
  [-100.6, -5.8],
  [-7.8, 54.2],
  [-7.5, 70.1],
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

  it("nimmt die vier gemeldeten Autos heraus und lässt die übrigen stehen", () => {
    const terrain = terrainSampler();
    const drawn = createSurfaceSampler(data.roads, terrain);
    const canvas = {
      width: 0,
      height: 0,
      getContext: () =>
        new Proxy(
          {},
          {
            get: (_target, prop) => {
              if (prop === "measureText") return () => ({ width: 8 });
              if (prop === "canvas") return canvas;
              return () => undefined;
            },
          },
        ),
    };
    (globalThis as { document?: unknown }).document = { createElement: () => canvas };
    const lod2Meta = JSON.parse(readFileSync("public/assets/bechen/bechen-lod2-meta.json", "utf8")) as {
      buildings: { center: [number, number]; topElevationM: number; measuredHeight?: number; osmIndices?: number[] }[];
    };
    const village = createVillageLife(data.roads, terrain, lod2Meta.buildings, drawn);
    const hedges = [
      ...(((village.userData.hedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
      ...(((village.userData.coreHedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
    ];
    const trees = scatterTrees(data.areas, data.roads, data.buildings, terrain);
    const houses = buildBuildingIndex(data.buildings);
    const spotFree = (x: number, z: number) => {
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
      for (const tree of trees) {
        const radius = (tree.kind === "bush" ? 0.28 : tree.kind === "pine" ? 0.2 : 0.22) * tree.scale;
        if (Math.hypot(tree.x - x, tree.z - z) < radius + 0.35) return false;
      }
      for (const hedge of hedges) {
        const c = Math.cos(hedge.yaw);
        const s = Math.sin(hedge.yaw);
        const lx = (x - hedge.x) * c - (z - hedge.z) * s;
        const lz = (x - hedge.x) * s + (z - hedge.z) * c;
        if (Math.abs(lx) <= hedge.width * 0.5 + 0.2 && Math.abs(lz) <= hedge.length * 0.5 + 0.2) return false;
      }
      return true;
    };
    const sim = createTrafficSim(data.roads, { spotFree });
    const parked = sim.cars.filter((car) => car.parked);
    const dropped = [
      [-92.0, -7.1],
      [-100.6, -5.8],
      [-7.8, 54.2],
      [-7.5, 70.1],
    ] as const;
    for (const [x, z] of dropped) {
      expect(parked.some((car) => Math.hypot(car.x - x, car.z - z) < 2.4)).toBe(false);
    }
    expect(parked).toHaveLength(24);
    const remain = [
      { id: 0, x: -4.413257, z: -11.117566, kind: 0 },
      { id: 1, x: -14.022076, z: -24.237101, kind: 1 },
      { id: 2, x: -23.178263, z: -24.174598, kind: 2 },
      { id: 5, x: 8.116679, z: 93.496169, kind: 2 },
      { id: 6, x: -4.508512, z: 98.060331, kind: 0 },
      { id: 7, x: 9.137929, z: 103.015919, kind: 1 },
      { id: 8, x: -3.487262, z: 107.580081, kind: 2 },
      { id: 9, x: -1.272435, z: 128.845779, kind: 0 },
      { id: 10, x: -0.391526, z: 137.589688, kind: 1 },
      { id: 11, x: 2.470207, z: 162.619158, kind: 2 },
      { id: 12, x: 16.11423, z: 166.828315, kind: 0 },
      { id: 13, x: 3.521199, z: 171.369971, kind: 1 },
      { id: 14, x: 17.183301, z: 175.849529, kind: 2 },
      { id: 15, x: 4.59027, z: 180.391185, kind: 0 },
      { id: 16, x: 18.252373, z: 184.870743, kind: 1 },
      { id: 17, x: 5.659342, z: 189.4124, kind: 2 },
      { id: 18, x: 19.321444, z: 193.891957, kind: 0 },
      { id: 19, x: 6.728413, z: 198.433614, kind: 1 },
      { id: 20, x: 20.390515, z: 202.913172, kind: 2 },
      { id: 21, x: 7.654824, z: 207.048228, kind: 0 },
      { id: 22, x: 20.974509, z: 212.658439, kind: 1 },
      { id: 23, x: 8.096158, z: 216.386894, kind: 2 },
      { id: 24, x: 21.415842, z: 221.997106, kind: 0 },
      { id: 26, x: -95.949814, z: 5.901557, kind: 2 },
    ];
    for (const want of remain) {
      const car = parked.find((item) => item.id === want.id);
      expect(car).toBeTruthy();
      expect(car!.kind).toBe(want.kind);
      expect(Math.hypot(car!.x - want.x, car!.z - want.z)).toBeLessThan(0.02);
      expect(CAR_COLORS[car!.id % CAR_COLORS.length]).toBe(CAR_COLORS[want.id % CAR_COLORS.length]);
    }
    const driving = sim.cars.filter((car) => !car.parked);
    const driveWant = [
      { id: 28, x: 86.766874, z: -81.629672, kind: 0 },
      { id: 29, x: 2.374222, z: 84.892634, kind: 1 },
      { id: 30, x: 14.157931, z: 237.931649, kind: 2 },
      { id: 31, x: 161.072722, z: -193.898459, kind: 0 },
      { id: 32, x: -65.401614, z: -4.874644, kind: 1 },
      { id: 33, x: 64.958076, z: -53.062456, kind: 2 },
      { id: 34, x: 1.73442, z: 42.280845, kind: 0 },
      { id: 35, x: 0.294186, z: 60.651498, kind: 1 },
    ];
    expect(driving).toHaveLength(driveWant.length);
    driveWant.forEach((want, index) => {
      const car = driving[index]!;
      expect(car.id).toBe(want.id);
      expect(car.kind).toBe(want.kind);
      expect(Math.hypot(car.x - want.x, car.z - want.z)).toBeLessThan(0.05);
    });
    const traffic = readFileSync("src/world/traffic.ts", "utf8");
    expect(traffic).toContain("CAR_COLORS[agent.id % CAR_COLORS.length]");
  }, 20000);

  it("berechnet die Bodenhöhe parkender Autos nur einmal", () => {
    const source = readFileSync("src/world/traffic.ts", "utf8");
    const updateAt = source.indexOf("const update =");
    expect(updateAt).toBeGreaterThan(0);
    expect(source.slice(updateAt).includes("parkedSample")).toBe(false);
  });
});
