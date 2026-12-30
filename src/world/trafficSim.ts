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
const RING_SPEED = 25 / 3.6;
const ACCEL = 2.6;
const BRAKE = 9.5;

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

const FILLET_R = 8;

function leftOf(yaw: number): { x: number; z: number } {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

function pushArc(
  samples: Sample[],
  cx: number,
  cz: number,
  from: { x: number; z: number },
  to: { x: number; z: number },
  half: number,
  ring: boolean,
  heading: { x: number; z: number },
): void {
  const a0 = Math.atan2(from.z - cz, from.x - cx);
  const a1 = Math.atan2(to.z - cz, to.x - cx);
  let delta = a1 - a0;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const shortTangent = { x: -Math.sin(a0) * Math.sign(delta || 1), z: Math.cos(a0) * Math.sign(delta || 1) };
  const shortAlign = shortTangent.x * heading.x + shortTangent.z * heading.z;
  const longDelta = delta > 0 ? delta - Math.PI * 2 : delta + Math.PI * 2;
  const longTangent = { x: -Math.sin(a0) * Math.sign(longDelta || 1), z: Math.cos(a0) * Math.sign(longDelta || 1) };
  const longAlign = longTangent.x * heading.x + longTangent.z * heading.z;
  if (shortAlign < -0.05 && longAlign > shortAlign && Math.abs(longDelta) < Math.PI * 1.15) delta = longDelta;
  const steps = Math.max(4, Math.ceil(Math.abs(delta) * FILLET_R / 1.1));
  for (let i = 1; i <= steps; i++) {
    const ang = a0 + delta * (i / steps);
    samples.push({
      x: cx + Math.cos(ang) * FILLET_R,
      z: cz + Math.sin(ang) * FILLET_R,
      yaw: 0,
      half,
      ring,
      s: 0,
    });
  }
}

function findFillet(
  line: { x: number; z: number; yaw: number }[],
  side: 1 | -1,
): { index: number; cx: number; cz: number; tx: number; tz: number; x: number; z: number; yaw: number } | null {
  const targets = [LANE_R + FILLET_R, Math.abs(LANE_R - FILLET_R)];
  let best: { index: number; cx: number; cz: number; tx: number; tz: number; x: number; z: number; yaw: number; score: number } | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const yaw = Math.atan2(-dx / len, -dz / len);
    const normal = leftOf(yaw);
    for (const target of targets) {
      const ox = a.x + normal.x * side * FILLET_R - ISLAND.x;
      const oz = a.z + normal.z * side * FILLET_R - ISLAND.z;
      const dirx = dx / len;
      const dirz = dz / len;
      const qa = 1;
      const qb = 2 * (ox * dirx + oz * dirz);
      const qc = ox * ox + oz * oz - target * target;
      const disc = qb * qb - 4 * qa * qc;
      if (disc < 0) continue;
      const root = Math.sqrt(disc);
      for (const t of [(-qb - root) / 2, (-qb + root) / 2]) {
        if (t < -0.4 || t > len + 0.4) continue;
        const x = a.x + dirx * t;
        const z = a.z + dirz * t;
        const cx = x + normal.x * side * FILLET_R;
        const cz = z + normal.z * side * FILLET_R;
        const d = Math.hypot(cx - ISLAND.x, cz - ISLAND.z) || 1;
        const islandDist = distToIsland(x, z);
        if (islandDist < LANE_R - 0.4 || islandDist > OUTER_R + 10) continue;
        const score = -islandDist;
        if (!best || score > best.score) {
          best = {
            index: t < len * 0.5 ? i - 1 : i,
            cx,
            cz,
            tx: ISLAND.x + ((cx - ISLAND.x) / d) * LANE_R,
            tz: ISLAND.z + ((cz - ISLAND.z) / d) * LANE_R,
            x,
            z,
            yaw,
            score,
          };
        }
      }
    }
  }
  return best;
}

function extendLane(
  line: { x: number; z: number; yaw: number }[],
  atStart: boolean,
): { x: number; z: number; yaw: number }[] {
  const out = line.map((point) => ({ ...point }));
  for (let n = 0; n < 24; n++) {
    const tip = atStart ? out[0]! : out[out.length - 1]!;
    if (distToIsland(tip.x, tip.z) <= LANE_R + 2) break;
    const dir = atStart ? -1 : 1;
    const next = {
      x: tip.x - Math.sin(tip.yaw) * 1.2 * dir,
      z: tip.z - Math.cos(tip.yaw) * 1.2 * dir,
      yaw: tip.yaw,
    };
    if (atStart) out.unshift(next);
    else out.push(next);
  }
  return out;
}

function appendRing(
  samples: Sample[],
  inbound: { x: number; z: number; yaw: number }[],
  outbound: { x: number; z: number; yaw: number }[],
  half: number,
): boolean {
  const inboundLane = extendLane(inbound, false);
  const outboundLane = extendLane(outbound, true);
  const entry = findFillet(inboundLane, -1);
  const exit = findFillet(outboundLane, -1);
  if (!entry || !exit) return false;
  samples.length = 0;
  for (const point of inbound) {
    if (distToIsland(point.x, point.z) <= distToIsland(entry.x, entry.z) + 0.2) break;
    samples.push({ ...point, half, ring: false, s: 0 });
  }
  samples.push({ x: entry.x, z: entry.z, yaw: entry.yaw, half, ring: false, s: 0 });
  pushArc(samples, entry.cx, entry.cz, entry, { x: entry.tx, z: entry.tz }, half, false, {
    x: -Math.sin(entry.yaw),
    z: -Math.cos(entry.yaw),
  });
  const a0 = ringAngle(entry.tx, entry.tz);
  const a1 = ringAngle(exit.tx, exit.tz);
  const dir = -1;
  let sweep = dir < 0 ? ccwDelta(a0, a1) : ccwDelta(a1, a0);
  if (sweep < 0.2) sweep += Math.PI * 2;
  const steps = Math.max(6, Math.ceil((sweep * LANE_R) / 1.4));
  for (let i = 1; i <= steps; i++) {
    const ang = a0 + dir * sweep * (i / steps);
    samples.push({
      x: ISLAND.x + Math.cos(ang) * LANE_R,
      z: ISLAND.z + Math.sin(ang) * LANE_R,
      yaw: 0,
      half,
      ring: true,
      s: 0,
    });
  }
  const exitAng = ringAngle(exit.tx, exit.tz);
  const exitHeading = dir < 0
    ? { x: Math.sin(exitAng), z: -Math.cos(exitAng) }
    : { x: -Math.sin(exitAng), z: Math.cos(exitAng) };
  pushArc(samples, exit.cx, exit.cz, { x: exit.tx, z: exit.tz }, exit, half, true, exitHeading);
  samples.push({ x: exit.x, z: exit.z, yaw: exit.yaw, half, ring: false, s: 0 });
  for (const point of outbound) {
    if (distToIsland(point.x, point.z) + 0.2 < distToIsland(exit.x, exit.z)) continue;
    if (Math.hypot(point.x - exit.x, point.z - exit.z) < 0.6) continue;
    samples.push({ ...point, half, ring: false, s: 0 });
  }
  return samples.length > 12;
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
      if (!appendRing(raw, inLane, outLane, inbound.half)) continue;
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

const FENCE_GATE_BLOCKS: readonly [number, number][] = [
  [-5.7, 80.4],
  [8.0, 85.2],
  [-4.7, 89.7],
  [-13.7, -11.2],
  [-23.2, -11.1],
];

const DROP_PARKED: readonly [number, number][] = [
  [-92.0, -7.1],
  [-100.6, -5.8],
  [-7.8, 54.2],
  [-7.5, 70.1],
];

function nearFenceOrGate(x: number, z: number): boolean {
  return FENCE_GATE_BLOCKS.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 3.1);
}

export function createTrafficSim(
  roads: RoadFeature[],
  options: { seed?: number; park?: boolean; spotFree?: (x: number, z: number) => boolean } = {},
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
          const kind = spots.length % 3;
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
          const probes = [{ x, z }, ...corners];
          const probeRight = { x: Math.cos(yaw), z: -Math.sin(yaw) };
          const probeForward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
          for (const sx of [-0.5, -0.25, 0, 0.25, 0.5]) {
            for (const sz of [-0.5, -0.25, 0, 0.25, 0.5]) {
              probes.push({
                x: x + probeRight.x * sx * spec.width + probeForward.x * sz * spec.length,
                z: z + probeRight.z * sx * spec.width + probeForward.z * sz * spec.length,
              });
            }
          }
          if (probes.some((point) => nearFenceOrGate(point.x, point.z))) continue;
          if (options.spotFree && probes.some((point) => !options.spotFree!(point.x, point.z))) continue;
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

  const drivingTarget = 8;
  const clearOfCars = (x: number, z: number): boolean =>
    cars.every((other) => Math.hypot(other.x - x, other.z - z) > 9);
  for (let i = 0; i < drivingTarget; i++) {
    const route = built[i % Math.max(1, built.length)];
    if (!route) break;
    const kind = i % 3;
    const spec = carSpec(kind);
    let s = 8 + rand() * Math.max(24, route.length - 48);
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

  for (let i = cars.length - 1; i >= 0; i--) {
    const car = cars[i]!;
    if (!car.parked) continue;
    if (DROP_PARKED.some(([x, z]) => Math.hypot(car.x - x, car.z - z) < 2.4)) cars.splice(i, 1);
  }

  const reserved = new Map<string, number>();
  let ringHolder: number | null = null;
  const ringQueue: number[] = [];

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
    for (const merge of merges) {
      if (car.routeId === merge.routeA && car.s > merge.sA - 16 && car.s < merge.sA + 10) return `merge:${merge.routeA}:${merge.routeB}`;
      if (car.routeId === merge.routeB && car.s > merge.sB - 16 && car.s < merge.sB + 10) return `merge:${merge.routeA}:${merge.routeB}`;
    }
    return null;
  };

  function step(dt: number, player: SimPlayer | null): void {
    const stepDt = Math.max(0, dt);
    for (const car of cars) {
      if (car.parked) continue;
      const route = built[car.routeId];
      if (!route || car.s < route.ringStart - 16 || car.s >= route.ringStart) continue;
      if (!ringQueue.includes(car.id)) ringQueue.push(car.id);
    }
    for (let i = ringQueue.length - 1; i >= 0; i--) {
      const queued = cars.find((car) => car.id === ringQueue[i]);
      const route = queued ? built[queued.routeId] : undefined;
      if (!queued || queued.parked || !route || queued.s >= route.ringStart || queued.s < route.ringStart - 20) ringQueue.splice(i, 1);
    }
    const occupant = cars.find((car) => {
      if (car.parked) return false;
      const route = built[car.routeId];
      if (!route || car.s < route.ringStart || car.s > route.ringEnd) return false;
      return true;
    });
    if (occupant) ringHolder = occupant.id;
    else if (ringHolder !== null) {
      const current = cars.find((car) => car.id === ringHolder);
      const currentRoute = current ? built[current.routeId] : undefined;
      const approaching = Boolean(current && currentRoute && !current.parked && current.s >= currentRoute.ringStart - 20 && current.s < currentRoute.ringStart);
      const stillOnRing = Boolean(current && currentRoute && current.s >= currentRoute.ringStart && current.s <= currentRoute.ringEnd);
      if (!current || current.parked || !currentRoute || (!approaching && !stillOnRing)) ringHolder = null;
    }
    if (ringHolder === null && ringQueue.length > 0) ringHolder = ringQueue[0]!;

    for (const car of cars) {
      if (car.parked) continue;
      const route = built[car.routeId];
      if (!route) continue;
      const pose = pointOn(route, car.s);
      let target = pose.ring || (car.s > route.ringStart - 28 && car.s < route.ringEnd + 14) ? RING_SPEED : MAIN_SPEED;
      const gap = aheadGap(car);
      if (gap < 18) target = Math.min(target, Math.max(0, (gap - STOP_GAP_M) * 0.7));
      if (gap < STOP_GAP_M) target = 0;
      const pGap = playerGap(car, player);
      if (pGap < 28) target = Math.min(target, Math.max(0, (pGap - STOP_GAP_M) * 0.45));
      if (pGap < 12) target = 0;

      if (car.s < route.ringStart && car.s > route.ringStart - 14 && ringHolder !== car.id) target = 0;

      const key = zoneKey(car);
      if (key) {
        const holder = reserved.get(key);
        if (holder !== undefined && holder !== car.id) target = 0;
        else reserved.set(key, car.id);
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
          (Math.hypot(end.x - player.x, end.z - player.z) > 150 &&
            Math.hypot(start.x - player.x, start.z - player.z) > 150);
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
    cyclists: [] as SimCyclist[],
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
  };
}
