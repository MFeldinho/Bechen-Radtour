export const slopeSpanM = 8;

/** Grade along heading from the terrain mesh, sampled over about 8 m. Positive means uphill ahead. */
export function terrainSlope(
  sample: (x: number, z: number) => number,
  x: number,
  z: number,
  headingDeg: number,
): number {
  const rad = (headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  const half = slopeSpanM * 0.5;
  const ahead = sample(x + fx * half, z + fz * half);
  const behind = sample(x - fx * half, z - fz * half);
  return (ahead - behind) / slopeSpanM;
}
