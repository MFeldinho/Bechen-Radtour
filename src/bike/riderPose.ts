export const RIDER_UPPER_ARM_M = 0.24;
export const RIDER_LOWER_ARM_M = 0.23;
export const RIDER_GRIP_L = { x: -0.4, y: 1.04, z: -0.56 };
export const RIDER_GRIP_R = { x: 0.4, y: 1.04, z: -0.56 };
export const RIDER_SHOULDER_LOCAL_L = { x: -0.17, y: 0.32, z: -0.21 };
export const RIDER_SHOULDER_LOCAL_R = { x: 0.17, y: 0.32, z: -0.21 };

export interface RiderPoint {
  x: number;
  y: number;
  z: number;
}

export function torsoPoint(
  local: RiderPoint,
  sway: number,
  hipY: number,
  hipZ: number,
  torsoPitch: number,
): RiderPoint {
  const c = Math.cos(torsoPitch);
  const s = Math.sin(torsoPitch);
  return {
    x: local.x + sway * 0.6,
    y: local.y * c - local.z * s + hipY + 0.02,
    z: local.y * s + local.z * c + hipZ - 0.01,
  };
}

function dist(a: RiderPoint, b: RiderPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Two-bone reach: the hand lands on the grip when the arm is long enough. */
export function riderHandOnGrip(shoulder: RiderPoint, grip: RiderPoint): { hand: RiderPoint; gap: number; elbowBend: number } {
  const reach = RIDER_UPPER_ARM_M + RIDER_LOWER_ARM_M;
  const span = dist(shoulder, grip);
  const gap = Math.max(0, span - reach);
  const bend = span >= reach ? 0 : Math.acos(Math.min(1, Math.max(-1, (RIDER_UPPER_ARM_M ** 2 + RIDER_LOWER_ARM_M ** 2 - span ** 2) / (2 * RIDER_UPPER_ARM_M * RIDER_LOWER_ARM_M))));
  return {
    hand: gap === 0 ? { ...grip } : { ...grip },
    gap,
    elbowBend: Math.PI - bend,
  };
}

export function riderGripGaps(sway: number, hipY: number, hipZ: number, torsoPitch: number): { left: number; right: number; max: number } {
  const leftShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_L, sway, hipY, hipZ, torsoPitch);
  const rightShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_R, sway, hipY, hipZ, torsoPitch);
  const left = riderHandOnGrip(leftShoulder, RIDER_GRIP_L).gap;
  const right = riderHandOnGrip(rightShoulder, RIDER_GRIP_R).gap;
  return { left, right, max: Math.max(left, right) };
}
