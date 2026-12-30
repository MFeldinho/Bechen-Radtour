import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoadFeature } from "../../src/game/worldData";
import { START_OFFSET_X, START_OFFSET_Z } from "../../src/game/constants";
import { carSpec } from "../../src/world/carSize";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_LANE_R, ROUNDABOUT_OUTER_R } from "../../src/world/landmarks";
import { roadHalfWidth } from "../../src/world/roadWidth";
import { busStops } from "../../src/world/busStops";
import { blockedSpot } from "../../src/world/roadside";
import {
  TRAFFIC_SEED,
  carCorners,
  createTrafficSim,
  holdPlayerAgainstCars,
  parkingBayContains,
} from "../../src/world/trafficSim";
import { inZebraMarkingClearZone } from "../../src/world/zebra";

const roads = (JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { roads: RoadFeature[] }).roads;

function overlaps(
  a: { x: number; z: number; yaw: number; kind: number },
  b: { x: number; z: number; yaw: number; kind: number },
): boolean {
  const ca = carCorners(a.x, a.z, a.yaw, a.kind);
  const cb = carCorners(b.x, b.z, b.yaw, b.kind);
  const axes = [
    { x: Math.cos(a.yaw), z: -Math.sin(a.yaw) },
    { x: -Math.sin(a.yaw), z: -Math.cos(a.yaw) },
    { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) },
    { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) },
  ];
  for (const axis of axes) {
    let aMin = Infinity;
    let aMax = -Infinity;
    let bMin = Infinity;
    let bMax = -Infinity;
    for (const point of ca) {
      const d = point.x * axis.x + point.z * axis.z;
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const point of cb) {
      const d = point.x * axis.x + point.z * axis.z;
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (aMax < bMin + 0.05 || bMax < aMin + 0.05) return false;
  }
  return true;
}

function wrapPi(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function besideStart(): { x: number; z: number; flying: boolean } {
  const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
  const route = sim.routes[0]!;
  let best = route.pointAt(0);
  let bestDist = Infinity;
  for (let s = 0; s < route.length; s += 2) {
    const point = route.pointAt(s);
    const dist = Math.hypot(point.x - START_OFFSET_X, point.z - START_OFFSET_Z);
    if (dist < bestDist) {
      best = point;
      bestDist = dist;
    }
  }
  const right = { x: Math.cos(best.yaw), z: -Math.sin(best.yaw) };
  return { x: best.x + right.x * (best.half + 1.7), z: best.z + right.z * (best.half + 1.7), flying: false };
}

const roadSegments = roads.flatMap((road) => {
  if (!["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified"].includes(road.type)) return [];
  const half = roadHalfWidth(road.type);
  const segments: { ax: number; az: number; dx: number; dz: number; len2: number; half: number }[] = [];
  for (let i = 1; i < road.pts.length; i++) {
    const a = road.pts[i - 1]!;
    const b = road.pts[i]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    segments.push({ ax: a[0], az: a[1], dx, dz, len2: dx * dx + dz * dz || 1, half });
  }
  return segments;
});

const ROAD_CELL_M = 24;
const roadGrid = new Map<string, typeof roadSegments>();
for (const segment of roadSegments) {
  const reach = segment.half + 0.15;
  const minX = Math.min(segment.ax, segment.ax + segment.dx) - reach;
  const maxX = Math.max(segment.ax, segment.ax + segment.dx) + reach;
  const minZ = Math.min(segment.az, segment.az + segment.dz) - reach;
  const maxZ = Math.max(segment.az, segment.az + segment.dz) + reach;
  for (let gx = Math.floor(minX / ROAD_CELL_M); gx <= Math.floor(maxX / ROAD_CELL_M); gx++) {
    for (let gz = Math.floor(minZ / ROAD_CELL_M); gz <= Math.floor(maxZ / ROAD_CELL_M); gz++) {
      const key = `${gx}:${gz}`;
      const bucket = roadGrid.get(key);
      if (bucket) bucket.push(segment);
      else roadGrid.set(key, [segment]);
    }
  }
}

function onCarriagewayOutline(car: { x: number; z: number; yaw: number; kind: number }): boolean {
  return carCorners(car.x, car.z, car.yaw, car.kind).every((corner) => {
    const ring = Math.hypot(corner.x - ROUNDABOUT_ISLAND.x, corner.z - ROUNDABOUT_ISLAND.z);
    if (ring < ROUNDABOUT_OUTER_R + 0.4 && ring > 6.4) return true;
    const nearby = roadGrid.get(`${Math.floor(corner.x / ROAD_CELL_M)}:${Math.floor(corner.z / ROAD_CELL_M)}`) ?? [];
    return nearby.some((segment) => {
      const t = Math.max(0, Math.min(1, ((corner.x - segment.ax) * segment.dx + (corner.z - segment.az) * segment.dz) / segment.len2));
      return Math.hypot(corner.x - (segment.ax + segment.dx * t), corner.z - (segment.az + segment.dz * t)) <= segment.half + 0.15;
    });
  });
}

function runFor(seed: number, dt: number, seconds: number, player: { x: number; z: number; flying: boolean }) {
  const sim = createTrafficSim(roads, { seed });
  const driving = sim.cars.filter((car) => !car.parked);
  expect(driving.length).toBeGreaterThan(5);
  expect(sim.cyclists.length).toBe(0);
  const steps = Math.round(seconds / dt);
  const window = Math.round(20 / dt);
  const history = driving.map(() => [] as { x: number; z: number }[]);
  for (let step = 0; step < steps; step++) {
    const before = driving.map((car) => ({ x: car.x, z: car.z, yaw: car.yaw, respawns: car.respawns }));
    sim.step(dt, player);
    for (let i = 0; i < driving.length; i++) {
      const car = driving[i]!;
      const was = before[i]!;
      if (!onCarriagewayOutline(car)) expect(onCarriagewayOutline(car)).toBe(true);
      const moved = Math.hypot(car.x - was.x, car.z - was.z);
      if (car.respawns === was.respawns) {
        if (!(moved < car.speed * dt + 0.35)) expect(moved).toBeLessThan(car.speed * dt + 0.35);
        if (!(Math.abs(wrapPi(car.yaw - was.yaw)) < 0.22)) expect(Math.abs(wrapPi(car.yaw - was.yaw))).toBeLessThan(0.22);
      }
      const trail = history[i]!;
      trail.push({ x: car.x, z: car.z });
      if (trail.length > window) trail.shift();
      if (trail.length === window && car.respawns === was.respawns) {
        const first = trail[0]!;
        const advanced = Math.hypot(car.x - first.x, car.z - first.z);
        if (!(advanced >= 4)) expect(advanced).toBeGreaterThanOrEqual(4);
      }
    }
  }
}

function runFiveMinutes(seed: number, dt: number, player: { x: number; z: number; flying: boolean }) {
  const sim = createTrafficSim(roads, { seed });
  const driving = sim.cars.filter((car) => !car.parked);
  expect(driving.length).toBeGreaterThan(5);
  expect(sim.cyclists.length).toBe(0);
  const steps = Math.round(300 / dt);
  const window = Math.round(20 / dt);
  const history = driving.map(() => [] as { x: number; z: number; s: number }[]);
  let coreSum = 0;
  let samples = 0;
  let through = 0;
  const seenRing = driving.map(() => false);
  const ringTravel = driving.map(() => 0);
  const entered = driving.map(() => false);
  let prevAngle = driving.map(() => 0);

  for (let step = 0; step < steps; step++) {
    const before = driving.map((car) => ({ x: car.x, z: car.z, yaw: car.yaw, s: car.s, respawns: car.respawns }));
    sim.step(dt, player);
    let core = 0;
    for (let i = 0; i < driving.length; i++) {
      const car = driving[i]!;
      const was = before[i]!;
      if (!onCarriagewayOutline(car)) expect(onCarriagewayOutline(car)).toBe(true);
      const moved = Math.hypot(car.x - was.x, car.z - was.z);
      const respawned = car.respawns !== was.respawns;
      if (!respawned) {
        if (!(moved < car.speed * dt + 0.35)) expect(moved).toBeLessThan(car.speed * dt + 0.35);
        const forward = { x: -Math.sin(was.yaw), z: -Math.cos(was.yaw) };
        const along = (car.x - was.x) * forward.x + (car.z - was.z) * forward.z;
        if (moved > 0.02 && !(along > -0.05)) expect(along).toBeGreaterThan(-0.05);
        if (!(Math.abs(wrapPi(car.yaw - was.yaw)) < 0.22)) expect(Math.abs(wrapPi(car.yaw - was.yaw))).toBeLessThan(0.22);
      }
      if (car.speed > 0.4 && Math.hypot(car.x - ROUNDABOUT_ISLAND.x, car.z - ROUNDABOUT_ISLAND.z) < 150) core += 1;
      const ringDist = Math.hypot(car.x - ROUNDABOUT_ISLAND.x, car.z - ROUNDABOUT_ISLAND.z);
      const onRing = ringDist < ROUNDABOUT_OUTER_R + 0.4 && ringDist > 7.4;
      const angle = Math.atan2(car.z - ROUNDABOUT_ISLAND.z, car.x - ROUNDABOUT_ISLAND.x);
      if (onRing) {
        if (!seenRing[i]) {
          seenRing[i] = true;
          entered[i] = true;
          ringTravel[i] = 0;
        } else {
          const delta = wrapPi(angle - prevAngle[i]!);
          if (!(delta < 0.08)) expect(delta).toBeLessThan(0.08);
          ringTravel[i] += Math.abs(delta) * ROUNDABOUT_LANE_R;
        }
        prevAngle[i] = angle;
      } else if (seenRing[i]) {
        seenRing[i] = false;
        if (entered[i] && ringTravel[i]! > 4) {
          if (!(ringTravel[i]! / (Math.PI * 2 * ROUNDABOUT_LANE_R) <= 1.05)) {
            expect(ringTravel[i]! / (Math.PI * 2 * ROUNDABOUT_LANE_R)).toBeLessThanOrEqual(1.05);
          }
          through += 1;
        }
      }
      const trail = history[i]!;
      trail.push({ x: car.x, z: car.z, s: car.s });
      if (trail.length > window) trail.shift();
      if (trail.length === window && !respawned) {
        const first = trail[0]!;
        const advanced = Math.hypot(car.x - first.x, car.z - first.z);
        if (!(advanced >= 4)) expect(advanced).toBeGreaterThanOrEqual(4);
      }
    }
    for (let i = 0; i < sim.cars.length; i++) {
      for (let j = i + 1; j < sim.cars.length; j++) {
        const a = sim.cars[i]!;
        const b = sim.cars[j]!;
        if (Math.hypot(a.x - b.x, a.z - b.z) < 8 && overlaps(a, b)) expect(overlaps(a, b)).toBe(false);
      }
    }
    if (step % Math.max(1, Math.round(1 / dt)) === 0) {
      coreSum += core;
      samples += 1;
    }
  }

  expect(through).toBeGreaterThan(0);
  expect(coreSum / samples).toBeGreaterThanOrEqual(3);
  return sim;
}

describe("Verkehrssimulation", () => {
  it("fährt fünf Minuten bei 30 fps ohne Stau", () => {
    runFiveMinutes(TRAFFIC_SEED, 1 / 30, besideStart());
  }, 40_000);

  it("hält die bisher klemmenden Startwerte und einen kurzen Lauf bei 60 fps frei", () => {
    const player = besideStart();
    for (const seed of [2, 707, 1515, 1919]) runFor(seed, 0.1, 90, player);
    runFor(TRAFFIC_SEED, 1 / 60, 45, player);
  }, 40_000);

  it("lässt den Verkehr weiterfahren, nachdem der Spieler den Start 60 s blockiert hat", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const player = { x: START_OFFSET_X, z: START_OFFSET_Z, flying: false };
    for (let i = 0; i < 30 * 60; i++) sim.step(1 / 30, player);
    const away = { x: START_OFFSET_X + 80, z: START_OFFSET_Z + 80, flying: false };
    const driving = sim.cars.filter((car) => !car.parked);
    const history = driving.map(() => [] as { x: number; z: number }[]);
    for (let step = 0; step < 30 * 50; step++) {
      sim.step(1 / 30, away);
      for (let i = 0; i < driving.length; i++) {
        const car = driving[i]!;
        const trail = history[i]!;
        trail.push({ x: car.x, z: car.z });
        if (trail.length > 30 * 20) trail.shift();
        if (trail.length === 30 * 20) {
          const first = trail[0]!;
          const advanced = Math.hypot(car.x - first.x, car.z - first.z);
          if (!(advanced >= 4)) expect(advanced).toBeGreaterThanOrEqual(4);
        }
      }
    }
  }, 20_000);

  it("schickt versetzte Paare aus verschiedenen Zufahrten durch den Kreisel", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const pairs = [
      [0, 2],
      [1, 4],
      [3, 5],
    ] as const;
    for (const [routeA, routeB] of pairs) {
      const first = sim.cars.find((car) => !car.parked && car.routeId === routeA)!;
      const second = sim.cars.find((car) => !car.parked && car.routeId === routeB)!;
      const a = sim.routes[routeA]!;
      const b = sim.routes[routeB]!;
      for (const car of sim.cars) {
        if (car.parked || car === first || car === second) continue;
        const route = sim.routes[car.routeId]!;
        sim.placeOnRoute(car, car.routeId, Math.max(2, route.length - 6), 0);
      }
      sim.placeOnRoute(first, routeA, a.ringStart - 36, 8);
      sim.placeOnRoute(second, routeB, b.ringStart - 22, 8);
      let firstThrough = false;
      let secondThrough = false;
      for (let i = 0; i < 540; i++) {
        sim.step(1 / 30, null);
        if (first.s > a.ringEnd + 8) firstThrough = true;
        if (second.s > b.ringEnd + 8) secondThrough = true;
      }
      expect(firstThrough).toBe(true);
      expect(secondThrough).toBe(true);
    }
  });

  it("fährt jede Strecke im Kreisel gegen den Uhrzeigersinn", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    expect(sim.routes).toHaveLength(6);
    for (const route of sim.routes) {
      let signed = 0;
      let prev: number | null = null;
      for (let s = route.ringStart; s <= route.ringEnd; s += 1) {
        const point = route.pointAt(s);
        const angle = Math.atan2(point.z - ROUNDABOUT_ISLAND.z, point.x - ROUNDABOUT_ISLAND.x);
        if (prev !== null) signed += wrapPi(angle - prev);
        prev = angle;
      }
      expect(signed).toBeLessThan(-0.4);
    }
  });

  it("hält weder 2,8 m rechts noch 3,4 m links der Spurmitte an", () => {
    for (const side of [2.8, -3.4]) {
      const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
      const car = sim.cars.find((item) => !item.parked && item.routeId === 0)!;
      sim.placeOnRoute(car, 0, 36, 10);
      const pose = sim.routes[0]!.pointAt(58);
      const right = { x: Math.cos(pose.yaw), z: -Math.sin(pose.yaw) };
      const player = { x: pose.x + right.x * side, z: pose.z + right.z * side, flying: false };
      let moved = 0;
      for (let i = 0; i < 60; i++) {
        const x = car.x;
        const z = car.z;
        sim.step(1 / 30, player);
        moved += Math.hypot(car.x - x, car.z - z);
      }
      expect(moved).toBeGreaterThan(12);
      expect(car.speed).toBeGreaterThan(4);
    }
  });

  it("fährt nach dem Kreisel wieder etwa 45 km/h", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const car = sim.cars.find((item) => !item.parked && item.routeId === 0)!;
    const route = sim.routes[0]!;
    for (const other of sim.cars) {
      if (other.parked || other === car) continue;
      const otherRoute = sim.routes[other.routeId]!;
      sim.placeOnRoute(other, other.routeId, Math.max(2, otherRoute.length - 8), 0);
    }
    sim.placeOnRoute(car, 0, route.ringEnd + 36, 25 / 3.6);
    for (let i = 0; i < 90; i++) sim.step(1 / 30, null);
    expect(car.s).toBeGreaterThan(route.ringEnd + 20);
    expect(car.speed).toBeGreaterThan(11);
  });

  it("setzt Autos erst mindestens 150 m vom Spieler entfernt neu ein", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const car = sim.cars.find((item) => !item.parked && item.routeId === 0)!;
    const route = sim.routes[0]!;
    sim.placeOnRoute(car, 0, route.length - 1.2, 8);
    const end = route.pointAt(route.length);
    const player = { x: end.x + 100, z: end.z, flying: false };
    expect(Math.hypot(end.x - player.x, end.z - player.z)).toBeLessThan(150);
    for (let i = 0; i < 20; i++) sim.step(1 / 30, player);
    expect(car.respawns).toBe(0);
    expect(car.s).toBeGreaterThan(route.length - 2);
  });

  it("verteilt die Startplätze weiterer Startwerte weiter als 4 m", () => {
    const first = createTrafficSim(roads, { seed: 2, park: false });
    const second = createTrafficSim(roads, { seed: 707, park: false });
    const a = first.cars.filter((car) => !car.parked);
    const b = second.cars.filter((car) => !car.parked);
    expect(a).toHaveLength(b.length);
    const spread = a.some((car, index) => Math.abs(car.s - b[index]!.s) > 4);
    expect(spread).toBe(true);
  });

  it("führt alle sechs Strecken mit Bögen von mindestens 6 m in den Kreisel", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    expect(sim.routes).toHaveLength(6);
    for (const route of sim.routes) {
      let worst = 0;
      for (let s = route.ringStart - 16; s < route.ringEnd + 16; s += 0.5) {
        const turn = Math.abs(wrapPi(route.pointAt(s + 2).yaw - route.pointAt(s).yaw));
        worst = Math.max(worst, turn);
      }
      expect(worst).toBeLessThan(2 / 6 + 0.04);
    }
  });

  it("setzt die Kirchenhaltestelle auf die Position von main", () => {
    const church = busStops(roads).find((stop) => stop.name === "Kirche");
    expect(church).toBeTruthy();
    expect(church!.x).toBeCloseTo(-87.3068, 3);
    expect(church!.z).toBeCloseTo(2.831, 3);
  });

  it("hält vor dem Spieler in einer Kurve mit mindestens 2 m", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const car = sim.cars.find((item) => !item.parked && item.routeId === 0)!;
    const route = sim.routes[car.routeId]!;
    let curveS = 40;
    let bestTurn = 0;
    for (let s = 16; s < route.length - 16; s += 2) {
      const turn = Math.abs(wrapPi(route.pointAt(s + 6).yaw - route.pointAt(s - 6).yaw));
      if (turn > bestTurn) {
        bestTurn = turn;
        curveS = s;
      }
    }
    expect(bestTurn).toBeGreaterThan(0.2);
    sim.placeOnRoute(car, car.routeId, Math.max(2, curveS - 28), 8);
    const stand = route.pointAt(curveS);
    const player = { x: stand.x, z: stand.z, flying: false };
    let minGap = Infinity;
    for (let i = 0; i < 90; i++) {
      sim.step(1 / 30, player);
      const gap = Math.hypot(car.x - player.x, car.z - player.z) - carSpec(car.kind).length * 0.5;
      minGap = Math.min(minGap, gap);
    }
    expect(minGap).toBeGreaterThanOrEqual(2);
    expect(car.speed).toBeLessThan(0.15);
    const nearExample = route.pointAt(
      (() => {
        let best = 0;
        let dist = Infinity;
        for (let s = 0; s < route.length; s += 1) {
          const point = route.pointAt(s);
          const d = Math.hypot(point.x - 9, point.z - 50);
          if (d < dist) {
            dist = d;
            best = s;
          }
        }
        return best;
      })(),
    );
    expect(Math.hypot(nearExample.x - 9, nearExample.z - 50)).toBeLessThan(9);
  });

  it("fährt nicht durch den Spieler am Start", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const player = { x: START_OFFSET_X, z: START_OFFSET_Z, flying: false };
    for (let i = 0; i < 30 * 25; i++) {
      sim.step(1 / 30, player);
      for (const car of sim.cars) {
        if (car.parked) continue;
        const route = sim.routes[car.routeId]!;
        let laneDist = Infinity;
        for (let s = 0; s < route.length; s += 1) {
          const point = route.pointAt(s);
          laneDist = Math.min(laneDist, Math.hypot(point.x - player.x, point.z - player.z));
        }
        if (laneDist >= 1.85) {
          const spec = carSpec(car.kind);
          const localX = (player.x - car.x) * Math.cos(car.yaw) - (player.z - car.z) * Math.sin(car.yaw);
          const localZ = (player.x - car.x) * -Math.sin(car.yaw) + (player.z - car.z) * -Math.cos(car.yaw);
          const overlap = Math.abs(localX) < spec.width * 0.5 && Math.abs(localZ) < spec.length * 0.5;
          expect(overlap).toBe(false);
          continue;
        }
        const gap = Math.hypot(car.x - player.x, car.z - player.z) - carSpec(car.kind).length * 0.5;
        if (gap < 6) expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("ignoriert nur echten Flug und den Spieler neben der Fahrbahn", () => {
    const flying = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const walker = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const hop = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const flyCar = flying.cars.find((item) => !item.parked)!;
    const walkCar = walker.cars.find((item) => !item.parked)!;
    const hopCar = hop.cars.find((item) => !item.parked)!;
    flying.placeOnRoute(flyCar, flyCar.routeId, 30, 10);
    walker.placeOnRoute(walkCar, walkCar.routeId, 30, 10);
    hop.placeOnRoute(hopCar, hopCar.routeId, 30, 10);
    const flyPose = flying.routes[flyCar.routeId]!.pointAt(58);
    const walkPose = walker.routes[walkCar.routeId]!.pointAt(48);
    const hopPose = hop.routes[hopCar.routeId]!.pointAt(58);
    const side = { x: Math.cos(walkPose.yaw), z: -Math.sin(walkPose.yaw) };
    const flyPlayer = { x: flyPose.x, z: flyPose.z, flying: true };
    const walkPlayer = { x: walkPose.x + side.x * (walkPose.half + 1.6), z: walkPose.z + side.z * (walkPose.half + 1.6), flying: false };
    const hopPlayer = { x: hopPose.x, z: hopPose.z, flying: false };
    let flyMoved = 0;
    let walkMoved = 0;
    for (let i = 0; i < 90; i++) {
      const fx = flyCar.x;
      const fz = flyCar.z;
      const wx = walkCar.x;
      const wz = walkCar.z;
      flying.step(1 / 30, flyPlayer);
      walker.step(1 / 30, walkPlayer);
      hop.step(1 / 30, hopPlayer);
      flyMoved += Math.hypot(flyCar.x - fx, flyCar.z - fz);
      walkMoved += Math.hypot(walkCar.x - wx, walkCar.z - wz);
    }
    expect(flyMoved).toBeGreaterThan(12);
    expect(walkMoved).toBeGreaterThan(12);
    expect(hopCar.speed).toBeLessThan(0.2);
  });

  it("lässt an einer zusammenlaufenden Strecke nur ein Auto durch", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const merge = sim.merges[0]!;
    const first = sim.cars.find((car) => !car.parked && car.routeId === merge.routeA)!;
    const second = sim.cars.find((car) => !car.parked && car.routeId === merge.routeB && car !== first)!;
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    let back = 22;
    while (back < 80) {
      const a = sim.routes[merge.routeA]!.pointAt(merge.sA - back);
      const b = sim.routes[merge.routeB]!.pointAt(merge.sB - back);
      if (Math.hypot(a.x - b.x, a.z - b.z) > 12) break;
      back += 4;
    }
    sim.placeOnRoute(first, merge.routeA, merge.sA - back, 8);
    sim.placeOnRoute(second, merge.routeB, merge.sB - back, 8);
    let bothInside = false;
    let firstThrough = false;
    let secondThrough = false;
    for (let i = 0; i < 180; i++) {
      sim.step(0.1, null);
      const aIn = first.s > merge.sA - 2 && first.s < merge.sA + 8;
      const bIn = second.s > merge.sB - 2 && second.s < merge.sB + 8;
      if (aIn && bIn) bothInside = true;
      if (first.s > merge.sA + 10) firstThrough = true;
      if (second.s > merge.sB + 10) secondThrough = true;
    }
    expect(bothInside).toBe(false);
    expect(firstThrough || secondThrough).toBe(true);
  });

  it("lässt den Kreisel vor dem einfahrenden Auto", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const entry = sim.routes.find((route) => route.ringStart > 20)!;
    const ringRoute = [...sim.routes]
      .filter((route) => route.id !== entry.id && route.ringStart > 20)
      .sort((a, b) => b.ringEnd - b.ringStart - (a.ringEnd - a.ringStart))[0]!;
    const approach = sim.cars.find((car) => !car.parked && car.routeId === entry.id)!;
    const ring = sim.cars.find((car) => !car.parked && car.routeId === ringRoute.id)!;
    sim.placeOnRoute(approach, entry.id, entry.ringStart - 18, 7);
    sim.placeOnRoute(ring, ringRoute.id, ringRoute.ringStart + 2, 6);
    const approachBefore = Math.hypot(approach.x - ROUNDABOUT_ISLAND.x, approach.z - ROUNDABOUT_ISLAND.z);
    expect(approachBefore).toBeGreaterThan(ROUNDABOUT_OUTER_R);
    let ringArrived = false;
    for (let i = 0; i < 40; i++) {
      sim.step(0.1, null);
      const ringDist = Math.hypot(ring.x - ROUNDABOUT_ISLAND.x, ring.z - ROUNDABOUT_ISLAND.z);
      const approachDist = Math.hypot(approach.x - ROUNDABOUT_ISLAND.x, approach.z - ROUNDABOUT_ISLAND.z);
      if (ringDist < ROUNDABOUT_OUTER_R && approachDist > ROUNDABOUT_OUTER_R - 0.2) ringArrived = true;
      if (!ringArrived) expect(approachDist).toBeGreaterThan(ROUNDABOUT_OUTER_R - 0.6);
    }
    expect(ringArrived).toBe(true);
    expect(Math.hypot(approach.x - ROUNDABOUT_ISLAND.x, approach.z - ROUNDABOUT_ISLAND.z)).toBeGreaterThan(ROUNDABOUT_OUTER_R - 1.2);
  });

  it("hält das Rad am Umriss eines Autos, ohne dass das Auto schiebt", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const car = sim.cars.find((item) => item.parked) ?? sim.cars[0]!;
    const before = { x: car.x, z: car.z };
    const ride = { x: car.x, z: car.z, mode: "ground" as const };
    const held = holdPlayerAgainstCars(ride, sim.cars);
    expect(held.x === car.x && held.z === car.z).toBe(false);
    const spec = carSpec(car.kind);
    const localX = (held.x - car.x) * Math.cos(car.yaw) - (held.z - car.z) * Math.sin(car.yaw);
    const localZ = (held.x - car.x) * -Math.sin(car.yaw) + (held.z - car.z) * -Math.cos(car.yaw);
    const outside = Math.abs(localX) >= spec.width * 0.5 - 0.02 || Math.abs(localZ) >= spec.length * 0.5 - 0.02;
    expect(outside).toBe(true);
    expect(car.x).toBe(before.x);
    expect(car.z).toBe(before.z);
    const flying = holdPlayerAgainstCars({ x: car.x, z: car.z, mode: "fly" }, sim.cars);
    expect(flying.x).toBe(car.x);
    expect(flying.z).toBe(car.z);
  });

  it("parkt nur auf gezeichneten Buchten und lässt Zebrastreifen, Einmündungen und Haltestellen frei", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const parked = sim.cars.filter((car) => car.parked);
    expect(parked.length).toBeGreaterThan(0);
    expect(parked.length).toBeLessThanOrEqual(28);
    const stops = busStops(roads);
    expect(stops.some((stop) => stop.name === "Bechen Mitte")).toBe(true);
    expect(stops.length).toBeGreaterThanOrEqual(2);
    for (const car of parked) {
      expect(car.speed).toBe(0);
      expect(blockedSpot(car.x, car.z)).toBe(false);
      for (const corner of carCorners(car.x, car.z, car.yaw, car.kind)) {
        expect(parkingBayContains(roads, corner.x, corner.z)).toBe(true);
        expect(Math.hypot(corner.x - ROUNDABOUT_ISLAND.x, corner.z - ROUNDABOUT_ISLAND.z)).toBeGreaterThan(ROUNDABOUT_OUTER_R + 2.4);
        expect(inZebraMarkingClearZone(corner.x, corner.z)).toBe(false);
        for (const stop of stops) {
          expect(Math.hypot(corner.x - stop.x, corner.z - stop.z)).toBeGreaterThan(6);
        }
      }
      const junction = roads.some((road, roadIndex) => {
        if (road.pts.length < 2) return false;
        const ends = [road.pts[0]!, road.pts[road.pts.length - 1]!];
        return ends.some((end) => {
          if (Math.hypot(end[0] - car.x, end[1] - car.z) >= 8) return false;
          return roads.some((other, otherIndex) => {
            if (otherIndex === roadIndex || other.pts.length < 2) return false;
            return other.pts.some((point) => Math.hypot(point[0] - end[0], point[1] - end[1]) < 1.2);
          });
        });
      });
      expect(junction).toBe(false);
    }
  });
});
