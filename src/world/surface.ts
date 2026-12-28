import type { RoadFeature } from "../game/worldData";
import { ROUNDABOUT_INNER_R, ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "./landmarks";
import {
  PARK_LIFT_EXTRA,
  ROUNDABOUT_LIFT,
  WALK_LIFT_EXTRA,
  roadHasParkingBay,
  roadHasVillageWalk,
  roadLiftFor,
  roadWidthFor,
} from "./roads";

interface SurfaceHit {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
  lift: number;
  walk: boolean;
  park: boolean;
}

const CELL = 12;

function cellKey(ix: number, iz: number): string {
  return `${ix}:${iz}`;
}

function densify(pts: [number, number][], step = 4): [number, number][] {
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

function distToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

export function createSurfaceSampler(
  roads: RoadFeature[],
  terrain: (x: number, z: number) => number,
): (x: number, z: number) => number {
  const cells = new Map<string, SurfaceHit[]>();
  const addHit = (hit: SurfaceHit) => {
    const minX = Math.min(hit.ax, hit.bx) - hit.half - 4.6;
    const maxX = Math.max(hit.ax, hit.bx) + hit.half + 4.6;
    const minZ = Math.min(hit.az, hit.bz) - hit.half - 4.6;
    const maxZ = Math.max(hit.az, hit.bz) + hit.half + 4.6;
    for (let iz = Math.floor(minZ / CELL); iz <= Math.floor(maxZ / CELL); iz++) {
      for (let ix = Math.floor(minX / CELL); ix <= Math.floor(maxX / CELL); ix++) {
        const key = cellKey(ix, iz);
        const list = cells.get(key) ?? [];
        list.push(hit);
        cells.set(key, list);
      }
    }
  };

  for (const road of roads) {
    if (road.pts.length < 2) continue;
    const line = densify(road.pts, 4);
    const half = roadWidthFor(road) * 0.5;
    const lift = roadLiftFor(road);
    const walk = roadHasVillageWalk(road);
    const park = roadHasParkingBay(road);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      addHit({ ax: a[0], az: a[1], bx: b[0], bz: b[1], half, lift, walk, park });
    }
  }

  return (x: number, z: number) => {
    const ground = terrain(x, z);
    const ring = Math.hypot(x - ROUNDABOUT_ISLAND.x, z - ROUNDABOUT_ISLAND.z);
    let lift = 0;
    if (ring >= ROUNDABOUT_INNER_R - 0.15 && ring <= ROUNDABOUT_OUTER_R + 0.2) {
      lift = ROUNDABOUT_LIFT;
    }
    const list = cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (list) {
      let best: SurfaceHit | undefined;
      let bestDist = Infinity;
      for (const hit of list) {
        const dist = distToSegment(x, z, hit.ax, hit.az, hit.bx, hit.bz);
        if (dist < bestDist) {
          bestDist = dist;
          best = hit;
        }
      }
      if (best) {
        if (bestDist <= best.half + 0.08) {
          lift = Math.max(lift, best.lift);
        } else if (best.walk && bestDist <= best.half + 1.72) {
          lift = Math.max(lift, best.lift + WALK_LIFT_EXTRA);
        } else if (best.park && bestDist <= best.half + 4.2) {
          lift = Math.max(lift, best.lift + PARK_LIFT_EXTRA);
        }
      }
    }
    return ground + lift;
  };
}

export const WHEEL_CLEARANCE_M = 0.01;
