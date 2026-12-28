import { fetchJson } from "./assets";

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
  coordinateSystem?: string;
  E0?: number;
  N0?: number;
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
  roads: RoadFeature[];
  buildings: BuildingFeature[];
  areas: AreaFeature[];
}

export async function loadWorldData(): Promise<WorldData> {
  return fetchJson<WorldData>("bechen-osm-utm.json");
}
