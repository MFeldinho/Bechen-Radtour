import { lonLatToLocal } from "./coords";
import { POIS } from "./pois";

export interface Checkpoint {
  id: string;
  poiId: string;
  name: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  heightOffsetM: number;
  radiusM: number;
  aerial: boolean;
  points: number;
}

function poiById(id: string) {
  const poi = POIS.find((item) => item.id === id);
  if (!poi) {
    throw new Error(`POI fehlt: ${id}`);
  }
  return poi;
}

function pair(poiId: string, groundName: string, airName: string, groundPoints: number, airPoints: number): Checkpoint[] {
  const poi = poiById(poiId);
  const local = lonLatToLocal(poi.lon, poi.lat);
  return [
    {
      id: `cp-${poiId}`,
      poiId,
      name: groundName,
      lon: poi.lon,
      lat: poi.lat,
      x: local.x,
      z: local.z,
      heightOffsetM: 2.2,
      radiusM: 16,
      aerial: false,
      points: groundPoints,
    },
    {
      id: `air-${poiId}`,
      poiId,
      name: airName,
      lon: poi.lon,
      lat: poi.lat,
      x: local.x,
      z: local.z,
      heightOffsetM: 85,
      radiusM: 28,
      aerial: true,
      points: airPoints,
    },
  ];
}

export const CHECKPOINTS: Checkpoint[] = [
  ...pair("esel", "Bechener Esel", "Luft: Bechener Esel", 250, 400),
  ...pair("antonius", "St. Antonius Einsiedler", "Luft: Kirchturm", 250, 400),
  ...pair("dorfmitte", "Dorfmitte Bechen", "Luft: Dorfmitte", 250, 400),
  ...pair("grundschule", "Kath. Grundschule Bechen", "Luft: Grundschule", 250, 400),
  ...pair("feuerwehr", "Feuerwehr Bechen", "Luft: Feuerwehr", 250, 400),
  ...pair("koeln-sued", "Kölner Straße Süd", "Luft: Kölner Straße Süd", 250, 400),
];

export function distanceMeters(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function collectCheckpoint(
  collected: ReadonlySet<string>,
  checkpoint: Checkpoint,
  lon: number,
  lat: number,
  heightM: number,
  groundHeightM: number,
): boolean {
  if (collected.has(checkpoint.id)) {
    return false;
  }
  const horizontal = distanceMeters(lon, lat, checkpoint.lon, checkpoint.lat);
  const targetHeight = groundHeightM + checkpoint.heightOffsetM;
  const vertical = Math.abs(heightM - targetHeight);
  return horizontal <= checkpoint.radiusM && vertical <= Math.max(14, checkpoint.radiusM * 0.7);
}

export function collectNearby(
  collected: Set<string>,
  lon: number,
  lat: number,
  heightM: number,
  groundHeightM: number,
): string[] {
  const gained: string[] = [];
  for (const checkpoint of CHECKPOINTS) {
    if (collectCheckpoint(collected, checkpoint, lon, lat, heightM, groundHeightM)) {
      collected.add(checkpoint.id);
      gained.push(checkpoint.id);
    }
  }
  return gained;
}

export function nextOpenCheckpoint(collected: ReadonlySet<string>, lon: number, lat: number): Checkpoint | null {
  let best: Checkpoint | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const checkpoint of CHECKPOINTS) {
    if (collected.has(checkpoint.id)) {
      continue;
    }
    const dist = distanceMeters(lon, lat, checkpoint.lon, checkpoint.lat);
    if (dist < bestDist) {
      best = checkpoint;
      bestDist = dist;
    }
  }
  return best;
}

export function headingToCheckpoint(lon: number, lat: number, checkpoint: Checkpoint): number {
  const dEast = (checkpoint.lon - lon) * Math.cos((lat * Math.PI) / 180);
  const dNorth = checkpoint.lat - lat;
  const deg = (Math.atan2(dEast, dNorth) * 180) / Math.PI;
  return (deg + 360) % 360;
}
