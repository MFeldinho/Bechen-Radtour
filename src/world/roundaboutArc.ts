import type { RoadFeature } from "../game/worldData";

/** Dieselbe Kreiselmitte wie die Zeichnung. */
export const ROUNDABOUT_ARC_ISLAND = { x: 19.68, z: -13.03 };
/** Als Ringstück gilt nur, was vollständig nahe an der Mitte liegt. */
export const ROUNDABOUT_ARC_RADIUS_M = 15;

export function isRoundaboutArc(road: RoadFeature): boolean {
  if (road.pts.length < 2) return false;
  return road.pts.every(
    (point) => Math.hypot(point[0] - ROUNDABOUT_ARC_ISLAND.x, point[1] - ROUNDABOUT_ARC_ISLAND.z) <= ROUNDABOUT_ARC_RADIUS_M,
  );
}
