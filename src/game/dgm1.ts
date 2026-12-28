import { BASE_ELEVATION_M } from "./coords";

export interface Dgm1Meta {
  gridN: number;
  offset: number;
  scale: number;
  baseElevation: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  spacingM: number;
}

export interface Dgm1Grid {
  meta: Dgm1Meta;
  heights: Float32Array;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function decodeDgm1(meta: Dgm1Meta, buffer: ArrayBuffer): Dgm1Grid {
  const expected = meta.gridN * meta.gridN * 2;
  if (buffer.byteLength < expected) {
    throw new Error(`DGM1-Daten unvollständig (${buffer.byteLength} statt ${expected} Bytes).`);
  }
  const view = new DataView(buffer);
  const heights = new Float32Array(meta.gridN * meta.gridN);
  const base = meta.baseElevation ?? BASE_ELEVATION_M;
  for (let i = 0; i < heights.length; i++) {
    const raw = view.getUint16(i * 2, true);
    heights[i] = meta.offset + raw * meta.scale - base;
  }
  return { meta, heights };
}

export function sampleDgm1(grid: Dgm1Grid, x: number, z: number): number {
  const { gridN, minX, minZ, spacingM } = grid.meta;
  const col = clamp((x - minX) / spacingM, 0, gridN - 1);
  const row = clamp((z - minZ) / spacingM, 0, gridN - 1);
  const c0 = Math.floor(col);
  const r0 = Math.floor(row);
  const c1 = Math.min(gridN - 1, c0 + 1);
  const r1 = Math.min(gridN - 1, r0 + 1);
  const tx = col - c0;
  const tz = row - r0;
  const h00 = grid.heights[r0 * gridN + c0] ?? 0;
  const h10 = grid.heights[r0 * gridN + c1] ?? h00;
  const h01 = grid.heights[r1 * gridN + c0] ?? h00;
  const h11 = grid.heights[r1 * gridN + c1] ?? h00;
  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

export function dgm1Range(grid: Dgm1Grid): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of grid.heights) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}
