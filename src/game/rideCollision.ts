import { GROUND_CLEARANCE_M } from "./constants";
import { localToLonLat } from "./coords";
import type { RideState } from "./physics";

export type BlockedFn = (x: number, y: number, z: number) => boolean;

function syncGeo(state: RideState): void {
  const geo = localToLonLat(state.x, state.z);
  state.lon = geo.lon;
  state.lat = geo.lat;
}

function segmentHits(prev: RideState, next: RideState, blocked: BlockedFn): boolean {
  const dist = Math.hypot(next.x - prev.x, next.z - prev.z);
  const steps = Math.max(2, Math.ceil(dist / 0.1));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = prev.x + (next.x - prev.x) * t;
    const z = prev.z + (next.z - prev.z) * t;
    const y = prev.height + (next.height - prev.height) * t;
    if (blocked(x, y, z)) return true;
  }
  return blocked(next.x, next.height, next.z);
}

function freeAt(state: RideState, blocked: BlockedFn): boolean {
  return !blocked(state.x, state.height, state.z);
}

export function landOnFreePoint(
  x: number,
  z: number,
  blocked: BlockedFn,
  ground: (x: number, z: number) => number,
): { x: number; z: number } {
  const height = ground(x, z) + GROUND_CLEARANCE_M;
  if (!blocked(x, height, z)) return { x, z };
  for (let radius = 0.6; radius <= 24; radius += 0.6) {
    const steps = Math.max(8, Math.ceil((Math.PI * 2 * radius) / 0.6));
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const px = x + Math.cos(angle) * radius;
      const pz = z + Math.sin(angle) * radius;
      if (!blocked(px, ground(px, pz) + GROUND_CLEARANCE_M, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

export function resolveRideCollision(prev: RideState, next: RideState, blocked: BlockedFn): RideState {
  if (next.mode === "fly") return next;
  if (!segmentHits(prev, next, blocked) && freeAt(next, blocked)) return next;

  const slideX: RideState = { ...next, x: next.x, z: prev.z };
  const slideZ: RideState = { ...next, x: prev.x, z: next.z };
  syncGeo(slideX);
  syncGeo(slideZ);
  const movedX = Math.abs(next.x - prev.x) > 0.02;
  const movedZ = Math.abs(next.z - prev.z) > 0.02;
  const xFree = movedX && freeAt(slideX, blocked) && !segmentHits(prev, slideX, blocked);
  const zFree = movedZ && freeAt(slideZ, blocked) && !segmentHits(prev, slideZ, blocked);
  if (xFree || zFree) {
    const pickX = xFree && (!zFree || Math.abs(next.x - prev.x) >= Math.abs(next.z - prev.z));
    const slid = pickX ? slideX : slideZ;
    slid.speedMps = next.speedMps * 0.92;
    return slid;
  }

  const stopped: RideState = { ...prev, speedMps: 0, headingDeg: next.headingDeg, leanDeg: next.leanDeg, verticalSpeedMps: next.verticalSpeedMps, airborne: next.airborne, height: next.height };
  syncGeo(stopped);
  return stopped;
}

export function settleRideLanding(
  prev: RideState,
  next: RideState,
  blocked: BlockedFn,
  ground: (x: number, z: number) => number,
): RideState {
  const landed = (prev.mode === "fly" && next.mode === "ground") || (prev.airborne && !next.airborne);
  if (!landed && !blocked(next.x, next.height, next.z)) return next;
  if (!blocked(next.x, next.height, next.z) && !landed) return next;
  if (!blocked(next.x, ground(next.x, next.z) + GROUND_CLEARANCE_M, next.z)) return next;
  const free = landOnFreePoint(next.x, next.z, blocked, ground);
  const settled: RideState = {
    ...next,
    x: free.x,
    z: free.z,
    height: ground(free.x, free.z) + GROUND_CLEARANCE_M,
    speedMps: 0,
    airborne: false,
    verticalSpeedMps: 0,
  };
  syncGeo(settled);
  return settled;
}
