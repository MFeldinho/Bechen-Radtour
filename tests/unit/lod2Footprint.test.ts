import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBikeBlocked, createCameraBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";
import { CHECKPOINTS } from "../../src/game/checkpoints";
import { lonLatToLocal } from "../../src/game/coords";
import { createLod2Footprint, type Lod2Meta } from "../../src/game/lod2Footprint";
import { POIS } from "../../src/game/pois";
import { scenicRoadPoint } from "../../src/game/teleport";
import type { BuildingFeature, RoadFeature } from "../../src/game/worldData";

const FREE = new Set(["Carport", "Überdachung", "Brücke"]);

function reachable(
  blocked: (x: number, y: number, z: number) => boolean,
  start: { x: number; z: number },
  goal: { x: number; z: number },
  radius: number,
): boolean {
  const key = (x: number, z: number) => `${x}:${z}`;
  const queue = [{ x: Math.round(start.x / 4), z: Math.round(start.z / 4) }];
  const seen = new Set<string>([key(queue[0]!.x, queue[0]!.z)]);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const cell = queue.shift()!;
    const x = cell.x * 4;
    const z = cell.z * 4;
    if (Math.hypot(x - goal.x, z - goal.z) <= radius) return true;
    for (const [dx, dz] of dirs) {
      const nx = cell.x + dx!;
      const nz = cell.z + dz!;
      const id = key(nx, nz);
      if (seen.has(id)) continue;
      const wx = nx * 4;
      const wz = nz * 4;
      if (Math.hypot(wx - start.x, wz - start.z) > 1800) continue;
      if (blocked(wx, 12, wz)) continue;
      seen.add(id);
      queue.push({ x: nx, z: nz });
    }
  }
  return false;
}

describe("LoD2-Grundriss", () => {
  const meta = JSON.parse(readFileSync("public/assets/bechen/bechen-lod2-meta.json", "utf8")) as Lod2Meta;
  const glb = readFileSync("public/assets/bechen/bechen-lod2.glb");
  const footprint = createLod2Footprint(meta, glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), () => 0, () => 10);
  const source: CameraObstacleSource = {
    insideBuilding: footprint.inside,
    buildingTop: footprint.top,
    ground: () => -20,
    trees: [],
    hedges: [],
    donkey: { x: 19.68, z: -13.03, yaw: -0.3774296071838499, halfLength: 4.055, halfWidth: 1.16, height: 5.379 },
  };
  const bike = createBikeBlocked(source);
  const camera = createCameraBlocked(source);

  it("sperrt die Mitte jedes geschlossenen Gebäudes im Umkreis von 300 m", () => {
    let checked = 0;
    for (const building of meta.buildings) {
      const [x, z] = building.center;
      if (Math.hypot(x - 5, z - 24) > 300) continue;
      if (FREE.has(building.functionLabel ?? "")) continue;
      let px = x;
      let pz = z;
      if (!footprint.inside(px, pz)) {
        let found = false;
        for (let radius = 0.4; radius <= 8 && !found; radius += 0.4) {
          for (let i = 0; i < 16; i++) {
            const angle = (i / 16) * Math.PI * 2;
            const sx = x + Math.cos(angle) * radius;
            const sz = z + Math.sin(angle) * radius;
            if (footprint.inside(sx, sz)) {
              px = sx;
              pz = sz;
              found = true;
              break;
            }
          }
        }
        expect(found, building.id).toBe(true);
      }
      const top = footprint.top(px, pz);
      const underRoof = top - 0.45;
      expect(bike(px, underRoof, pz), `${building.functionLabel} ${px.toFixed(1)},${pz.toFixed(1)}`).toBe(true);
      expect(bike(px, top + 0.6, pz), `${building.id} über dem Dach`).toBe(true);
      expect(camera(px, underRoof, pz), building.id).toBe(true);
      expect(camera(px, top + 0.6, pz), building.id).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(400);
    expect(bike(-34.6, 11.05, 27.1)).toBe(true);
    expect(bike(79.7, 11.05, -47.8)).toBe(true);
    expect(footprint.inside(292, -44)).toBe(true);
    expect(bike(292, 12, -44)).toBe(true);
  });

  it("lässt Carports, Überdachungen und Brücken frei", () => {
    let freeChecked = 0;
    for (const building of meta.buildings) {
      if (!FREE.has(building.functionLabel ?? "")) continue;
      const [x, z] = building.center;
      if (footprint.inside(x, z)) continue;
      expect(footprint.inside(x, z), `${building.functionLabel} ${x},${z}`).toBe(false);
      expect(bike(x, footprint.top(x, z) - 0.45, z), building.id).toBe(false);
      freeChecked += 1;
    }
    expect(freeChecked).toBeGreaterThan(10);
  });

  it("hält Checkpoints, Teleportziele und fast alle Wegpunkte frei", () => {
    const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as {
      buildings: BuildingFeature[];
      roads: RoadFeature[];
    };
    const start = { x: 5, z: 24 };
    expect(CHECKPOINTS).toHaveLength(12);
    for (const checkpoint of CHECKPOINTS) {
      expect(reachable(bike, start, { x: checkpoint.x, z: checkpoint.z }, checkpoint.radiusM), checkpoint.id).toBe(true);
    }
    for (const poi of POIS) {
      const local = lonLatToLocal(poi.lon, poi.lat);
      const target = poi.id === "antonius" ? { x: -80, z: -0.4 } : scenicRoadPoint(data.roads, data.buildings, local.x, local.z, poi.id);
      expect(bike(target.x, 12, target.z), poi.id).toBe(false);
      expect(reachable(bike, start, target, 8), poi.id).toBe(true);
    }

    const driveable = new Set(["primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "footway", "path", "cycleway"]);
    const blockedWays: string[] = [];
    let checked = 0;
    for (const road of data.roads) {
      if (!driveable.has(road.type)) continue;
      for (const [x, z] of road.pts) {
        if (Math.hypot(x - 5, z - 24) > 500) continue;
        checked += 1;
        if (bike(x, 12, z)) blockedWays.push(`${road.type} ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(checked).toBeGreaterThan(20);
    // Drei Fußweg-Stützpunkte liegen unter geschlossenen LoD2-Dächern.
    expect(blockedWays.length, blockedWays.join("; ")).toBeLessThanOrEqual(3);
  });
});
