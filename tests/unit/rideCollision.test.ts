import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBikeBlocked, createCameraBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";
import { CHECKPOINTS } from "../../src/game/checkpoints";
import { lonLatToLocal } from "../../src/game/coords";
import { POIS } from "../../src/game/pois";
import { createRideState, emptyInput, stepRide } from "../../src/game/physics";
import { landOnFreePoint, resolveRideCollision } from "../../src/game/rideCollision";
import { scenicRoadPoint } from "../../src/game/teleport";
import { buildBuildingIndex, insideBuilding } from "../../src/world/spatial";
import type { BuildingFeature, RoadFeature } from "../../src/game/worldData";

function source(partial: Partial<CameraObstacleSource> = {}): CameraObstacleSource {
  return {
    insideBuilding: () => false,
    buildingTop: () => 16,
    ground: () => 10,
    trees: [],
    hedges: [],
    donkey: null,
    ...partial,
  };
}

function reachable(
  blocked: (x: number, y: number, z: number) => boolean,
  start: { x: number; z: number },
  goal: { x: number; z: number },
  radius: number,
): boolean {
  const key = (x: number, z: number) => `${x}:${z}`;
  const seen = new Set<string>();
  const queue = [{ x: Math.round(start.x / 4), z: Math.round(start.z / 4) }];
  seen.add(key(queue[0]!.x, queue[0]!.z));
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

describe("Radkollision", () => {
  it("fährt bei 65 km/h nicht durch Wand oder Hecke und nutzt den Stamm statt der Krone", () => {
    const wall = createBikeBlocked(source({ insideBuilding: (x) => x > 2 && x < 2.25 }));
    const hedge = createBikeBlocked(source({ hedges: [{ x: 3, z: 0, yaw: 0, width: 0.46, length: 2.4 }] }));
    const treeSource = source({ trees: [{ x: 0, z: 0, scale: 1, kind: "leaf" }] });
    const bikeTree = createBikeBlocked(treeSource);
    const cameraTree = createCameraBlocked(treeSource);
    expect(cameraTree(0.7, 11.2, 0)).toBe(true);
    expect(bikeTree(0.7, 11.2, 0)).toBe(false);
    expect(bikeTree(0.15, 11.2, 0)).toBe(true);

    let state = createRideState(10);
    state.x = 1.7;
    state.z = 0;
    state.headingDeg = 90;
    state.speedMps = 65 / 3.6;
    state.turbo = true;
    state.height = 11.05;
    const turbo = emptyInput();
    turbo.turbo = true;
    const next = stepRide(state, turbo, 0.05, 10);
    expect(next.x).toBeGreaterThan(2.25);
    const stopped = resolveRideCollision(state, next, wall);
    expect(stopped.x).toBeLessThan(2);
    expect(wall(stopped.x, stopped.height, stopped.z)).toBe(false);

    state.x = 2.35;
    const hedgeNext = stepRide({ ...state, x: 2.35, headingDeg: 90, speedMps: 65 / 3.6, turbo: true }, turbo, 0.05, 10);
    expect(hedgeNext.x).toBeGreaterThan(3.23);
    const hedgeStopped = resolveRideCollision({ ...state, x: 2.35 }, hedgeNext, hedge);
    expect(hedge(hedgeStopped.x, hedgeStopped.height, hedgeStopped.z)).toBe(false);
    expect(hedgeStopped.x).toBeLessThan(2.77);
  });

  it("gleitet schräg an der Wand entlang und kommt frontal durch Rückwärtsfahrt frei", () => {
    const wall = createBikeBlocked(source({ insideBuilding: (x) => x >= 2 }));
    let state = createRideState(10);
    state.x = 1.7;
    state.z = 0;
    state.headingDeg = 50;
    state.speedMps = 8;
    state.height = 11.05;
    const next = stepRide(state, { ...emptyInput(), throttle: 1 }, 0.05, 10);
    const slid = resolveRideCollision(state, next, wall);
    expect(slid.x).toBeLessThan(2);
    expect(Math.abs(slid.z - state.z)).toBeGreaterThan(0.01);

    state.x = 1.86;
    state.headingDeg = 90;
    state.speedMps = 6;
    const hit = resolveRideCollision(state, stepRide(state, emptyInput(), 0.05, 10), wall);
    expect(hit.x).toBeLessThan(2);
    const back = emptyInput();
    back.throttle = -1;
    const freed = stepRide(hit, back, 0.05, 10);
    expect(freed.x).toBeLessThan(hit.x);
    expect(wall(freed.x, freed.height, freed.z)).toBe(false);
  });

  it("setzt eine Landung über Dach oder Hindernis auf den nächsten freien Punkt", () => {
    const blocked = createBikeBlocked(source({ insideBuilding: (x, z) => Math.hypot(x, z) < 3 }));
    const landed = landOnFreePoint(0.2, 0.1, blocked, () => 10);
    expect(blocked(landed.x, 11.05, landed.z)).toBe(false);
    expect(Math.hypot(landed.x, landed.z)).toBeGreaterThan(3);
  });

  it("hält alle 12 Checkpoints und alle Teleportziele frei erreichbar", () => {
    const data = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as {
      buildings: BuildingFeature[];
      roads: RoadFeature[];
    };
    const houses = buildBuildingIndex(data.buildings);
    const blocked = createBikeBlocked(
      source({
        insideBuilding: (x, z) => insideBuilding(x, z, houses.index, houses.buildings),
        donkey: { x: 19.68, z: -13.03, yaw: -0.3774296071838499, halfLength: 4.055, halfWidth: 1.16, height: 5.379 },
      }),
    );
    const yaw = -0.3774296071838499;
    const alongX = 19.68 + Math.cos(yaw) * 2;
    const alongZ = -13.03 - Math.sin(yaw) * 2;
    expect(blocked(alongX, 12.2, alongZ)).toBe(true);
    expect(blocked(19.68 + Math.sin(yaw) * 2.2, 12.2, -13.03 + Math.cos(yaw) * 2.2)).toBe(false);

    const start = { x: 5, z: 24 };
    expect(CHECKPOINTS).toHaveLength(12);
    for (const checkpoint of CHECKPOINTS) {
      const goal = { x: checkpoint.x, z: checkpoint.z };
      expect(reachable(blocked, start, goal, checkpoint.radiusM), checkpoint.id).toBe(true);
    }
    for (const poi of POIS) {
      const local = lonLatToLocal(poi.lon, poi.lat);
      const target = poi.id === "antonius" ? { x: -80, z: -0.4 } : scenicRoadPoint(data.roads, data.buildings, local.x, local.z, poi.id);
      expect(blocked(target.x, 12, target.z), poi.id).toBe(false);
      expect(reachable(blocked, start, target, 8), poi.id).toBe(true);
    }

    const driveable = new Set(["primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "footway", "path", "cycleway"]);
    let checked = 0;
    for (const road of data.roads) {
      if (!driveable.has(road.type)) continue;
      for (const [x, z] of road.pts) {
        if (Math.hypot(x - 5, z - 24) > 500) continue;
        if (insideBuilding(x, z, houses.index, houses.buildings)) continue;
        expect(blocked(x, 12, z), `Weg ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("springt nicht in ein Haus", () => {
    const blocked = createBikeBlocked(source({ insideBuilding: (x) => x > 0.4 }));
    let state = createRideState(10);
    state.x = 0.25;
    state.z = 0;
    state.headingDeg = 90;
    state.speedMps = 8;
    state.height = 11.05;
    const hop = emptyInput();
    hop.hop = true;
    hop.throttle = 1;
    const next = stepRide(state, hop, 0.05, 10);
    expect(next.x).toBeGreaterThan(0.4);
    const resolved = resolveRideCollision(state, next, blocked);
    expect(resolved.x).toBeLessThanOrEqual(0.4);
    expect(blocked(resolved.x, resolved.height, resolved.z)).toBe(false);
  });
});
