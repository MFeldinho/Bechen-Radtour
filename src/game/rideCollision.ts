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

function contactNormal(x: number, y: number, z: number, blocked: BlockedFn): { x: number; z: number } | null {
  const eps = 0.28;
  const nx = (blocked(x + eps, y, z) ? 1 : 0) - (blocked(x - eps, y, z) ? 1 : 0);
  const nz = (blocked(x, y, z + eps) ? 1 : 0) - (blocked(x, y, z - eps) ? 1 : 0);
  const length = Math.hypot(nx, nz);
  if (length < 1e-6) return null;
  return { x: nx / length, z: nz / length };
}

export function resolveRideCollision(prev: RideState, next: RideState, blocked: BlockedFn, dt = 1 / 60): RideState {
  if (next.mode === "fly") return next;
  if (!segmentHits(prev, next, blocked) && freeAt(next, blocked)) return next;

  let hitX = next.x;
  let hitZ = next.z;
  let freeX = prev.x;
  let freeZ = prev.z;
  const dist = Math.hypot(next.x - prev.x, next.z - prev.z);
  const steps = Math.max(2, Math.ceil(dist / 0.1));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = prev.x + (next.x - prev.x) * t;
    const z = prev.z + (next.z - prev.z) * t;
    const y = prev.height + (next.height - prev.height) * t;
    if (blocked(x, y, z)) {
      hitX = x;
      hitZ = z;
      break;
    }
    freeX = x;
    freeZ = z;
  }
  const normal = contactNormal(hitX, next.height, hitZ, blocked) ?? contactNormal(freeX, prev.height, freeZ, blocked);
  const moveX = next.x - prev.x;
  const moveZ = next.z - prev.z;
  if (normal) {
    const into = moveX * normal.x + moveZ * normal.z;
    const tangentX = moveX - Math.max(0, into) * normal.x;
    const tangentZ = moveZ - Math.max(0, into) * normal.z;
    const tangent = Math.hypot(tangentX, tangentZ);
    if (tangent > 1e-4) {
      const slid: RideState = { ...next, x: freeX + tangentX, z: freeZ + tangentZ };
      for (let push = 0; push <= 6; push++) {
        if (freeAt(slid, blocked) && !blocked(slid.x, slid.height, slid.z)) break;
        slid.x -= normal.x * 0.04;
        slid.z -= normal.z * 0.04;
      }
      syncGeo(slid);
      if (freeAt(slid, blocked)) {
        slid.speedMps = next.speedMps * Math.exp(-0.28 * Math.max(0, dt));
        return slid;
      }
    }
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
  if (next.mode === "fly" || prev.mode === "fly") return next;
  const landed = prev.airborne && !next.airborne;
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
