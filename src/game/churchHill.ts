import type { RoadFeature } from "./worldData";

function roadHalfWidth(road: RoadFeature): number {
  switch (road.type) {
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
      return 2.2;
  }
}

/** Kirchplatz von St. Antonius, angehoben gegenüber der tieferen Odenthaler Straße. */
export const CHURCH_HILL = {
  x: -122,
  z: -22,
  plateauR: 26,
  outerR: 46,
  liftM: 2.5,
};

const DRIVEABLE = new Set([
  "primary",
  "primary_link",
  "secondary",
  "tertiary",
  "residential",
  "unclassified",
  "living_street",
]);

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

export function churchHillLift(x: number, z: number, streetClearanceM: number): number {
  const dist = Math.hypot(x - CHURCH_HILL.x, z - CHURCH_HILL.z);
  if (dist >= CHURCH_HILL.outerR) return 0;
  const radial = dist <= CHURCH_HILL.plateauR ? 1 : 1 - smoothstep(CHURCH_HILL.plateauR, CHURCH_HILL.outerR, dist);
  const streetFade = smoothstep(0.4, 7.5, streetClearanceM);
  return CHURCH_HILL.liftM * radial * streetFade;
}

export function createStreetClearance(roads: RoadFeature[]): (x: number, z: number) => number {
  const samples: { x: number; z: number; half: number }[] = [];
  const cell = 12;
  const grid = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / cell)}:${Math.floor(z / cell)}`;

  for (const road of roads) {
    if (!DRIVEABLE.has(road.type) || road.pts.length < 2) continue;
    const half = roadHalfWidth(road);
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(len / 4));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        if (Math.hypot(x - CHURCH_HILL.x, z - CHURCH_HILL.z) > CHURCH_HILL.outerR + 16) continue;
        const id = samples.length;
        samples.push({ x, z, half });
        const k = key(x, z);
        const list = grid.get(k) ?? [];
        list.push(id);
        grid.set(k, list);
      }
    }
  }

  return (x, z) => {
    const ix = Math.floor(x / cell);
    const iz = Math.floor(z / cell);
    let best = 40;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(`${ix + dx}:${iz + dz}`);
        if (!list) continue;
        for (const id of list) {
          const sample = samples[id]!;
          best = Math.min(best, Math.hypot(x - sample.x, z - sample.z) - sample.half);
        }
      }
    }
    return best;
  };
}

export function applyChurchHill(
  raw: (x: number, z: number) => number,
  roads: RoadFeature[],
): { sample: (x: number, z: number) => number; liftAt: (x: number, z: number) => number } {
  const clearance = createStreetClearance(roads);
  const liftAt = (x: number, z: number) => churchHillLift(x, z, clearance(x, z));
  return {
    liftAt,
    sample: (x, z) => raw(x, z) + liftAt(x, z),
  };
}
