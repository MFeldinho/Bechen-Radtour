import type { RoadFeature } from "../game/worldData";
import { collectRoadSamples } from "./roadside";

export interface BusStop {
  name: string;
  x: number;
  z: number;
  roadX: number;
  roadZ: number;
  yaw: number;
}

/** Gezeichnete Haltestellen: Bechen Mitte und die Haltestelle an der Kirche. */
export function busStops(roads: RoadFeature[]): BusStop[] {
  const stops: BusStop[] = [{ name: "Bechen Mitte", x: 16, z: 12, roadX: 16, roadZ: 12, yaw: 0 }];
  const roadSamples = collectRoadSamples(roads, 280);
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
