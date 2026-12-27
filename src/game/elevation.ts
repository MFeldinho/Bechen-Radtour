import type { ElevationGrid } from "./worldData";
import { localToLonLat } from "./coords";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * EU-DEM 10×10: Zeile 0 = Norden, Spalte 0 = Westen.
 * Bilineare Abtastung mit Smoothstep für weiches Bergisches-Land-Relief.
 */
export function sampleElevationGrid(grid: ElevationGrid, lon: number, lat: number): number {
  const n = grid.gridN;
  const u = clamp((lon - grid.west) / (grid.east - grid.west), 0, 1);
  const v = clamp((grid.north - lat) / (grid.north - grid.south), 0, 1);
  const x = u * (n - 1);
  const y = v * (n - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(n - 1, x0 + 1);
  const y1 = Math.min(n - 1, y0 + 1);
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);
  const h00 = grid.elevations[y0 * n + x0] ?? 0;
  const h10 = grid.elevations[y0 * n + x1] ?? h00;
  const h01 = grid.elevations[y1 * n + x0] ?? h00;
  const h11 = grid.elevations[y1 * n + x1] ?? h00;
  return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), ty);
}

export function sampleGroundHeight(grid: ElevationGrid, x: number, z: number): number {
  const geo = localToLonLat(x, z);
  return sampleElevationGrid(grid, geo.lon, geo.lat);
}

export function elevationRange(grid: ElevationGrid): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of grid.elevations) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}
