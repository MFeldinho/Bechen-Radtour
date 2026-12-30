import type { RoadFeature } from "../game/worldData";
import { carSpec } from "./carSize";
import { busStops } from "./busStops";
import { parkingBayContains, roadHasParkingBay } from "./parkingBay";
import { roadHalfWidth } from "./roadWidth";
import { blockedSpot } from "./roadside";
import { ROUNDABOUT_ARC_ISLAND, isRoundaboutArc } from "./roundaboutArc";
import { inZebraMarkingClearZone } from "./zebra";

export const TRAFFIC_SEED = 0x5eed;
export const PLAYER_SIGHT_M = 190;
export const STOP_GAP_M = 2.2;
export { parkingBayContains };

const ISLAND = ROUNDABOUT_ARC_ISLAND;
const OUTER_R = 13.4;
const LANE_R = 10.15;
const MAIN_SPEED = 12.6;
const RING_SPEED = 7.4;
const ACCEL = 2.6;
const BRAKE = 9.5;
const CYCLIST_SPEED = 4.3;

export interface SimPlayer {
  x: number;
  z: number;
  flying: boolean;
}

export interface RoutePoint {
  x: number;
  z: number;
  yaw: number;
  half: number;
  ring: boolean;
}

export interface TrafficRoute {
  id: number;
  name: string;
  length: number;
  ringStart: number;
  ringEnd: number;
  pointAt: (s: number) => RoutePoint;
}

export interface SimCar {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  kind: number;
  parked: boolean;
  length: number;
  width: number;
  half: number;
  routeId: number;
  s: number;
  respawns: number;
  braking: boolean;
}

export interface SimCyclist {
  x: number;
  z: number;
  yaw: number;
  routeId: number;
  s: number;
}

export interface MergeZone {
  routeA: number;
  routeB: number;
  sA: number;
  sB: number;
}

interface Sample {
  x: number;
  z: number;
  yaw: number;
  half: number;
  ring: boolean;
  s: number;
}

interface BuiltRoute {
  id: number;
  name: string;
  samples: Sample[];
  length: number;
  ringStart: number;
  ringEnd: number;
}

function yawOf(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

function wrapPi(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function carCorners(x: number, z: number, yaw: number, kind: number): { x: number; z: number }[] {
  const spec = carSpec(kind);
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  const corners: { x: number; z: number }[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      corners.push({
        x: x + right.x * sx * spec.width * 0.5 + forward.x * sz * spec.length * 0.5,
        z: z + right.z * sx * spec.width * 0.5 + forward.z * sz * spec.length * 0.5,
      });
    }
  }
  return corners;
}

function boxesOverlap(
  x: number,
  z: number,
  yaw: number,
  kind: number,
  other: { x: number; z: number; yaw: number; kind: number },
): boolean {
  const a = carCorners(x, z, yaw, kind);
  const b = carCorners(other.x, other.z, other.yaw, other.kind);
  const axes = [
    { x: Math.cos(yaw), z: -Math.sin(yaw) },
    { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    { x: Math.cos(other.yaw), z: -Math.sin(other.yaw) },
    { x: -Math.sin(other.yaw), z: -Math.cos(other.yaw) },
  ];
  for (const axis of axes) {
    let aMin = Infinity;
    let aMax = -Infinity;
    let bMin = Infinity;
    let bMax = -Infinity;
    for (const point of a) {
      const d = point.x * axis.x + point.z * axis.z;
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const point of b) {
      const d = point.x * axis.x + point.z * axis.z;
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (aMax + 0.25 < bMin || bMax + 0.25 < aMin) return false;
  }
  return true;
}

function distToIsland(x: number, z: number): number {
  return Math.hypot(x - ISLAND.x, z - ISLAND.z);
}

function chainRoad(roads: RoadFeature[], match: (road: RoadFeature) => boolean): [number, number][] {
  const segs = roads
    .filter(
      (road) =>
        match(road) &&
        road.pts.length >= 2 &&
        !isRoundaboutArc(road) &&
        ["primary", "primary_link", "secondary"].includes(road.type),
    )
    .map((road) => road.pts);
  if (segs.length === 0) return [];
  const used = new Set<number>();
  let best = 0;
  let bestDist = -1;
  let reverse = false;
  segs.forEach((pts, index) => {
    const d0 = distToIsland(pts[0]![0], pts[0]![1]);
    const d1 = distToIsland(pts[pts.length - 1]![0], pts[pts.length - 1]![1]);
    if (d0 > bestDist) {
      bestDist = d0;
      best = index;
      reverse = false;
    }
    if (d1 > bestDist) {
      bestDist = d1;
      best = index;
      reverse = true;
    }
  });
  const start = reverse ? [...segs[best]!].reverse() : [...segs[best]!];
  used.add(best);
  const line = start;
  let guard = 0;
  while (guard++ < 40) {
    const tip = line[line.length - 1]!;
    if (distToIsland(tip[0], tip[1]) < OUTER_R + 1) break;
    let found = -1;
    let flip = false;
    let bestGap = 8;
    segs.forEach((pts, index) => {
      if (used.has(index)) return;
      const g0 = Math.hypot(pts[0]![0] - tip[0], pts[0]![1] - tip[1]);
      const g1 = Math.hypot(pts[pts.length - 1]![0] - tip[0], pts[pts.length - 1]![1] - tip[1]);
      if (g0 < bestGap) {
        bestGap = g0;
        found = index;
        flip = false;
      }
      if (g1 < bestGap) {
        bestGap = g1;
        found = index;
        flip = true;
      }
    });
    if (found < 0) break;
    used.add(found);
    const next = flip ? [...segs[found]!].reverse() : segs[found]!;
    for (let i = 1; i < next.length; i++) line.push(next[i]!);
  }
  return line;
}

function densify(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    const n = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  const last = pts[pts.length - 1];
  if (last) out.push(last);
  return out;
}

function trimFar(pts: [number, number][], maxDist: number): [number, number][] {
  const start = pts.findIndex((point) => distToIsland(point[0], point[1]) <= maxDist);
  if (start < 0) return pts;
  return pts.slice(start);
}

function trimNearRing(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const point of pts) {
    out.push(point);
    if (distToIsland(point[0], point[1]) < OUTER_R + 2 && out.length > 2) break;
  }
  return out;
}

function laneOffset(pts: [number, number][], half: number): { x: number; z: number; yaw: number }[] {
  const dense = densify(pts, 2);
  const lane = Math.min(half * 0.48, half - 1.15);
  const out: { x: number; z: number; yaw: number }[] = [];
  for (let i = 0; i < dense.length; i++) {
    const prev = dense[Math.max(0, i - 1)]!;
    const next = dense[Math.min(dense.length - 1, i + 1)]!;
    const yaw = yawOf(next[0] - prev[0], next[1] - prev[1]);
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    out.push({ x: dense[i]![0] + right.x * lane, z: dense[i]![1] + right.z * lane, yaw });
  }
  return out;
}

function ringAngle(x: number, z: number): number {
  return Math.atan2(z - ISLAND.z, x - ISLAND.x);
}

function ccwDelta(from: number, to: number): number {
  let delta = from - to;
  while (delta < 0) delta += Math.PI * 2;
  while (delta >= Math.PI * 2) delta -= Math.PI * 2;
  return delta;
}

function appendRing(samples: Sample[], from: { x: number; z: number }, to: { x: number; z: number }, half: number): void {
  const a0 = ringAngle(from.x, from.z);
  const a1 = ringAngle(to.x, to.z);
  const sweep = Math.max(0.35, ccwDelta(a0, a1));
  const steps = Math.max(6, Math.ceil(sweep * LANE_R / 1.6));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ang = a0 - sweep * t;
    const x = ISLAND.x + Math.cos(ang) * LANE_R;
    const z = ISLAND.z + Math.sin(ang) * LANE_R;
    const nang = ang - 0.05;
    const yaw = yawOf(Math.cos(nang) - Math.cos(ang), Math.sin(nang) - Math.sin(ang));
    samples.push({ x, z, yaw, half, ring: true, s: 0 });
  }
  const last = samples[samples.length - 1]!;
  const exitDist = Math.hypot(to.x - last.x, to.z - last.z);
  const exitSteps = Math.max(2, Math.ceil(exitDist / 1.2));
  for (let i = 1; i <= exitSteps; i++) {
    const t = i / exitSteps;
    const x = last.x + (to.x - last.x) * t;
    const z = last.z + (to.z - last.z) * t;
    samples.push({ x, z, yaw: yawOf(to.x - last.x, to.z - last.z), half, ring: distToIsland(x, z) < OUTER_R + 0.3, s: 0 });
  }
}

function finishRoute(id: number, name: string, raw: Sample[], half: number): BuiltRoute {
  const samples: Sample[] = [];
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    const point = raw[i]!;
    if (i > 0) s += Math.hypot(point.x - raw[i - 1]!.x, point.z - raw[i - 1]!.z);
    const prev = raw[Math.max(0, i - 1)]!;
    const next = raw[Math.min(raw.length - 1, i + 1)]!;
    samples.push({
      x: point.x,
      z: point.z,
      yaw: yawOf(next.x - prev.x, next.z - prev.z),
      half,
      ring: point.ring && Math.abs(distToIsland(point.x, point.z) - LANE_R) < 2.2,
      s,
    });
  }
  const ringStart = samples.find((point) => point.ring)?.s ?? samples.length;
  const ringEnd = [...samples].reverse().find((point) => point.ring)?.s ?? 0;
  return { id, name, samples, length: s, ringStart, ringEnd };
}

function buildRoutes(roads: RoadFeature[]): BuiltRoute[] {
  const south = chainRoad(roads, (road) => road.name === "Kölner Straße" && road.pts.some((point) => point[1] > 20));
  const northEast = chainRoad(
    roads,
    (road) => road.name === "Kölner Straße" && road.pts.some((point) => point[0] > 40 && point[1] < -20),
  );
  const west = chainRoad(roads, (road) => road.name === "Odenthaler Straße");
  const arms = [
    { name: "Kölner Süd", pts: south, half: 3.6 },
    { name: "Kölner Nordost", pts: northEast, half: 3.6 },
    { name: "Odenthaler", pts: west, half: 3.2 },
  ].filter((arm) => arm.pts.length > 4);

  const routes: BuiltRoute[] = [];
  let id = 0;
  for (let i = 0; i < arms.length; i++) {
    for (let j = 0; j < arms.length; j++) {
      if (i === j) continue;
      const inbound = arms[i]!;
      const outbound = arms[j]!;
      const inLine = trimNearRing(trimFar(inbound.pts, 300));
      const outLine = [...trimNearRing(trimFar(outbound.pts, 300))].reverse();
      if (inLine.length < 4 || outLine.length < 4) continue;
      const inLane = laneOffset(inLine, inbound.half);
      const outLane = laneOffset(outLine, outbound.half);
      const raw: Sample[] = [];
      for (const point of inLane) {
        if (distToIsland(point.x, point.z) < OUTER_R + 1.2) break;
        raw.push({ ...point, half: inbound.half, ring: false, s: 0 });
      }
      const entry = raw[raw.length - 1];
      const exit = outLane.find((point) => distToIsland(point.x, point.z) > OUTER_R + 1.2) ?? outLane[0]!;
      if (!entry) continue;
      appendRing(raw, entry, exit, inbound.half);
      let started = false;
      for (const point of outLane) {
        if (!started && distToIsland(point.x, point.z) < OUTER_R + 1.2) continue;
        started = true;
        raw.push({ ...point, half: outbound.half, ring: false, s: 0 });
      }
      if (raw.length < 12) continue;
      routes.push(finishRoute(id, `${inbound.name} → ${outbound.name}`, raw, inbound.half));
      id += 1;
    }
  }
  return routes;
}

function pointOn(route: BuiltRoute, s: number): RoutePoint {
  const clamped = Math.max(0, Math.min(route.length, s));
  const samples = route.samples;
  let lo = 1;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.s < clamped) lo = mid + 1;
    else hi = mid;
  }
  const i = lo;
  const b = samples[Math.min(samples.length - 1, i)]!;
  const a = samples[Math.max(0, i - 1)]!;
  const span = Math.max(1e-4, b.s - a.s);
  const t = (clamped - a.s) / span;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    yaw: a.yaw + wrapPi(b.yaw - a.yaw) * t,
    half: a.half,
      ring: (a.ring || b.ring) && Math.abs(distToIsland(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) - LANE_R) < 2.2,
  };
}

function findMerges(routes: BuiltRoute[]): MergeZone[] {
  const merges: MergeZone[] = [];
  for (let a = 0; a < routes.length; a++) {
    for (let b = a + 1; b < routes.length; b++) {
      const ra = routes[a]!;
      const rb = routes[b]!;
      for (let sa = ra.ringEnd + 8; sa < ra.length - 8; sa += 3) {
        const pa = pointOn(ra, sa);
        for (let sb = rb.ringEnd + 4; sb < rb.length - 8; sb += 3) {
          const pb = pointOn(rb, sb);
          if (!pa.ring && !pb.ring && Math.hypot(pa.x - pb.x, pa.z - pb.z) < 2.4 && Math.abs(wrapPi(pa.yaw - pb.yaw)) < 0.5) {
            merges.push({ routeA: a, routeB: b, sA: sa, sB: sb });
            sa = ra.length;
            break;
          }
        }
      }
    }
  }
  return merges;
}

function junctionEnds(roads: RoadFeature[]): { x: number; z: number }[] {
  const ends: { x: number; z: number }[] = [];
  for (const road of roads) {
    if (road.pts.length < 2 || isRoundaboutArc(road)) continue;
    if (road.pts.length < 2) continue;
    ends.push({ x: road.pts[0]![0], z: road.pts[0]![1] });
    ends.push({ x: road.pts[road.pts.length - 1]![0], z: road.pts[road.pts.length - 1]![1] });
  }
  return ends;
}

export function holdPlayerAgainstCars(
  ride: { x: number; z: number; mode?: string },
  cars: { x: number; z: number; yaw: number; kind: number }[],
): { x: number; z: number; mode?: string } {
  if (ride.mode === "fly") return ride;
  let x = ride.x;
  let z = ride.z;
  let moved = false;
  for (const car of cars) {
    const spec = carSpec(car.kind);
    const right = { x: Math.cos(car.yaw), z: -Math.sin(car.yaw) };
    const forward = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
    const dx = x - car.x;
    const dz = z - car.z;
    const localR = dx * right.x + dz * right.z;
    const localF = dx * forward.x + dz * forward.z;
    const penR = spec.width * 0.5 + 0.35 - Math.abs(localR);
    const penF = spec.length * 0.5 + 0.35 - Math.abs(localF);
    if (penR <= 0 || penF <= 0) continue;
    if (penR < penF) {
      const sign = localR >= 0 ? 1 : -1;
      x += right.x * sign * penR;
      z += right.z * sign * penR;
    } else {
      const sign = localF >= 0 ? 1 : -1;
      x += forward.x * sign * penF;
      z += forward.z * sign * penF;
    }
    moved = true;
  }
  return moved ? { ...ride, x, z } : ride;
}

export function createTrafficSim(
  roads: RoadFeature[],
  options: { seed?: number; park?: boolean; cyclists?: boolean } = {},
) {
  const seed = options.seed ?? TRAFFIC_SEED;
  const rand = mulberry32(seed);
  const built = buildRoutes(roads);
  const merges = findMerges(built);
  const routes: TrafficRoute[] = built.map((route) => ({
    id: route.id,
    name: route.name,
    length: route.length,
    ringStart: route.ringStart,
    ringEnd: route.ringEnd,
    pointAt: (s: number) => pointOn(route, s),
  }));

  const cars: SimCar[] = [];
  const cyclists: SimCyclist[] = [];
  const stops = busStops(roads);
  const ends = junctionEnds(roads);

  const park = options.park !== false;
  if (park) {
    const spots: { x: number; z: number; yaw: number; kind: number }[] = [];
    for (const road of roads) {
      if (!roadHasParkingBay(road) || spots.length >= 28) continue;
      const half = roadHalfWidth(road.type);
      const line = densify(road.pts, 3.2);
      for (let i = 0; i < line.length - 1 && spots.length < 28; i++) {
        const a = line[i]!;
        const b = line[i + 1]!;
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        if (distToIsland(mx, mz) < OUTER_R + 2.4) continue;
        const yaw = yawOf(b[0] - a[0], b[1] - a[1]);
        const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
        for (const side of [-1, 1]) {
          if (spots.length >= 28) break;
          const kind = spots.length % 4;
          const spec = carSpec(kind);
          const off = half + 1.78 + 1.14;
          const x = mx + right.x * side * off;
          const z = mz + right.z * side * off;
          if (blockedSpot(x, z)) continue;
          if (inZebraMarkingClearZone(x, z)) continue;
          if (stops.some((stop) => Math.hypot(stop.x - x, stop.z - z) < 8)) continue;
          if (ends.some((end) => Math.hypot(end.x - x, end.z - z) < 12)) continue;
          if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 7.2)) continue;
          const corners = carCorners(x, z, yaw, kind);
          if (!corners.every((corner) => parkingBayContains(roads, corner.x, corner.z))) continue;
          if (corners.some((corner) => inZebraMarkingClearZone(corner.x, corner.z))) continue;
          spots.push({ x, z, yaw, kind });
          void spec;
        }
      }
    }
    spots.forEach((spot, index) => {
      const spec = carSpec(spot.kind);
      cars.push({
        id: index,
        x: spot.x,
        z: spot.z,
        yaw: spot.yaw,
        speed: 0,
        kind: spot.kind,
        parked: true,
        length: spec.length,
        width: spec.width,
        half: 3.2,
        routeId: -1,
        s: 0,
        respawns: 0,
        braking: false,
      });
    });
  }

  const drivingTarget = Math.max(built.length, 12);
  const clearOfCars = (x: number, z: number): boolean =>
    cars.every((other) => Math.hypot(other.x - x, other.z - z) > 9);
  for (let i = 0; i < drivingTarget; i++) {
    const route = built[i % Math.max(1, built.length)];
    if (!route) break;
    const kind = i % 4;
    const spec = carSpec(kind);
    const slot = Math.floor(i / Math.max(1, built.length));
    let s = slot === 0 ? 10 + rand() * 6 : route.ringEnd + 24 + slot * 28 + rand() * 6;
    let pose = pointOn(route, Math.min(route.length - 4, s));
    for (let n = 0; n < 24 && !clearOfCars(pose.x, pose.z); n++) {
      s += 12;
      pose = pointOn(route, Math.min(route.length - 4, s));
    }
    if (!clearOfCars(pose.x, pose.z)) continue;
    cars.push({
      id: cars.length,
      x: pose.x,
      z: pose.z,
      yaw: pose.yaw,
      speed: MAIN_SPEED * 0.7,
      kind,
      parked: false,
      length: spec.length,
      width: spec.width,
      half: pose.half,
      routeId: route.id,
      s: Math.min(route.length - 4, s),
      respawns: 0,
      braking: false,
    });
  }

  if (options.cyclists !== false) {
    for (let i = 0; i < 8; i++) {
      const route = built[i % Math.max(1, built.length)];
      if (!route) break;
      const s = 90 + i * 36;
      const pose = pointOn(route, Math.min(route.length - 6, s));
      cyclists.push({ x: pose.x, z: pose.z, yaw: pose.yaw, routeId: route.id, s: Math.min(route.length - 6, s) });
    }
  }

  const reserved = new Map<string, number>();

  const gapAheadOnRoute = (car: SimCar, x: number, z: number, otherHalf: number): number => {
    const route = built[car.routeId];
    if (!route) return Infinity;
    let best = Infinity;
    for (let s = car.s + 0.4; s < Math.min(route.length, car.s + 42); s += 1.2) {
      const pose = pointOn(route, s);
      const ahead = (x - car.x) * -Math.sin(car.yaw) + (z - car.z) * -Math.cos(car.yaw);
      if (ahead > 0.4 && Math.hypot(x - pose.x, z - pose.z) < 1.7) {
        best = Math.min(best, s - car.s - car.length * 0.5 - otherHalf);
      }
    }
    return best;
  };

  const aheadGap = (car: SimCar): number => {
    let gap = Infinity;
    for (const other of cars) {
      if (other === car || other.parked) continue;
      if (other.routeId === car.routeId) {
        const delta = other.s - car.s;
        if (delta > 0.2) gap = Math.min(gap, delta - other.length * 0.5 - car.length * 0.5);
      } else {
        gap = Math.min(gap, gapAheadOnRoute(car, other.x, other.z, other.length * 0.5));
      }
    }
    for (const bike of cyclists) {
      if (bike.routeId === car.routeId) {
        const delta = bike.s - car.s;
        if (delta > 0.2) gap = Math.min(gap, delta - 1.1 - car.length * 0.5);
      } else {
        gap = Math.min(gap, gapAheadOnRoute(car, bike.x, bike.z, 1.1));
      }
    }
    return gap;
  };

  const playerGap = (car: SimCar, player: SimPlayer | null): number => {
    if (!player || player.flying) return Infinity;
    const route = built[car.routeId];
    if (!route) return Infinity;
    let best = Infinity;
    for (let s = car.s + 0.5; s < Math.min(route.length, car.s + 36); s += 0.8) {
      const pose = pointOn(route, s);
      const lateral = Math.hypot(player.x - pose.x, player.z - pose.z);
      if (lateral < 1.85) best = Math.min(best, s - car.s - car.length * 0.5);
    }
    return best;
  };

  const zoneKey = (car: SimCar): string | null => {
    const route = built[car.routeId];
    if (!route) return null;
    if (car.s > route.ringStart - 22 && car.s < route.ringEnd + 2) return `ring:${car.routeId}`;
    for (const merge of merges) {
      if (car.routeId === merge.routeA && car.s > merge.sA - 16 && car.s < merge.sA + 10) return `merge:${merge.routeA}:${merge.routeB}`;
      if (car.routeId === merge.routeB && car.s > merge.sB - 16 && car.s < merge.sB + 10) return `merge:${merge.routeA}:${merge.routeB}`;
    }
    return null;
  };

  function step(dt: number, player: SimPlayer | null): void {
    const stepDt = Math.max(0, dt);
    for (const bike of cyclists) {
      const route = built[bike.routeId];
      if (!route) continue;
      bike.s += CYCLIST_SPEED * stepDt;
      if (bike.s >= route.length - 1) bike.s = 4;
      const pose = pointOn(route, bike.s);
      bike.x = pose.x;
      bike.z = pose.z;
      bike.yaw = pose.yaw;
    }

    for (const car of cars) {
      if (car.parked) continue;
      const route = built[car.routeId];
      if (!route) continue;
      const pose = pointOn(route, car.s);
      let target = pose.ring ? RING_SPEED : MAIN_SPEED;
      const gap = aheadGap(car);
      if (gap < 18) target = Math.min(target, Math.max(0, (gap - STOP_GAP_M) * 0.7));
      if (gap < STOP_GAP_M) target = 0;
      const pGap = playerGap(car, player);
      if (pGap < 28) target = Math.min(target, Math.max(0, (pGap - STOP_GAP_M) * 0.45));
      if (pGap < 12) target = 0;

      const selfDist = distToIsland(car.x, car.z);
      if (car.s < route.ringStart && selfDist < 36 && selfDist >= 22) {
        const entry = pointOn(route, route.ringStart);
        const yieldToRing = cars.some((other) => {
          if (other.parked || other === car) return false;
          const otherRoute = built[other.routeId];
          if (!otherRoute) return false;
          const otherDist = distToIsland(other.x, other.z);
          const onRing = other.s >= otherRoute.ringStart && other.s <= otherRoute.ringEnd + 4;
          if (onRing && Math.hypot(other.x - entry.x, other.z - entry.z) < 20) return true;
          const otherApproaching = other.s < otherRoute.ringStart && otherDist < 36;
          return otherApproaching && otherDist < selfDist - 0.4 && Math.hypot(other.x - car.x, other.z - car.z) < 16;
        });
        if (yieldToRing) target = 0;
      }

      const key = zoneKey(car);
      if (key) {
        const holder = reserved.get(key);
        const onRing = car.s >= route.ringStart && car.s <= route.ringEnd;
        if (holder !== undefined && holder !== car.id) target = 0;
        else reserved.set(key, car.id);
        if (onRing) reserved.set(`ring:${car.routeId}`, car.id);
      }

      const before = car.speed;
      if (car.speed < target) car.speed = Math.min(target, car.speed + ACCEL * stepDt);
      else car.speed = Math.max(target, car.speed - BRAKE * stepDt);
      if (car.speed < 0) car.speed = 0;
      car.braking = car.speed < before - 0.02 || (target < before && car.speed > 0.05);

      car.s += car.speed * stepDt;
      if (car.s >= route.length - 0.4) {
        const end = pointOn(route, route.length);
        const start = pointOn(route, 6);
        const hidden =
          !player ||
          (Math.hypot(end.x - player.x, end.z - player.z) > PLAYER_SIGHT_M &&
            Math.hypot(start.x - player.x, start.z - player.z) > PLAYER_SIGHT_M);
        let respawnS = -1;
        for (let s = 6; s < 48; s += 4) {
          const pose = pointOn(route, s);
          const clear = cars.every((other) => other === car || other.parked || Math.hypot(other.x - pose.x, other.z - pose.z) > 10);
          if (clear) {
            respawnS = s;
            break;
          }
        }
        if (hidden && respawnS >= 0) {
          car.s = respawnS;
          car.respawns += 1;
          car.speed = MAIN_SPEED * 0.6;
        } else {
          car.s = route.length - 0.4;
          car.speed = 0;
        }
      }
      const next = pointOn(route, car.s);
      const blocked = cars.some((other) => {
        if (other === car) return false;
        const dx = other.x - next.x;
        const dz = other.z - next.z;
        if (Math.hypot(dx, dz) > 8) return false;
        return boxesOverlap(next.x, next.z, next.yaw, car.kind, other);
      });
      if (blocked) {
        car.s -= car.speed * stepDt;
        car.speed = 0;
        car.braking = true;
        const stay = pointOn(route, car.s);
        car.x = stay.x;
        car.z = stay.z;
        car.yaw = stay.yaw;
        car.half = stay.half;
      } else {
        car.x = next.x;
        car.z = next.z;
        car.yaw = next.yaw;
        car.half = next.half;
      }
    }

    for (const [key, id] of [...reserved.entries()]) {
      const holder = cars.find((car) => car.id === id);
      if (!holder || holder.parked || zoneKey(holder) !== key) reserved.delete(key);
    }
  }

  return {
    cars,
    cyclists,
    routes,
    merges,
    step,
    placeOnRoute(car: SimCar, routeId: number, s: number, speed: number) {
      const route = built[routeId];
      if (!route) return;
      car.routeId = routeId;
      car.s = Math.max(0, Math.min(route.length - 1, s));
      car.speed = speed;
      car.parked = false;
      const pose = pointOn(route, car.s);
      car.x = pose.x;
      car.z = pose.z;
      car.yaw = pose.yaw;
      car.half = pose.half;
    },
    drivingCount() {
      return cars.filter((car) => !car.parked).length;
    },
    parkedCount() {
      return cars.filter((car) => car.parked).length;
    },
    onCarriageway(x: number, z: number) {
      return distToIsland(x, z) < OUTER_R + 0.5 || roads.some((road) => road.pts.length > 1);
    },
  };
}
