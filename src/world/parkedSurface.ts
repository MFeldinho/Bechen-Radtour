import type { RoadFeature } from "../game/worldData";
import { PARK_BAY_INNER_M, PARK_BAY_WIDTH_M, roadHasParkingBay } from "./parkingBay";
import { PARK_LIFT_EXTRA, roadLiftFor } from "./roads";
import { roadHalfWidth } from "./roadWidth";
import { ROUNDABOUT_ARC_ISLAND } from "./roundaboutArc";

const ROUNDABOUT_OUTER_R = 13.4;
const PARK_BAY_CLEAR_M = 2.4;

function densify(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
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

function bayRoad(roads: RoadFeature[], x: number, z: number): RoadFeature | null {
  for (const road of roads) {
    if (!roadHasParkingBay(road) || road.pts.length < 2) continue;
    const half = roadHalfWidth(road.type);
    const inner = half + PARK_BAY_INNER_M;
    const outer = inner + PARK_BAY_WIDTH_M;
    const line = densify(road.pts, 3.2);
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      if (Math.hypot(mx - ROUNDABOUT_ARC_ISLAND.x, mz - ROUNDABOUT_ARC_ISLAND.z) < ROUNDABOUT_OUTER_R + PARK_BAY_CLEAR_M) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      const px = x - a[0];
      const pz = z - a[1];
      const along = px * tx + pz * tz;
      if (along < -0.05 || along > len + 0.05) continue;
      const lateral = Math.abs(px * -tz + pz * tx);
      if (lateral >= inner - 0.02 && lateral <= outer + 0.02) return road;
    }
  }
  return null;
}

/** Nur für geparkte Autos: die Bucht der zugehörigen Straße mitzählen. */
export function parkedSurfaceSampler(
  roads: RoadFeature[],
  terrain: (x: number, z: number) => number,
  drawn: (x: number, z: number) => number,
): (x: number, z: number) => number {
  return (x, z) => {
    const base = drawn(x, z);
    const road = bayRoad(roads, x, z);
    if (!road) return base;
    return Math.max(base, terrain(x, z) + roadLiftFor(road) + PARK_LIFT_EXTRA);
  };
}
