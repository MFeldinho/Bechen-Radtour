import { CENTER_LAT, CENTER_LON, M_PER_LAT, M_PER_LON } from "./constants";

export interface LocalPoint {
  x: number;
  z: number;
}

/** Lokale Meter: +X = Ost, +Z = Süd, Ursprung = Bechener Esel. */
export function lonLatToLocal(lon: number, lat: number): LocalPoint {
  return {
    x: (lon - CENTER_LON) * M_PER_LON,
    z: -(lat - CENTER_LAT) * M_PER_LAT,
  };
}

export function localToLonLat(x: number, z: number): { lon: number; lat: number } {
  return {
    lon: CENTER_LON + x / M_PER_LON,
    lat: CENTER_LAT - z / M_PER_LAT,
  };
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
