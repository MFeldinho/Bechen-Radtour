export const ZEBRA_BAR_WIDTH_M = 0.5;
export const ZEBRA_BAR_LENGTH_M = 3.6;
export const ZEBRA_GAP_M = 0.5;
export const ZEBRA_CROSSING = { x: 8.2, z: 16.4 };
export const ZEBRA_MARKING_CLEAR_M = 12.4;
export const ZEBRA_EDGE_CLEAR_M = 6.2;

export function inZebraMarkingClearZone(x: number, z: number): boolean {
  return Math.hypot(x - ZEBRA_CROSSING.x, z - ZEBRA_CROSSING.z) < ZEBRA_MARKING_CLEAR_M;
}

export function inZebraEdgeClearZone(x: number, z: number): boolean {
  return Math.hypot(x - ZEBRA_CROSSING.x, z - ZEBRA_CROSSING.z) < ZEBRA_EDGE_CLEAR_M;
}

export interface ZebraBar {
  x: number;
  z: number;
  yaw: number;
  longX: number;
  longZ: number;
}

export function roadTangent(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export function roadRight(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

/** German zebra bars: long axis along the road, spaced across the carriageway. */
export function zebraBars(x: number, z: number, yaw: number, halfWidth: number): ZebraBar[] {
  const forward = roadTangent(yaw);
  const right = roadRight(yaw);
  const pitch = ZEBRA_BAR_WIDTH_M + ZEBRA_GAP_M;
  const usable = Math.max(pitch, halfWidth * 2 - 0.7);
  const count = Math.max(4, Math.floor(usable / pitch));
  const bars: ZebraBar[] = [];
  for (let i = 0; i < count; i++) {
    const across = (i - (count - 1) / 2) * pitch;
    bars.push({
      x: x + right.x * across,
      z: z + right.z * across,
      yaw,
      longX: forward.x,
      longZ: forward.z,
    });
  }
  return bars;
}

export function zebraLongAxisParallel(bar: ZebraBar, yaw: number, minDot = 0.98): boolean {
  const tangent = roadTangent(yaw);
  const dot = Math.abs(bar.longX * tangent.x + bar.longZ * tangent.z);
  return dot >= minDot;
}

/** World direction of a zebra plane whose local +Y is the 3–4 m bar length. */
export function zebraMeshLongAxis(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
