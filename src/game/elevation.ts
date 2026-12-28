import { sampleDgm1, type Dgm1Grid } from "./dgm1";

export function sampleGroundHeight(grid: Dgm1Grid, x: number, z: number): number {
  return sampleDgm1(grid, x, z);
}

export function elevationRange(grid: Dgm1Grid): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of grid.heights) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}
