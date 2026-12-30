import type { RoadFeature } from "../game/worldData";
import { roadHalfWidth } from "./roadWidth";
import { ROUNDABOUT_ARC_ISLAND } from "./roundaboutArc";

/** Abstand der inneren Buchtkante zur Fahrbahnkante, gleiche Werte wie die Zeichnung. */
export const PARK_BAY_INNER_M = 1.78;
/** Breite der gezeichneten Parkbucht. */
export const PARK_BAY_WIDTH_M = 2.28;
export const PARK_BAY_CLEAR_M = 2.4;

const ROUNDABOUT_OUTER_R = 13.4;

export function roadHasParkingBay(road: RoadFeature): boolean {
  const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
  const villageCore = road.pts.some((point) => Math.abs(point[0]) < 240 && Math.abs(point[1]) < 240);
  const asphalt = !["gravel", "fine_gravel", "dirt", "ground", "unpaved", "earth", "grass", "compacted", "pebblestone"].includes(
    road.surface ?? "",
  );
  const pavedType = !["track", "path", "footway", "steps", "bridleway", "service", "pedestrian", "platform"].includes(road.type);
  return (
    asphalt &&
    pavedType &&
    villageCore &&
    (namedMain || road.type === "primary" || road.type === "secondary")
  );
}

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

/** Punkt liegt auf der tatsächlich gezeichneten Bucht. */
export function parkingBayContains(roads: RoadFeature[], x: number, z: number): boolean {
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
      if (lateral >= inner - 0.02 && lateral <= outer + 0.02) return true;
    }
  }
  return false;
}
