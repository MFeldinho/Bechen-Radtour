import * as THREE from "three";
import type { RoadFeature } from "../game/worldData";
import { MeshAccum } from "./geom";
import { ROUNDABOUT_INNER_R, ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "./landmarks";
import { PARK_BAY_INNER_M, PARK_BAY_WIDTH_M } from "./parkingBay";
import { inZebraEdgeClearZone, inZebraMarkingClearZone } from "./zebra";
import { pbrMaterial, type WorldTextures } from "./textures";

export type RoadClass = "asphalt" | "cobble" | "gravel";

export const GRAVEL_LIFT = 0.08;
export const COBBLE_LIFT = 0.12;
export const ASPHALT_SIDE_LIFT = 0.17;
export const ASPHALT_MAIN_LIFT = 0.21;
export const PARK_LIFT_EXTRA = 0.045;
export const WALK_LIFT_EXTRA = 0.13;
export const ROUNDABOUT_LIFT = ASPHALT_MAIN_LIFT + 0.018;
export const ROUNDABOUT_RING_LIFT = ROUNDABOUT_LIFT;
/** Stärkerer Polygon-Offset als Fahrbahn und Linien, sonst flimmern die Kreisel-Schlieren. */
export const ROUNDABOUT_RING_POLY_OFFSET = -8;
export const ROAD_LINE_POLY_OFFSET = -6;
export const ASPHALT_MAIN_POLY_OFFSET = -5;
const CURB_DROP = 0.28;

function classify(road: RoadFeature): RoadClass {
  const surface = road.surface ?? "";
  if (["gravel", "fine_gravel", "dirt", "ground", "unpaved", "earth", "grass", "compacted", "pebblestone"].includes(surface)) {
    return "gravel";
  }
  if (["paving_stones", "cobblestone"].includes(surface)) {
    return "cobble";
  }
  if (["track", "path", "footway", "steps", "bridleway"].includes(road.type)) {
    return "gravel";
  }
  if (["service", "pedestrian", "platform"].includes(road.type) && surface !== "asphalt") {
    return "cobble";
  }
  return "asphalt";
}

function roadWidth(road: RoadFeature): number {
  switch (road.type) {
    case "primary":
    case "primary_link":
      return 7.2;
    case "secondary":
      return 6.4;
    case "tertiary":
      return 5.6;
    case "residential":
    case "unclassified":
    case "living_street":
      return 5.1;
    case "service":
      return 3.4;
    case "cycleway":
      return 2.4;
    case "track":
      return 2.6;
    default:
      return 1.7;
  }
}

function densify(pts: [number, number][], step = 3.2): [number, number][] {
  if (pts.length < 2) return pts;
  const out: [number, number][] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function addRibbon(
  accum: MeshAccum,
  curbs: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
  lift: number | ((x: number, z: number) => number),
  skip?: (x: number, z: number) => boolean,
  rejectQuad?: (corners: [number, number][]) => boolean,
): void {
  const line = densify(pts, 3.2);
  if (line.length < 2) return;
  const liftAt = (x: number, z: number) => (typeof lift === "number" ? lift : lift(x, z));
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    if (skip && (skip(a[0], a[1]) || skip(b[0], b[1]) || skip((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5))) {
      continue;
    }
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * (width * 0.5);
    const nz = (dx / len) * (width * 0.5);
    const leftA: [number, number] = [a[0] + nx, a[1] + nz];
    const rightA: [number, number] = [a[0] - nx, a[1] - nz];
    const leftB: [number, number] = [b[0] + nx, b[1] + nz];
    const rightB: [number, number] = [b[0] - nx, b[1] - nz];
    if (rejectQuad?.([leftA, rightA, rightB, leftB])) continue;
    const yLA = sample(leftA[0], leftA[1]) + liftAt(leftA[0], leftA[1]);
    const yRA = sample(rightA[0], rightA[1]) + liftAt(rightA[0], rightA[1]);
    const yLB = sample(leftB[0], leftB[1]) + liftAt(leftB[0], leftB[1]);
    const yRB = sample(rightB[0], rightB[1]) + liftAt(rightB[0], rightB[1]);
    accum.addQuad(
      leftA[0],
      yLA,
      leftA[1],
      rightA[0],
      yRA,
      rightA[1],
      rightB[0],
      yRB,
      rightB[1],
      leftB[0],
      yLB,
      leftB[1],
      width / 4.04,
      len / 4.04,
    );
    const drop = (x: number, z: number) => sample(x, z) - CURB_DROP;
    const mouth = distToRoundabout((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5) < ROUNDABOUT_OUTER_R + 1.1;
    if (!mouth) {
      curbs.addQuad(leftA[0], yLA, leftA[1], leftB[0], yLB, leftB[1], leftB[0], drop(leftB[0], leftB[1]), leftB[1], leftA[0], drop(leftA[0], leftA[1]), leftA[1], 1, 1);
      curbs.addQuad(rightB[0], yRB, rightB[1], rightA[0], yRA, rightA[1], rightA[0], drop(rightA[0], rightA[1]), rightA[1], rightB[0], drop(rightB[0], rightB[1]), rightB[1], 1, 1);
    }
  }
}

const ROUNDABOUT_CLEAR_M = ROUNDABOUT_OUTER_R + 2.4;

export function approachRoadLift(x: number, z: number, baseLift: number): number {
  const dist = distToRoundabout(x, z);
  const blendStart = ROUNDABOUT_OUTER_R + 2.6;
  if (dist >= blendStart) return baseLift;
  const blendEnd = ROUNDABOUT_APPROACH_SPLIT_R;
  const t = dist <= blendEnd ? 1 : (blendStart - dist) / (blendStart - blendEnd);
  return baseLift + (ROUNDABOUT_RING_LIFT - baseLift) * t;
}

function inRoundaboutMouth(x: number, z: number): boolean {
  return Math.hypot(x - ROUNDABOUT_ISLAND.x, z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_CLEAR_M;
}

function distToRoundabout(x: number, z: number): number {
  return Math.hypot(x - ROUNDABOUT_ISLAND.x, z - ROUNDABOUT_ISLAND.z);
}

function distPointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function pointInQuad(x: number, z: number, corners: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [xi, zi] = corners[i]!;
    const [xj, zj] = corners[j]!;
    const denom = zj - zi || 1e-9;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / denom + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Zufahrten enden etwas innerhalb des Rings, damit Fahrbahn und Kreisel ohne Grasfuge überlappen. */
export const ROUNDABOUT_APPROACH_SPLIT_R = ROUNDABOUT_OUTER_R - 0.72;
/** Nur Bänder, die tief in den Kreisel ragen, werden verworfen. Die Mundstücke bleiben. */
export const ROUNDABOUT_RIBBON_REJECT_R = ROUNDABOUT_OUTER_R - 1.35;

export function ribbonOverlapsRoundabout(corners: [number, number][], radius = ROUNDABOUT_RIBBON_REJECT_R): boolean {
  if (corners.some(([x, z]) => distToRoundabout(x, z) < radius)) return true;
  if (pointInQuad(ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z, corners)) return true;
  const cx = corners.reduce((sum, corner) => sum + corner[0], 0) / corners.length;
  const cz = corners.reduce((sum, corner) => sum + corner[1], 0) / corners.length;
  if (distToRoundabout(cx, cz) < radius) return true;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    if (distPointToSegment(ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z, a[0], a[1], b[0], b[1]) < radius) return true;
  }
  return false;
}

export function splitOutsideRoundabout(pts: [number, number][], radius = ROUNDABOUT_APPROACH_SPLIT_R): [number, number][][] {
  if (pts.length < 2) return [];
  const pieces: [number, number][][] = [];
  let current: [number, number][] = [];
  const push = (p: [number, number]) => {
    const last = current[current.length - 1];
    if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 0.04) return;
    current.push(p);
  };
  const flush = () => {
    if (current.length >= 2) pieces.push(current);
    current = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const inside = distToRoundabout(p[0], p[1]) < radius;
    if (!inside) {
      if (i > 0) {
        const prev = pts[i - 1]!;
        if (distToRoundabout(prev[0], prev[1]) < radius) {
          push(intersectRing(prev, p, radius));
        }
      }
      push(p);
    } else if (i > 0) {
      const prev = pts[i - 1]!;
      if (distToRoundabout(prev[0], prev[1]) >= radius) {
        push(intersectRing(prev, p, radius));
        flush();
      }
    }
  }
  flush();
  return pieces;
}

function intersectRing(a: [number, number], b: [number, number], radius: number): [number, number] {
  const ax = a[0] - ROUNDABOUT_ISLAND.x;
  const az = a[1] - ROUNDABOUT_ISLAND.z;
  const bx = b[0] - ROUNDABOUT_ISLAND.x;
  const bz = b[1] - ROUNDABOUT_ISLAND.z;
  const dx = bx - ax;
  const dz = bz - az;
  const A = dx * dx + dz * dz;
  const B = 2 * (ax * dx + az * dz);
  const C = ax * ax + az * az - radius * radius;
  const disc = Math.max(0, B * B - 4 * A * C);
  const sqrt = Math.sqrt(disc);
  const t1 = A < 1e-8 ? 0 : (-B - sqrt) / (2 * A);
  const t2 = A < 1e-8 ? 0 : (-B + sqrt) / (2 * A);
  const t = t1 >= 0 && t1 <= 1 ? t1 : t2 >= 0 && t2 <= 1 ? t2 : Math.max(0, Math.min(1, t1));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function approachMouth(roads: RoadFeature[], x: number, z: number): boolean {
  for (const road of roads) {
    if (road.pts.length < 2 || isRoundaboutArc(road)) continue;
    const reach = roadWidth(road) * 0.5 + 1.35;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      if (distPointToSegment(x, z, a[0], a[1], b[0], b[1]) < reach) return true;
    }
  }
  return false;
}

function addRoundaboutRing(
  curbs: MeshAccum,
  walks: MeshAccum,
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  lift: number,
): THREE.BufferGeometry {
  const segments = 96;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringPoint = (radius: number, index: number): [number, number, number] => {
    const ang = (index / segments) * Math.PI * 2;
    const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * radius;
    const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * radius;
    return [x, sample(x, z) + lift, z];
  };
  for (let i = 0; i <= segments; i++) {
    const inner = ringPoint(ROUNDABOUT_INNER_R, i);
    const outer = ringPoint(ROUNDABOUT_OUTER_R + 0.16, i);
    const u = i / segments;
    positions.push(inner[0], inner[1], inner[2], outer[0], outer[1], outer[2]);
    uvs.push(0, u, 1, u);
  }
  for (let i = 0; i < segments; i++) {
    const innerA = i * 2;
    const outerA = innerA + 1;
    const innerB = innerA + 2;
    const outerB = innerA + 3;
    indices.push(innerA, outerB, outerA, innerA, innerB, outerB);
    const a = ringPoint(ROUNDABOUT_INNER_R, i);
    const b = ringPoint(ROUNDABOUT_INNER_R, i + 1);
    const drop = (x: number, z: number) => sample(x, z) - CURB_DROP;
    curbs.addQuad(
      a[0],
      a[1],
      a[2],
      b[0],
      b[1],
      b[2],
      b[0],
      drop(b[0], b[2]),
      b[2],
      a[0],
      drop(a[0], a[2]),
      a[2],
      1,
      1,
    );
    const curbOuterA = ringPoint(ROUNDABOUT_OUTER_R + 0.16, i);
    const curbOuterB = ringPoint(ROUNDABOUT_OUTER_R + 0.16, i + 1);
    const lipA = ringPoint(ROUNDABOUT_OUTER_R + 0.58, i);
    const lipB = ringPoint(ROUNDABOUT_OUTER_R + 0.58, i + 1);
    const mouth =
      approachMouth(roads, curbOuterA[0], curbOuterA[2]) || approachMouth(roads, curbOuterB[0], curbOuterB[2]);
    if (!mouth) {
      walks.addQuad(
        curbOuterA[0],
        curbOuterA[1] + 0.05,
        curbOuterA[2],
        curbOuterB[0],
        curbOuterB[1] + 0.05,
        curbOuterB[2],
        lipB[0],
        lipB[1] + 0.05,
        lipB[2],
        lipA[0],
        lipA[1] + 0.05,
        lipA[2],
        1,
        1,
      );
      curbs.addQuad(
        lipA[0],
        lipA[1] + 0.05,
        lipA[2],
        lipB[0],
        lipB[1] + 0.05,
        lipB[2],
        lipB[0],
        lipB[1] - 0.16,
        lipB[2],
        lipA[0],
        lipA[1] - 0.16,
        lipA[2],
        1,
        1,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < normals.length; i += 3) {
    normals[i] = 0;
    normals[i + 1] = 1;
    normals[i + 2] = 0;
  }
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

function addParkingBay(
  parks: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
  lift: number,
): void {
  const line = densify(pts, 3.2);
  const inner = width * 0.5 + PARK_BAY_INNER_M;
  const outer = inner + PARK_BAY_WIDTH_M;
  const parkLift = lift + 0.045;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      if (inRoundaboutMouth((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5)) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * sign;
      const nz = (dx / len) * sign;
      const iA: [number, number] = [a[0] + nx * inner, a[1] + nz * inner];
      const oA: [number, number] = [a[0] + nx * outer, a[1] + nz * outer];
      const iB: [number, number] = [b[0] + nx * inner, b[1] + nz * inner];
      const oB: [number, number] = [b[0] + nx * outer, b[1] + nz * outer];
      parks.addQuad(
        iA[0],
        sample(iA[0], iA[1]) + parkLift,
        iA[1],
        oA[0],
        sample(oA[0], oA[1]) + parkLift,
        oA[1],
        oB[0],
        sample(oB[0], oB[1]) + parkLift,
        oB[1],
        iB[0],
        sample(iB[0], iB[1]) + parkLift,
        iB[1],
        1,
        1,
      );
    }
  }
}

function addSidewalk(
  walks: MeshAccum,
  curbs: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
  lift: number,
): void {
  const line = densify(pts, 3.2);
  const inner = width * 0.5 + 0.08;
  const outer = inner + 1.55;
  const walkLift = lift + 0.13;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      if (inRoundaboutMouth((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5)) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * sign;
      const nz = (dx / len) * sign;
      const iA: [number, number] = [a[0] + nx * inner, a[1] + nz * inner];
      const oA: [number, number] = [a[0] + nx * outer, a[1] + nz * outer];
      const iB: [number, number] = [b[0] + nx * inner, b[1] + nz * inner];
      const oB: [number, number] = [b[0] + nx * outer, b[1] + nz * outer];
      const yIA = sample(iA[0], iA[1]) + walkLift;
      const yOA = sample(oA[0], oA[1]) + walkLift;
      const yIB = sample(iB[0], iB[1]) + walkLift;
      const yOB = sample(oB[0], oB[1]) + walkLift;
      walks.addQuad(iA[0], yIA, iA[1], oA[0], yOA, oA[1], oB[0], yOB, oB[1], iB[0], yIB, iB[1], 1, 1);
      const roadY = sample(iA[0], iA[1]) + lift;
      curbs.addQuad(iA[0], yIA, iA[1], iB[0], yIB, iB[1], iB[0], roadY, iB[1], iA[0], roadY, iA[1], 1, 1);
    }
  }
}

function addEdgeLines(
  accum: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
  lift: number,
): void {
  const line = densify(pts, 3.2);
  const inset = width * 0.42;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      if (inRoundaboutMouth(a[0], a[1]) || inRoundaboutMouth(b[0], b[1])) continue;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (inZebraEdgeClearZone(a[0], a[1]) || inZebraEdgeClearZone(b[0], b[1]) || inZebraEdgeClearZone(midX, midZ)) {
        continue;
      }
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const ox = (-dz / len) * inset * sign;
      const oz = (dx / len) * inset * sign;
      const px = (-dz / len) * 0.08 * sign;
      const pz = (dx / len) * 0.08 * sign;
      const y0 = sample(a[0] + ox, a[1] + oz) + lift;
      const y1 = sample(b[0] + ox, b[1] + oz) + lift;
      accum.addQuad(
        a[0] + ox + px,
        y0,
        a[1] + oz + pz,
        a[0] + ox - px,
        y0,
        a[1] + oz - pz,
        b[0] + ox - px,
        y1,
        b[1] + oz - pz,
        b[0] + ox + px,
        y1,
        b[1] + oz + pz,
        1,
        1,
      );
    }
  }
}

function roadLength(pts: [number, number][]): number {
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return length;
}

function roadTurnDeg(pts: [number, number][]): number {
  let turn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
    let delta = h2 - h1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    turn += Math.abs(delta);
  }
  return (turn * 180) / Math.PI;
}

function isRoundaboutArc(road: RoadFeature): boolean {
  if (!["primary", "primary_link", "secondary", "tertiary", "unclassified"].includes(road.type)) {
    return false;
  }
  const length = roadLength(road.pts);
  if (length < 4 || length > 34) return false;
  return roadTurnDeg(road.pts) > 25;
}

function skipDashedCenter(road: RoadFeature): boolean {
  return roadLength(road.pts) < 16 || isRoundaboutArc(road);
}

function addCenterLine(
  accum: MeshAccum,
  pts: [number, number][],
  sample: (x: number, z: number) => number,
  lift: number,
): void {
  const line = densify(pts, 3.2);
  for (let i = 0; i < line.length - 1; i += 2) {
    const a = line[i]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    if (inRoundaboutMouth(a[0], a[1]) || inRoundaboutMouth(b[0], b[1])) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.45) continue;
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    if (inZebraMarkingClearZone(a[0], a[1]) || inZebraMarkingClearZone(b[0], b[1]) || inZebraMarkingClearZone(midX, midZ)) {
      continue;
    }
    const px = (-dz / len) * 0.07;
    const pz = (dx / len) * 0.07;
    const y0 = sample(a[0], a[1]) + lift;
    const y1 = sample(b[0], b[1]) + lift;
    accum.addQuad(a[0] + px, y0, a[1] + pz, a[0] - px, y0, a[1] - pz, b[0] - px, y1, b[1] - pz, b[0] + px, y1, b[1] + pz, 1, 1);
  }
}

function toGeometry(accum: MeshAccum): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(accum.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(accum.normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(accum.uvs, 2));
  geometry.setIndex(accum.indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createRoads(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  textures: WorldTextures,
): THREE.Group {
  const asphaltMain = new MeshAccum();
  const asphaltSide = new MeshAccum();
  const cobble = new MeshAccum();
  const gravel = new MeshAccum();
  const curbs = new MeshAccum();
  const walks = new MeshAccum();
  const parks = new MeshAccum();
  const lines = new MeshAccum();
  const lined = new Set(["primary", "primary_link", "secondary", "tertiary"]);
  const centerLined = new Set(["primary", "primary_link", "secondary"]);
  const asphaltCells = new Map<string, { x: number; z: number; r: number }[]>();
  const walkCells = new Map<string, { x: number; z: number; r: number }[]>();
  const cobbleCells = new Map<string, { x: number; z: number; r: number }[]>();
  const cellSize = 8;
  const cellKey = (x: number, z: number) => `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
  const remember = (cells: Map<string, { x: number; z: number; r: number }[]>, x: number, z: number, r: number) => {
    const key = cellKey(x, z);
    const list = cells.get(key) ?? [];
    list.push({ x, z, r });
    cells.set(key, list);
  };
  for (const road of roads) {
    if (road.pts.length < 2) continue;
    const kind = classify(road);
    const half = roadWidth(road) * 0.5;
    if (kind === "asphalt") {
      const villageWalk = roadHasVillageWalk(road);
      for (const point of densify(road.pts, 3.2)) {
        remember(asphaltCells, point[0], point[1], half + 0.35);
        if (villageWalk) remember(walkCells, point[0], point[1], half + 1.72);
      }
    } else if (kind === "cobble") {
      for (const point of densify(road.pts, 2.4)) {
        remember(cobbleCells, point[0], point[1], half + 0.28);
      }
    }
  }
  const overlapsCells = (cells: Map<string, { x: number; z: number; r: number }[]>, x: number, z: number) => {
    const ix = Math.floor(x / cellSize);
    const iz = Math.floor(z / cellSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = cells.get(`${ix + dx}:${iz + dz}`);
        if (!list) continue;
        for (const samplePoint of list) {
          if (Math.hypot(x - samplePoint.x, z - samplePoint.z) < samplePoint.r) return true;
        }
      }
    }
    return false;
  };
  const overlapsAsphalt = (x: number, z: number) => overlapsCells(asphaltCells, x, z);
  const overlapsWalk = (x: number, z: number) => overlapsCells(walkCells, x, z);
  const overlapsCobble = (x: number, z: number) => overlapsCells(cobbleCells, x, z);
  const gravelHitsCorridor = (corners: [number, number][]) => {
    const probes: [number, number][] = [...corners];
    const cx = corners.reduce((sum, corner) => sum + corner[0], 0) / corners.length;
    const cz = corners.reduce((sum, corner) => sum + corner[1], 0) / corners.length;
    probes.push([cx, cz]);
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]!;
      const b = corners[(i + 1) % corners.length]!;
      probes.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
      probes.push([(a[0] + cx) * 0.5, (a[1] + cz) * 0.5]);
    }
    return probes.some(
      ([x, z]) =>
        overlapsWalk(x, z) ||
        overlapsAsphalt(x, z) ||
        overlapsCobble(x, z) ||
        distToRoundabout(x, z) < ROUNDABOUT_OUTER_R + 2.8,
    );
  };

  for (const road of roads) {
    if (road.pts.length < 2) continue;
    const kind = classify(road);
    const width = roadWidth(road);
    const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
    const mainAsphalt =
      kind === "asphalt" &&
      (namedMain || road.type === "primary" || road.type === "primary_link" || road.type === "secondary");
    const lift =
      kind === "gravel" ? GRAVEL_LIFT : kind === "cobble" ? COBBLE_LIFT : mainAsphalt ? ASPHALT_MAIN_LIFT : ASPHALT_SIDE_LIFT;
    const target = kind === "asphalt" ? (mainAsphalt ? asphaltMain : asphaltSide) : kind === "cobble" ? cobble : gravel;
    const roundabout = isRoundaboutArc(road);
    if (roundabout) continue;
    const pieces = splitOutsideRoundabout(road.pts);
    for (const piece of pieces) {
      addRibbon(
        target,
        curbs,
        piece,
        width,
        sample,
        (x, z) => approachRoadLift(x, z, lift),
        kind === "asphalt" ? undefined : overlapsAsphalt,
        (corners) =>
          ribbonOverlapsRoundabout(corners, ROUNDABOUT_RIBBON_REJECT_R) || (kind === "gravel" && gravelHitsCorridor(corners)),
      );
    }
    const villageCore = road.pts.some((p) => Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240);
    if (
      kind === "asphalt" &&
      villageCore &&
      (namedMain || road.type === "primary" || road.type === "secondary" || road.type === "tertiary")
    ) {
      for (const piece of pieces) addSidewalk(walks, curbs, piece, width, sample, lift);
      if (namedMain || road.type === "primary" || road.type === "secondary") {
        for (const piece of pieces) addParkingBay(parks, piece, width, sample, lift);
      }
    }
    if ((lined.has(road.type) || namedMain) && kind === "asphalt") {
      for (const piece of pieces) addEdgeLines(lines, piece, width, sample, lift + 0.025);
    }
    if ((centerLined.has(road.type) || namedMain) && kind === "asphalt" && !skipDashedCenter(road)) {
      for (const piece of pieces) addCenterLine(lines, piece, sample, lift + 0.025);
    }
  }

  const ringGeometry = addRoundaboutRing(curbs, walks, roads, sample, ROUNDABOUT_RING_LIFT);

  const root = new THREE.Group();
  const add = (accum: MeshAccum, material: THREE.Material, renderOrder: number) => {
    if (accum.isEmpty()) return;
    const mesh = new THREE.Mesh(toGeometry(accum), material);
    mesh.receiveShadow = true;
    mesh.renderOrder = renderOrder;
    root.add(mesh);
  };

  add(
    gravel,
    pbrMaterial(textures.grass, {
      color: 0xcbb892,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    1,
  );
  add(
    cobble,
    pbrMaterial(textures.cobble, {
      color: 0xd8d0c4,
      roughness: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    2,
  );
  add(
    asphaltSide,
    pbrMaterial(textures.asphalt, {
      color: 0x4a4744,
      roughness: 1,
      metalness: 0.0,
      envMapIntensity: 0,
      normalMap: null,
      roughnessMap: null,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    3,
  );
  if (!asphaltMain.isEmpty()) {
    const mesh = new THREE.Mesh(
      toGeometry(asphaltMain),
      pbrMaterial(textures.asphalt, {
        color: 0x454240,
        roughness: 1,
        metalness: 0.0,
        envMapIntensity: 0,
        normalMap: null,
        roughnessMap: null,
        polygonOffset: true,
        polygonOffsetFactor: ASPHALT_MAIN_POLY_OFFSET,
        polygonOffsetUnits: ASPHALT_MAIN_POLY_OFFSET,
      }),
    );
    mesh.name = "asphalt-main";
    mesh.receiveShadow = true;
    mesh.renderOrder = 4;
    root.add(mesh);
  }
  // Schlieren kamen von Z-Fighting: Fahrbahn, unbeleuchtete Linien und Decals lagen auf derselben Höhe.
  // Der Ring liegt jetzt höher, ohne Zusatz-Decals, mit Polygon-Offset und beleuchtetem Lambert-Material.
  const ringMesh = new THREE.Mesh(
    ringGeometry,
    new THREE.MeshLambertMaterial({
      color: 0x454240,
      emissive: 0x000000,
      envMapIntensity: 0,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: ROUNDABOUT_RING_POLY_OFFSET,
      polygonOffsetUnits: ROUNDABOUT_RING_POLY_OFFSET,
    }),
  );
  ringMesh.name = "roundabout-ring";
  ringMesh.userData.keepBatch = true;
  ringMesh.receiveShadow = false;
  ringMesh.renderOrder = 5;
  root.add(ringMesh);
  add(
    walks,
    new THREE.MeshStandardMaterial({
      color: 0xb0aaa0,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    2,
  );
  add(
    parks,
    new THREE.MeshStandardMaterial({
      color: 0x4a4743,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    3,
  );
  add(
    curbs,
    new THREE.MeshStandardMaterial({
      color: 0x8a8680,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    1,
  );
  add(
    lines,
    new THREE.MeshStandardMaterial({
      color: 0xe4dfd4,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: ROAD_LINE_POLY_OFFSET,
      polygonOffsetUnits: ROAD_LINE_POLY_OFFSET,
    }),
    5,
  );
  return root;
}

export function roadWidthFor(road: RoadFeature): number {
  return roadWidth(road);
}

const ZEBRA_ASPHALT_CLEAR_M = 0.014;

function heightOnTriangle(
  x: number,
  z: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number | null {
  const v0x = cx - ax;
  const v0z = cz - az;
  const v1x = bx - ax;
  const v1z = bz - az;
  const v2x = x - ax;
  const v2z = z - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const inv = 1 / (dot00 * dot11 - dot01 * dot01 || 1);
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  if (u < -0.002 || v < -0.002 || u + v > 1.002) return null;
  return ay + v * (by - ay) + u * (cy - ay);
}

/** Legt die Zebrastreifen auf die fertige Fahrbahn, unabhängig vom Gelände-LOD. */
export function liftZebraAboveAsphalt(zebra: THREE.Mesh, roads: THREE.Object3D, clearance = ZEBRA_ASPHALT_CLEAR_M): void {
  const asphalt = roads.getObjectByName("asphalt-main");
  if (!(asphalt instanceof THREE.Mesh) || !asphalt.geometry) {
    throw new Error("Hauptasphalt fehlt");
  }
  roads.updateMatrixWorld(true);
  zebra.updateMatrixWorld(true);
  const pos = asphalt.geometry.getAttribute("position");
  const index = asphalt.geometry.getIndex();
  const triCount = index ? index.count : pos.count;
  const triangles: number[][] = [];
  const world = new THREE.Vector3();
  for (let i = 0; i < triCount; i += 3) {
    const ia = index ? index.getX(i) : i;
    const ib = index ? index.getX(i + 1) : i + 1;
    const ic = index ? index.getX(i + 2) : i + 2;
    const corners: number[] = [];
    for (const vi of [ia, ib, ic]) {
      world.set(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      asphalt.localToWorld(world);
      corners.push(world.x, world.y, world.z);
    }
    triangles.push(corners);
  }

  const zebraPos = zebra.geometry.getAttribute("position");
  const point = new THREE.Vector3();
  for (let i = 0; i < zebraPos.count; i++) {
    point.set(zebraPos.getX(i), zebraPos.getY(i), zebraPos.getZ(i));
    zebra.localToWorld(point);
    let roadY: number | null = null;
    for (const tri of triangles) {
      const minX = Math.min(tri[0]!, tri[3]!, tri[6]!) - 0.02;
      const maxX = Math.max(tri[0]!, tri[3]!, tri[6]!) + 0.02;
      const minZ = Math.min(tri[2]!, tri[5]!, tri[8]!) - 0.02;
      const maxZ = Math.max(tri[2]!, tri[5]!, tri[8]!) + 0.02;
      if (point.x < minX || point.x > maxX || point.z < minZ || point.z > maxZ) continue;
      const height = heightOnTriangle(
        point.x,
        point.z,
        tri[0]!,
        tri[1]!,
        tri[2]!,
        tri[3]!,
        tri[4]!,
        tri[5]!,
        tri[6]!,
        tri[7]!,
        tri[8]!,
      );
      if (height == null) continue;
      roadY = roadY == null ? height : Math.max(roadY, height);
    }
    if (roadY == null) continue;
    point.y = roadY + clearance;
    zebra.worldToLocal(point);
    zebraPos.setY(i, point.y);
  }
  zebraPos.needsUpdate = true;
  zebra.geometry.computeVertexNormals();
  zebra.geometry.computeBoundingBox();
  zebra.geometry.computeBoundingSphere();
}

export function classifyRoad(road: RoadFeature): RoadClass {
  return classify(road);
}

export function isMainAsphalt(road: RoadFeature): boolean {
  const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
  return (
    classify(road) === "asphalt" &&
    (namedMain || road.type === "primary" || road.type === "primary_link" || road.type === "secondary")
  );
}

export function roadLiftFor(road: RoadFeature): number {
  const kind = classify(road);
  if (kind === "gravel") return GRAVEL_LIFT;
  if (kind === "cobble") return COBBLE_LIFT;
  return isMainAsphalt(road) ? ASPHALT_MAIN_LIFT : ASPHALT_SIDE_LIFT;
}

export function roadHasVillageWalk(road: RoadFeature): boolean {
  const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
  const villageCore = road.pts.some((p) => Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240);
  return (
    classify(road) === "asphalt" &&
    villageCore &&
    (namedMain || road.type === "primary" || road.type === "secondary" || road.type === "tertiary")
  );
}

export function roadHasParkingBay(road: RoadFeature): boolean {
  const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
  return roadHasVillageWalk(road) && (namedMain || road.type === "primary" || road.type === "secondary");
}

export { PARK_BAY_INNER_M, PARK_BAY_WIDTH_M };


export const ROAD_SURFACE_LIFT = ASPHALT_SIDE_LIFT;
