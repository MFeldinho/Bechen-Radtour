import { BASE_ELEVATION_M } from "../game/constants";
import type { BuildingFeature } from "../game/worldData";
import { pointInPolygon } from "../world/geom";
import { buildBuildingIndex, insideBuilding } from "../world/spatial";

export interface Lod2Height {
  center: [number, number];
  topElevationM: number;
  measuredHeight?: number;
  osmIndices?: number[];
}

export function createBuildingTopLookup(
  buildings: BuildingFeature[],
  lod2: Lod2Height[],
  ground: (x: number, z: number) => number,
  liftAt: (x: number, z: number) => number,
): { inside: (x: number, z: number) => boolean; top: (x: number, z: number) => number } {
  const index = buildBuildingIndex(buildings);
  const tops = buildings.map((building, osmIndex) => {
    let top = Number.NEGATIVE_INFINITY;
    for (const item of lod2) {
      if (item.osmIndices?.includes(osmIndex)) {
        top = Math.max(top, item.topElevationM - BASE_ELEVATION_M);
      }
    }
    if (!Number.isFinite(top)) {
      const cx = building.pts.reduce((sum, point) => sum + point[0], 0) / Math.max(1, building.pts.length);
      const cz = building.pts.reduce((sum, point) => sum + point[1], 0) / Math.max(1, building.pts.length);
      let best = Infinity;
      for (const item of lod2) {
        const dist = Math.hypot(item.center[0] - cx, item.center[1] - cz);
        if (dist < best && dist < 18 && pointInPolygon(item.center[0], item.center[1], building.pts)) {
          best = dist;
          top = item.topElevationM - BASE_ELEVATION_M;
        }
      }
    }
    if (!Number.isFinite(top)) top = ground(building.pts[0]?.[0] ?? 0, building.pts[0]?.[1] ?? 0) + 6;
    return top;
  });

  return {
    inside: (x, z) => insideBuilding(x, z, index.index, index.buildings),
    top: (x, z) => {
      let top = Number.NEGATIVE_INFINITY;
      for (const id of index.index.query(x, z, 30)) {
        const building = buildings[id];
        if (building && pointInPolygon(x, z, building.pts)) top = Math.max(top, tops[id] ?? top);
      }
      if (!Number.isFinite(top)) return ground(x, z) + 6;
      return top + liftAt(x, z);
    },
  };
}
