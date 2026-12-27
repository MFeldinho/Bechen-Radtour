export interface WorldMeta {
  centerLat: number;
  centerLon: number;
  south: number;
  north: number;
  west: number;
  east: number;
  mPerLat: number;
  mPerLon: number;
  radiusM: number;
}

export interface ElevationGrid {
  gridN: number;
  south: number;
  north: number;
  west: number;
  east: number;
  elevations: number[];
}

export interface RoadFeature {
  type: string;
  name?: string | null;
  surface?: string | null;
  pts: [number, number][];
}

export interface BuildingFeature {
  type: string;
  pts: [number, number][];
}

export interface AreaFeature {
  kind: string;
  pts: [number, number][];
}

export interface WorldData {
  meta: WorldMeta;
  elevation: ElevationGrid;
  roads: RoadFeature[];
  buildings: BuildingFeature[];
  areas: AreaFeature[];
}

export async function loadWorldData(): Promise<WorldData> {
  const url = `${import.meta.env.BASE_URL}data/bechen-world-data.json`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Weltdaten konnten nicht geladen werden (${response.status}).`);
  }
  return (await response.json()) as WorldData;
}
