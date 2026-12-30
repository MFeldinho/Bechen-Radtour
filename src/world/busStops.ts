import type { RoadFeature } from "../game/worldData";
import { roadHalfWidth } from "./roadWidth";

export interface BusStop {
  name: string;
  x: number;
  z: number;
  roadX: number;
  roadZ: number;
  yaw: number;
}

function yawOf(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

function samples(roads: RoadFeature[]): { x: number; z: number; yaw: number; half: number }[] {
  const out: { x: number; z: number; yaw: number; half: number }[] = [];
  for (const road of roads) {
    if (road.pts.length < 2) continue;
    const half = roadHalfWidth(road.type);
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const yaw = yawOf(dx, dz);
      const steps = Math.max(1, Math.round(len / 4));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        out.push({ x: a[0] + dx * t, z: a[1] + dz * t, yaw, half });
      }
    }
  }
  return out;
}

/** Gezeichnete Haltestellen: Bechen Mitte und die Haltestelle an der Kirche. */
export function busStops(roads: RoadFeature[]): BusStop[] {
  const stops: BusStop[] = [{ name: "Bechen Mitte", x: 16, z: 12, roadX: 16, roadZ: 12, yaw: 0 }];
  const roadSamples = samples(roads);
  if (roadSamples.length === 0) return stops;
  const churchStopRoad = roadSamples.reduce((best, item) => {
    const dist = Math.hypot(item.x + 86, item.z + 1.7);
    return dist < best.dist ? { item, dist } : best;
  }, { item: roadSamples[0]!, dist: Number.POSITIVE_INFINITY }).item;
  const rightX = Math.cos(churchStopRoad.yaw);
  const rightZ = -Math.sin(churchStopRoad.yaw);
  const side = churchStopRoad.z > -1.7 ? 1 : -1;
  const extra = churchStopRoad.half + 1.15;
  const churchWalk = {
    x: churchStopRoad.x + rightX * side * extra,
    z: churchStopRoad.z + rightZ * side * extra,
  };
  const churchNorth = { x: churchStopRoad.x, z: churchStopRoad.z + churchStopRoad.half + 1.2 };
  const spot = churchNorth.z > churchStopRoad.z ? churchNorth : churchWalk;
  stops.push({
    name: "Kirche",
    x: spot.x,
    z: spot.z,
    roadX: churchStopRoad.x,
    roadZ: churchStopRoad.z,
    yaw: churchStopRoad.yaw,
  });
  return stops;
}
