export interface Checkpoint {
  id: string;
  name: string;
  lon: number;
  lat: number;
  heightOffsetM: number;
  radiusM: number;
  aerial: boolean;
}

export const CHECKPOINTS: Checkpoint[] = [
  { id: "cp-esel", name: "Eselplatz", lon: 7.20993, lat: 51.04052, heightOffsetM: 2, radiusM: 18, aerial: false },
  { id: "cp-kirche", name: "Kirchhof", lon: 7.20823, lat: 51.04073, heightOffsetM: 2, radiusM: 20, aerial: false },
  { id: "cp-schule", name: "Schulweg", lon: 7.21217, lat: 51.04143, heightOffsetM: 2, radiusM: 22, aerial: false },
  { id: "cp-bauer", name: "Bäckerei Bauer", lon: 7.20976, lat: 51.03998, heightOffsetM: 2, radiusM: 16, aerial: false },
  { id: "cp-dhunn", name: "Dhünnbalkon", lon: 7.20831, lat: 51.04101, heightOffsetM: 2, radiusM: 16, aerial: false },
  { id: "cp-maternus", name: "Maternuskapelle", lon: 7.21141, lat: 51.03465, heightOffsetM: 2, radiusM: 18, aerial: false },
  { id: "cp-sport", name: "Sportplatz", lon: 7.228, lat: 51.04463, heightOffsetM: 2, radiusM: 28, aerial: false },
  { id: "cp-feuerwehr", name: "Feuerwehr", lon: 7.21197, lat: 51.04173, heightOffsetM: 2, radiusM: 18, aerial: false },
  { id: "air-mitte", name: "Luft: Ortsmitte", lon: 7.2099, lat: 51.0403, heightOffsetM: 90, radiusM: 36, aerial: true },
  { id: "air-kirche", name: "Luft: Kirchturm", lon: 7.20823, lat: 51.04073, heightOffsetM: 120, radiusM: 40, aerial: true },
  { id: "air-sport", name: "Luft: Sportplatz", lon: 7.2275, lat: 51.0444, heightOffsetM: 110, radiusM: 42, aerial: true },
  { id: "air-nord", name: "Luft: Bechen Nord", lon: 7.2145, lat: 51.0462, heightOffsetM: 140, radiusM: 45, aerial: true },
];

export function distanceMeters(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
): number {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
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
