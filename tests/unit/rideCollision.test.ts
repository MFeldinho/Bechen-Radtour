import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBikeBlocked, createCameraBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";
import { CHECKPOINTS } from "../../src/game/checkpoints";
import { lonLatToLocal } from "../../src/game/coords";
import { POIS } from "../../src/game/pois";
import { createRideState, emptyInput, type RideState } from "../../src/game/physics";
import { landOnFreePoint } from "../../src/game/rideCollision";
import { advanceRide } from "../../src/game/rideStep";
import { scenicRoadPoint } from "../../src/game/teleport";
import { buildBuildingIndex, insideBuilding } from "../../src/world/spatial";
import type { BuildingFeature, RoadFeature } from "../../src/game/worldData";

const DT = 1 / 60;

function rideStep(
  state: RideState,
  input: ReturnType<typeof emptyInput>,
  blocked: (x: number, y: number, z: number) => boolean,
): RideState {
  return advanceRide(state, input, DT, 10, blocked, () => 10);
}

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

function reachableAll(
  blocked: (x: number, y: number, z: number) => boolean,
  start: { x: number; z: number },
  goals: { x: number; z: number; radius: number; id: string }[],
): string[] {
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
  const missing = new Set(goals.map((goal) => goal.id));
  let index = 0;
  while (index < queue.length && missing.size > 0) {
    const cell = queue[index]!;
    index += 1;
    const x = cell.x * 4;
    const z = cell.z * 4;
    for (const goal of goals) {
      if (!missing.has(goal.id)) continue;
      if (Math.hypot(x - goal.x, z - goal.z) <= goal.radius) missing.delete(goal.id);
    }
    if (missing.size === 0) break;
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
  return [...missing];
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
    state.x = 1.92;
    state.z = 0;
    state.headingDeg = 90;
    state.speedMps = 65 / 3.6;
    state.turbo = true;
    state.height = 11.05;
    const turbo = emptyInput();
    turbo.turbo = true;
    turbo.throttle = 1;
    const stopped = rideStep(state, turbo, wall);
    expect(stopped.x).toBeLessThan(2);
    expect(wall(stopped.x, stopped.height, stopped.z)).toBe(false);

    state = { ...state, x: 2.55 };
    const hedgeStopped = rideStep(state, turbo, hedge);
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
    const slid = rideStep(state, { ...emptyInput(), throttle: 1 }, wall);
    expect(slid.x).toBeLessThan(2);
    expect(Math.abs(slid.z - state.z)).toBeGreaterThan(0.01);

    state.x = 1.86;
    state.headingDeg = 90;
    state.speedMps = 6;
    let hit = state;
    for (let i = 0; i < 8; i++) hit = rideStep(hit, emptyInput(), wall);
    expect(hit.x).toBeLessThan(2);
    expect(hit.speedMps).toBe(0);
    const back = emptyInput();
    back.throttle = -1;
    let freed = hit;
    for (let i = 0; i < 12; i++) freed = rideStep(freed, back, wall);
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
    const goals = CHECKPOINTS.map((checkpoint) => ({
      x: checkpoint.x,
      z: checkpoint.z,
      radius: checkpoint.radiusM,
      id: checkpoint.id,
    }));
    for (const poi of POIS) {
      const local = lonLatToLocal(poi.lon, poi.lat);
      const target = poi.id === "antonius" ? { x: -80, z: -0.4 } : scenicRoadPoint(data.roads, data.buildings, local.x, local.z, poi.id);
      expect(blocked(target.x, 12, target.z), poi.id).toBe(false);
      goals.push({ x: target.x, z: target.z, radius: 8, id: poi.id });
    }
    expect(reachableAll(blocked, start, goals)).toEqual([]);

    const driveable = new Set(["primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "footway", "path", "cycleway"]);
    let checked = 0;
    const blockedWays: string[] = [];
    for (const road of data.roads) {
      if (!driveable.has(road.type)) continue;
      for (const [x, z] of road.pts) {
        if (Math.hypot(x - 5, z - 24) > 500) continue;
        checked += 1;
        if (blocked(x, 12, z)) blockedWays.push(`Weg ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(blockedWays.length, blockedWays.join("; ")).toBeLessThanOrEqual(3);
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
    let hopped = state;
    for (let i = 0; i < 8; i++) hopped = rideStep(hopped, hop, blocked);
    expect(hopped.x).toBeLessThanOrEqual(0.4);
    expect(blocked(hopped.x, hopped.height, hopped.z)).toBe(false);
  });
});
