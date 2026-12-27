import type { AreaFeature, BuildingFeature, RoadFeature } from "../game/worldData";
import { pointInPolygon } from "./geom";
import { roadWidthFor } from "./roads";

export class SpatialIndex {
  private cells = new Map<string, number[]>();
  private cellSize: number;

  constructor(cellSize = 24) {
    this.cellSize = cellSize;
  }

  private key(ix: number, iz: number): string {
    return `${ix}:${iz}`;
  }

  insert(x: number, z: number, id: number): void {
    const ix = Math.floor(x / this.cellSize);
    const iz = Math.floor(z / this.cellSize);
    const key = this.key(ix, iz);
    const list = this.cells.get(key) ?? [];
    list.push(id);
    this.cells.set(key, list);
  }

  query(x: number, z: number, radius: number): number[] {
    const r = Math.ceil(radius / this.cellSize);
    const ix = Math.floor(x / this.cellSize);
    const iz = Math.floor(z / this.cellSize);
    const out: number[] = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const list = this.cells.get(this.key(ix + dx, iz + dz));
        if (list) out.push(...list);
      }
    }
    return out;
  }
}

export function buildRoadIndex(roads: RoadFeature[]): { index: SpatialIndex; samples: { x: number; z: number; r: number }[] } {
  const index = new SpatialIndex(20);
  const samples: { x: number; z: number; r: number }[] = [];
  for (const road of roads) {
    const radius = roadWidthFor(road) * 0.5 + 1.6;
    for (let i = 0; i < road.pts.length; i++) {
      const [x, z] = road.pts[i]!;
      const id = samples.length;
      samples.push({ x, z, r: radius });
      index.insert(x, z, id);
      if (i > 0) {
        const prev = road.pts[i - 1]!;
        const mx = (prev[0] + x) * 0.5;
        const mz = (prev[1] + z) * 0.5;
        const mid = samples.length;
        samples.push({ x: mx, z: mz, r: radius });
        index.insert(mx, mz, mid);
      }
    }
  }
  return { index, samples };
}

export function nearRoad(
  x: number,
  z: number,
  index: SpatialIndex,
  samples: { x: number; z: number; r: number }[],
): boolean {
  for (const id of index.query(x, z, 12)) {
    const sample = samples[id];
    if (!sample) continue;
    if (Math.hypot(sample.x - x, sample.z - z) <= sample.r) {
      return true;
    }
  }
  return false;
}

export function buildBuildingIndex(buildings: BuildingFeature[]): { index: SpatialIndex; buildings: BuildingFeature[] } {
  const index = new SpatialIndex(28);
  buildings.forEach((building, id) => {
    let x = 0;
    let z = 0;
    for (const p of building.pts) {
      x += p[0];
      z += p[1];
    }
    const n = Math.max(1, building.pts.length);
    index.insert(x / n, z / n, id);
  });
  return { index, buildings };
}

export function insideBuilding(
  x: number,
  z: number,
  index: SpatialIndex,
  buildings: BuildingFeature[],
): boolean {
  for (const id of index.query(x, z, 30)) {
    const building = buildings[id];
    if (building && pointInPolygon(x, z, building.pts)) {
      return true;
    }
  }
  return false;
}

export function plantableAreas(areas: AreaFeature[]): AreaFeature[] {
  return areas.filter((area) => ["forest", "wood", "scrub", "meadow", "grass", "grassland", "orchard"].includes(area.kind));
}
