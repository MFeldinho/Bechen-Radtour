import type { BuildingFeature, RoadFeature } from "./worldData";
import { pointInPolygon } from "../world/geom";

function buildingClearance(buildings: BuildingFeature[], x: number, z: number): number {
  let best = 40;
  for (const building of buildings) {
    if (pointInPolygon(x, z, building.pts)) return 0;
    let cx = 0;
    let cz = 0;
    for (const p of building.pts) {
      cx += p[0];
      cz += p[1];
    }
    const n = Math.max(1, building.pts.length);
    best = Math.min(best, Math.hypot(cx / n - x, cz / n - z));
  }
  return best;
}

function nearestRoadPoint(roads: RoadFeature[], x: number, z: number): { x: number; z: number } {
  const driveable = new Set(["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"]);
  const preferred = roads.filter((road) => driveable.has(road.type));
  const pool = preferred.length > 0 ? preferred : roads;
  let best = { x, z, dist: Number.POSITIVE_INFINITY };
  for (const road of pool) {
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      const dist = Math.hypot(px - x, pz - z);
      if (dist < best.dist) {
        best = { x: px, z: pz, dist };
      }
    }
  }
  return best;
}

export function scenicRoadPoint(
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  x: number,
  z: number,
  poiId: string,
): { x: number; z: number } {
  const driveable = new Set(["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"]);
  const preferredNames = poiId === "antonius" ? ["Odenthaler Straße", "Altenberger Straße", "Alte Schulstraße"] : [];
  const preferred = roads.filter((road) => driveable.has(road.type));
  const named = preferred.filter((road) => preferredNames.includes(road.name ?? ""));
  const pool = named.length > 0 ? named : preferred.length > 0 ? preferred : roads;
  let best = { x, z, score: Number.NEGATIVE_INFINITY };
  for (const road of pool) {
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const steps = Math.max(1, Math.ceil(len / 4));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = a[0] + dx * t;
        const pz = a[1] + dz * t;
        const dist = Math.hypot(px - x, pz - z);
        if (dist < 18 || dist > 62) continue;
        const clearance = buildingClearance(buildings, px, pz);
        if (clearance < 7) continue;
        const namedBonus = preferredNames.includes(road.name ?? "") ? 8 : 0;
        const score = namedBonus + clearance * 0.35 - Math.abs(dist - 36) * 0.12;
        if (score > best.score) {
          best = { x: px, z: pz, score };
        }
      }
    }
  }
  if (best.score === Number.NEGATIVE_INFINITY) {
    return nearestRoadPoint(roads, x, z);
  }
  return best;
}

export function teleportTarget(
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  poiId: string,
  x: number,
  z: number,
): { x: number; z: number } {
  if (poiId === "antonius") return { x: -80, z: -0.4 };
  return scenicRoadPoint(roads, buildings, x, z, poiId);
}
