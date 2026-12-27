const A = 6378137.0;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
const LON0 = (9 * Math.PI) / 180;

export const BECHEN_GEOID_METERS = 46.7;

export function utm32ToLonLat(easting: number, northing: number): { lon: number; lat: number } {
  const x = easting - 500000.0;
  const y = northing;
  const m = y / K0;
  const mu = m / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 * E2 * E2) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 * e1 * e1) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 * e1 * e1 * e1) / 32) * Math.sin(4 * mu) +
    ((151 * e1 * e1 * e1) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 * e1 * e1 * e1) / 512) * Math.sin(8 * mu);
  const sinPhi = Math.sin(phi1);
  const cosPhi = Math.cos(phi1);
  const tanPhi = Math.tan(phi1);
  const n1 = A / Math.sqrt(1 - E2 * sinPhi * sinPhi);
  const t1 = tanPhi * tanPhi;
  const c1 = EP2 * cosPhi * cosPhi;
  const r1 = (A * (1 - E2)) / Math.pow(1 - E2 * sinPhi * sinPhi, 1.5);
  const d = x / (n1 * K0);
  const lat =
    phi1 -
    ((n1 * tanPhi) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    LON0 +
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5) / 120) /
      cosPhi;
  return { lon: (lon * 180) / Math.PI, lat: (lat * 180) / Math.PI };
}

export function lonLatToUtm32(lonDeg: number, latDeg: number): { easting: number; northing: number } {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const n = A / Math.sqrt(1 - E2 * Math.sin(lat) * Math.sin(lat));
  const t = Math.tan(lat) * Math.tan(lat);
  const c = EP2 * Math.cos(lat) * Math.cos(lat);
  const aa = Math.cos(lat) * (lon - LON0);
  const m =
    A *
    ((1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 * E2 * E2) / 256) * lat -
      ((3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 * E2 * E2) / 1024) * Math.sin(2 * lat) +
      ((15 * E2 * E2) / 256 + (45 * E2 * E2 * E2) / 1024) * Math.sin(4 * lat) -
      ((35 * E2 * E2 * E2) / 3072) * Math.sin(6 * lat));
  const easting =
    500000 +
    K0 *
      n *
      (aa +
        ((1 - t + c) * aa ** 3) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * aa ** 5) / 120);
  const northing =
    K0 *
    (m +
      n *
        Math.tan(lat) *
        ((aa * aa) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * aa ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * aa ** 6) / 720));
  return { easting, northing };
}

export function looksProjected(x: number, y: number): boolean {
  return Math.abs(x) > 180 || Math.abs(y) > 90;
}
