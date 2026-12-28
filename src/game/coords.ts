export interface LocalPoint {
  x: number;
  z: number;
}

/** EPSG:25832 Ursprung am Bechener Esel. */
export const UTM_E0 = 374505.5;
export const UTM_N0 = 5655855.1;
export const BASE_ELEVATION_M = 240.0;

const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const UTM_K0 = 0.9996;
const UTM_ZONE32_LON0 = (9 * Math.PI) / 180;

function wgs84ToUtm32(lon: number, lat: number): { easting: number; northing: number } {
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const latr = (lat * Math.PI) / 180;
  const lonr = (lon * Math.PI) / 180;
  const sinLat = Math.sin(latr);
  const cosLat = Math.cos(latr);
  const tanLat = Math.tan(latr);
  const n = WGS84_A / Math.sqrt(1 - e2 * sinLat * sinLat);
  const t = tanLat * tanLat;
  const c = ep2 * cosLat * cosLat;
  const a = (lonr - UTM_ZONE32_LON0) * cosLat;
  const m =
    WGS84_A *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * latr -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * latr) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * latr) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * latr));
  const easting =
    500000 +
    UTM_K0 *
      n *
      (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * a ** 5) / 120);
  const northing =
    UTM_K0 *
    (m +
      n *
        tanLat *
        ((a * a) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * a ** 6) / 720));
  return { easting, northing };
}

function utm32ToWgs84(easting: number, northing: number): { lon: number; lat: number } {
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const m = northing / UTM_K0;
  const mu = m / (WGS84_A * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sinPhi = Math.sin(phi1);
  const cosPhi = Math.cos(phi1);
  const tanPhi = Math.tan(phi1);
  const n1 = WGS84_A / Math.sqrt(1 - e2 * sinPhi * sinPhi);
  const r1 = (WGS84_A * (1 - e2)) / (1 - e2 * sinPhi * sinPhi) ** 1.5;
  const t1 = tanPhi * tanPhi;
  const c1 = ep2 * cosPhi * cosPhi;
  const d = (easting - 500000) / (n1 * UTM_K0);
  const lat =
    phi1 -
    ((n1 * tanPhi) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    UTM_ZONE32_LON0 +
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) /
      cosPhi;
  return { lon: (lon * 180) / Math.PI, lat: (lat * 180) / Math.PI };
}

/** Lokale Meter: +X = UTM-Ost, +Z = UTM-Süd, Ursprung = Bechener Esel. */
export function lonLatToLocal(lon: number, lat: number): LocalPoint {
  const utm = wgs84ToUtm32(lon, lat);
  return {
    x: utm.easting - UTM_E0,
    z: -(utm.northing - UTM_N0),
  };
}

export function localToLonLat(x: number, z: number): { lon: number; lat: number } {
  return utm32ToWgs84(x + UTM_E0, UTM_N0 - z);
}

export function headingToVector(headingDeg: number): LocalPoint {
  const rad = (headingDeg * Math.PI) / 180;
  return {
    x: Math.sin(rad),
    z: -Math.cos(rad),
  };
}

export function wrapHeading(deg: number): number {
  let value = deg % 360;
  if (value < 0) value += 360;
  return value;
}

export function headingBetween(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return wrapHeading(deg);
}

export function distance2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function relativeToNhn(y: number): number {
  return y + BASE_ELEVATION_M;
}
