import type { RoadFeature } from "../game/worldData";

const DRIVEABLE = new Set([
  "primary",
  "primary_link",
  "secondary",
  "tertiary",
  "residential",
  "unclassified",
  "living_street",
]);

export function roadHalfWidth(type: string): number {
  switch (type) {
    case "primary":
    case "primary_link":
      return 3.6;
    case "secondary":
      return 3.2;
    case "tertiary":
      return 2.8;
    case "residential":
    case "unclassified":
    case "living_street":
      return 2.55;
    default:
      return 2.0;
  }
}

export interface RoadSample {
  x: number;
  z: number;
  half: number;
  yaw: number;
  name: string;
  type: string;
}

export function collectRoadSamples(roads: RoadFeature[], radius = 480): RoadSample[] {
  const samples: RoadSample[] = [];
  for (const road of roads) {
    if (!DRIVEABLE.has(road.type) || road.pts.length < 2) continue;
    const half = roadHalfWidth(road.type);
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const yaw = Math.atan2(-dx / len, -dz / len);
      const steps = Math.max(1, Math.ceil(len / 5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a[0] + dx * t;
        const z = a[1] + dz * t;
        if (Math.hypot(x, z) > radius) continue;
        samples.push({ x, z, half, yaw, name: road.name ?? "", type: road.type });
      }
    }
  }
  return samples;
}

export function nearestRoad(samples: RoadSample[], x: number, z: number): { dist: number; sample: RoadSample } | null {
  let best: { dist: number; sample: RoadSample } | null = null;
  for (const sample of samples) {
    const dist = Math.hypot(x - sample.x, z - sample.z);
    if (!best || dist < best.dist) best = { dist, sample };
  }
  return best;
}

export function onCarriageway(samples: RoadSample[], x: number, z: number, margin = 0.35): boolean {
  for (const sample of samples) {
    if (Math.hypot(x - sample.x, z - sample.z) < sample.half + margin) return true;
  }
  return false;
}

export interface RoadSampleIndex {
  cell: number;
  buckets: Map<string, RoadSample[]>;
}

export function indexRoadSamples(samples: RoadSample[], cell = 10): RoadSampleIndex {
  const buckets = new Map<string, RoadSample[]>();
  for (const sample of samples) {
    const key = `${Math.floor(sample.x / cell)}:${Math.floor(sample.z / cell)}`;
    const list = buckets.get(key);
    if (list) list.push(sample);
    else buckets.set(key, [sample]);
  }
  return { cell, buckets };
}

function nearbySamples(index: RoadSampleIndex, x: number, z: number, radius: number): RoadSample[] {
  const minX = Math.floor((x - radius) / index.cell);
  const maxX = Math.floor((x + radius) / index.cell);
  const minZ = Math.floor((z - radius) / index.cell);
  const maxZ = Math.floor((z + radius) / index.cell);
  const nearby: RoadSample[] = [];
  for (let iz = minZ; iz <= maxZ; iz++) {
    for (let ix = minX; ix <= maxX; ix++) {
      const list = index.buckets.get(`${ix}:${iz}`);
      if (list) nearby.push(...list);
    }
  }
  return nearby;
}

export function onCarriagewayIndexed(
  index: RoadSampleIndex,
  x: number,
  z: number,
  margin = 0.35,
): boolean {
  for (const sample of nearbySamples(index, x, z, 3.6 + margin)) {
    if (Math.hypot(x - sample.x, z - sample.z) < sample.half + margin) return true;
  }
  return false;
}

/** Rechts vom Fahrbahnrand, außerhalb von Start und Checkpoint-Ringen. */
export function roadsidePoint(
  _samples: RoadSample[],
  x: number,
  z: number,
  yaw: number,
  side: number,
  extra: number,
): { x: number; z: number } {
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  return { x: x + rightX * side * extra, z: z + rightZ * side * extra };
}

export function blockedSpot(x: number, z: number): boolean {
  if (Math.hypot(x - 19.68, z + 13.03) < 7.4) return true;
  if (Math.hypot(x + 136.14, z + 16.08) < 7.2) return true;
  if (Math.hypot(x - 8.4, z - 14.2) < 2.4) return true;
  return false;
}
