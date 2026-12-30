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

export const RIDER_THIGH_M = 0.45;
export const RIDER_SHIN_M = 0.45;
const CRANK_Y = 0.33;
const CRANK_Z = 0.02;
const PEDAL_DROP = 0.17;

export interface RiderLegPose {
  hip: RiderPoint;
  knee: RiderPoint;
  foot: RiderPoint;
  pedal: RiderPoint;
}

function pedalAt(side: -1 | 1, crank: number): RiderPoint {
  const localY = side < 0 ? -PEDAL_DROP : PEDAL_DROP;
  const c = Math.cos(crank);
  const s = Math.sin(crank);
  return {
    x: side * 0.11,
    y: CRANK_Y + localY * c,
    z: CRANK_Z + localY * s,
  };
}

function solveLeg(hip: RiderPoint, pedal: RiderPoint, pole: RiderPoint): { knee: RiderPoint; foot: RiderPoint } {
  const dx = pedal.x - hip.x;
  const dy = pedal.y - hip.y;
  const dz = pedal.z - hip.z;
  let dist = Math.hypot(dx, dy, dz) || 0.001;
  const maxd = RIDER_THIGH_M + RIDER_SHIN_M - 0.001;
  const mind = Math.abs(RIDER_THIGH_M - RIDER_SHIN_M) + 0.001;
  dist = Math.min(maxd, Math.max(mind, dist));
  const dir = { x: dx / (Math.hypot(dx, dy, dz) || 1), y: dy / (Math.hypot(dx, dy, dz) || 1), z: dz / (Math.hypot(dx, dy, dz) || 1) };
  const foot = { x: hip.x + dir.x * dist, y: hip.y + dir.y * dist, z: hip.z + dir.z * dist };
  const cosA = Math.min(1, Math.max(-1, (RIDER_THIGH_M ** 2 + dist ** 2 - RIDER_SHIN_M ** 2) / (2 * RIDER_THIGH_M * dist)));
  const proj = RIDER_THIGH_M * cosA;
  const height = Math.sqrt(Math.max(0, RIDER_THIGH_M ** 2 - proj ** 2));
  const poleDir = { x: pole.x - hip.x, y: pole.y - hip.y, z: pole.z - hip.z };
  let axis = {
    x: dir.y * poleDir.z - dir.z * poleDir.y,
    y: dir.z * poleDir.x - dir.x * poleDir.z,
    z: dir.x * poleDir.y - dir.y * poleDir.x,
  };
  const axisLen = Math.hypot(axis.x, axis.y, axis.z) || 1;
  axis = { x: axis.x / axisLen, y: axis.y / axisLen, z: axis.z / axisLen };
  const bend = {
    x: axis.y * dir.z - axis.z * dir.y,
    y: axis.z * dir.x - axis.x * dir.z,
    z: axis.x * dir.y - axis.y * dir.x,
  };
  const bendLen = Math.hypot(bend.x, bend.y, bend.z) || 1;
  return {
    foot,
    knee: {
      x: hip.x + dir.x * proj + (bend.x / bendLen) * height,
      y: hip.y + dir.y * proj + (bend.y / bendLen) * height,
      z: hip.z + dir.z * proj + (bend.z / bendLen) * height,
    },
  };
}

export function riderHip(sprint: number, hop: number): { y: number; z: number } {
  return {
    y: 1.03 + sprint * 0.02 + hop * 0.02,
    z: 0.16 - sprint * 0.02 - hop * 0.01,
  };
}

export function riderTorsoPitch(sprint: number, hop: number, leanDeg = 0): number {
  return -Math.atan2(0.21, 0.32) - sprint * 0.2 - hop * 0.12 + leanDeg * 0.004;
}

function keepOutsideFrame(knee: RiderPoint, hip: RiderPoint, pedal: RiderPoint): void {
  const side = pedal.x < 0 ? -1 : 1;
  if (Math.abs(knee.x) >= 0.08) return;
  const target = side * 0.08;
  const minX = Math.min(hip.x, pedal.x) - 0.01;
  const maxX = Math.max(hip.x, pedal.x) + 0.01;
  if (target >= minX && target <= maxX) {
    knee.x = target;
    return;
  }
  const limit = Math.abs(pedal.x) + 0.1;
  knee.x = side * Math.min(limit, Math.max(0.08, Math.abs(knee.x)));
}

export function sampleRiderLegs(crank: number, sprint: number, hop: number): { left: RiderLegPose; right: RiderLegPose } {
  const sway = sprint * Math.sin(crank * 2) * 0.045;
  const hip = riderHip(sprint, hop);
  const leftPedal = pedalAt(-1, crank);
  const rightPedal = pedalAt(1, crank);
  const leftHip = { x: -0.09 + sway, y: hip.y - 0.02, z: hip.z };
  const rightHip = { x: 0.09 + sway, y: hip.y - 0.02, z: hip.z };
  const left = solveLeg(leftHip, leftPedal, { x: leftHip.x - 0.05, y: hip.y - 0.16, z: leftPedal.z - 0.12 });
  const right = solveLeg(rightHip, rightPedal, { x: rightHip.x + 0.05, y: hip.y - 0.16, z: rightPedal.z - 0.12 });
  left.knee.x = Math.min(Math.max(leftHip.x, leftPedal.x), Math.max(Math.min(leftHip.x, leftPedal.x), left.knee.x));
  right.knee.x = Math.min(Math.max(rightHip.x, rightPedal.x), Math.max(Math.min(rightHip.x, rightPedal.x), right.knee.x));
  keepOutsideFrame(left.knee, leftHip, leftPedal);
  keepOutsideFrame(right.knee, rightHip, rightPedal);
  return {
    left: { hip: leftHip, knee: left.knee, foot: left.foot, pedal: leftPedal },
    right: { hip: rightHip, knee: right.knee, foot: right.foot, pedal: rightPedal },
  };
}

export function riderGripGaps(sway: number, hipY: number, hipZ: number, torsoPitch: number): { left: number; right: number; max: number } {
  const leftShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_L, sway, hipY, hipZ, torsoPitch);
  const rightShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_R, sway, hipY, hipZ, torsoPitch);
  const left = riderHandOnGrip(leftShoulder, RIDER_GRIP_L).gap;
  const right = riderHandOnGrip(rightShoulder, RIDER_GRIP_R).gap;
  return { left, right, max: Math.max(left, right) };
}
