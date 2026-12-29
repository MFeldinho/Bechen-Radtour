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

const PATH_TYPES = new Set(["footway", "path", "cycleway", "track", "steps", "bridleway", "pedestrian", "service"]);

function pathHalfWidth(type: string): number {
  if (type === "cycleway") return 1.2;
  if (type === "track" || type === "service") return 1.4;
  return 0.95;
}

function sampleRoadLines(
  roads: RoadFeature[],
  radius: number,
  step: number,
  accept: (road: RoadFeature) => boolean,
  halfOf: (road: RoadFeature) => number,
): RoadSample[] {
  const samples: RoadSample[] = [];
  for (const road of roads) {
    if (!accept(road) || road.pts.length < 2) continue;
    const half = halfOf(road);
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const yaw = Math.atan2(-dx / len, -dz / len);
      const steps = Math.max(1, Math.ceil(len / step));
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

/** Gehwege, Pfade und Wirtschaftswege, die Hecken nicht kreuzen dürfen. */
export function collectPathSamples(roads: RoadFeature[], radius = 480): RoadSample[] {
  return sampleRoadLines(roads, radius, 1.1, (road) => PATH_TYPES.has(road.type), (road) => pathHalfWidth(road.type));
}

const DRIVEABLE_TYPES = new Set([
  "primary",
  "primary_link",
  "secondary",
  "tertiary",
  "residential",
  "unclassified",
  "living_street",
]);

const SIDEWALK_OUTER_M = 1.63;

/** Gehwegstreifen neben der Fahrbahn, die Hecken ebenfalls freihalten müssen. */
export function collectSidewalkSamples(roads: RoadFeature[], radius = 480): RoadSample[] {
  return sampleRoadLines(
    roads,
    radius,
    1.1,
    (road) => DRIVEABLE_TYPES.has(road.type),
    (road) => roadHalfWidth(road.type) + SIDEWALK_OUTER_M,
  );
}

/** Kreisring des Kreisels, unabhängig von den OSM-Zufahrten. */
export function collectRoundaboutSamples(radius = 480): RoadSample[] {
  const islandX = 19.68;
  const islandZ = -13.03;
  const inner = 6.95;
  const outer = 13.4;
  const mid = (inner + outer) * 0.5;
  const half = (outer - inner) * 0.5 + 0.35;
  const samples: RoadSample[] = [];
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const x = islandX + Math.cos(ang) * mid;
    const z = islandZ + Math.sin(ang) * mid;
    if (Math.hypot(x, z) > radius) continue;
    samples.push({ x, z, half, yaw: ang, name: "Kreisel", type: "roundabout" });
  }
  return samples;
}

/** Dichte Stichprobe von Fahrbahn, Gehwegen, Wegen und Kreisel für die Heckenprüfung. */
export function collectClearanceSamples(roads: RoadFeature[], radius = 480): RoadSample[] {
  const roadsOnly = sampleRoadLines(
    roads,
    radius,
    1.1,
    (road) => DRIVEABLE_TYPES.has(road.type),
    (road) => roadHalfWidth(road.type),
  );
  return roadsOnly
    .concat(collectSidewalkSamples(roads, radius))
    .concat(collectPathSamples(roads, radius))
    .concat(collectRoundaboutSamples(radius));
}

/** Prüft die ganze Heckenfläche, nicht nur den Mittelpunkt. */
export function hedgeCrossesCorridor(
  corridors: RoadSample[],
  x: number,
  z: number,
  yaw: number,
  width: number,
  length: number,
  margin = 0.28,
): boolean {
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const probes: [number, number][] = [[0, 0]];
  for (const lx of [-halfW, 0, halfW]) {
    for (const lz of [-halfL, -halfL * 0.5, 0, halfL * 0.5, halfL]) {
      probes.push([lx, lz]);
    }
  }
  for (const [lx, lz] of probes) {
    const px = x + lx * cos + lz * sin;
    const pz = z - lx * sin + lz * cos;
    if (onCarriageway(corridors, px, pz, margin)) return true;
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

export function onSidewalkBand(
  samples: RoadSample[],
  x: number,
  z: number,
  inner: number,
  outer: number,
): boolean {
  if (onCarriageway(samples, x, z, 0.08)) return false;
  const near = nearestRoad(samples, x, z);
  if (!near) return false;
  const beyond = near.dist - near.sample.half;
  return beyond >= inner && beyond <= outer;
}

/** Punkt auf der Gehwegmitte, entlang der Straße versetzt, damit Kurven den Pfosten nicht vom Gehweg schieben. */
export function sidewalkPointAlong(
  samples: RoadSample[],
  x: number,
  z: number,
  yaw: number,
  side: number,
  along: number,
  extra: number,
): { x: number; z: number } {
  const forwardX = -Math.sin(yaw);
  const forwardZ = -Math.cos(yaw);
  return roadsidePoint(samples, x + forwardX * along, z + forwardZ * along, yaw, side, extra);
}

/** Wählt einen Gehwegpunkt, der auch an Kreuzungen und Kurven neben der Fahrbahn bleibt. */
export function placeOnSidewalk(
  samples: RoadSample[],
  x: number,
  z: number,
  yaw: number,
  side: number,
  along: number,
  extra: number,
  inner: number,
  outer: number,
): { x: number; z: number } | null {
  for (const shift of [along, -along, along * 0.45, 0]) {
    const spot = sidewalkPointAlong(samples, x, z, yaw, side, shift, extra);
    if (onSidewalkBand(samples, spot.x, spot.z, inner, outer)) return spot;
  }
  const near = nearestRoad(samples, x, z);
  if (!near) return null;
  for (const trySide of [side, -side]) {
    const spot = roadsidePoint(samples, near.sample.x, near.sample.z, near.sample.yaw, trySide, extra);
    if (onSidewalkBand(samples, spot.x, spot.z, inner, outer)) return spot;
  }
  return null;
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
