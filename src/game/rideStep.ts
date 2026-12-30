import { GROUND_CLEARANCE_M, START_OFFSET_X, START_OFFSET_Z } from "./constants";
import { localToLonLat } from "./coords";
import { createRideState, stepRide, type RideInput, type RideState, type StepContext } from "./physics";
import { landOnFreePoint, resolveRideCollision, type BlockedFn } from "./rideCollision";

function placeOnGround(state: RideState, x: number, z: number, ground: (x: number, z: number) => number): RideState {
  const geo = localToLonLat(x, z);
  return {
    ...state,
    x,
    z,
    lon: geo.lon,
    lat: geo.lat,
    height: ground(x, z) + GROUND_CLEARANCE_M,
    mode: "ground",
    airborne: false,
    verticalSpeedMps: 0,
    speedMps: 0,
  };
}

export function advanceRide(
  prev: RideState,
  input: RideInput,
  dt: number,
  groundHeightOrCtx: number | StepContext,
  blocked: BlockedFn,
  ground: (x: number, z: number) => number,
): RideState {
  if (input.reset) {
    return createRideState(ground(START_OFFSET_X, START_OFFSET_Z));
  }

  const next = stepRide(prev, input, dt, groundHeightOrCtx);
  if (next.mode === "fly") return next;

  const landing = prev.mode === "fly" || (prev.airborne && !next.airborne);
  if (landing) {
    const height = ground(next.x, next.z) + GROUND_CLEARANCE_M;
    if (!blocked(next.x, height, next.z)) {
      return { ...next, mode: "ground", height, airborne: false, verticalSpeedMps: 0 };
    }
    const free = landOnFreePoint(next.x, next.z, blocked, ground);
    return placeOnGround(next, free.x, free.z, ground);
  }

  const resolved = resolveRideCollision(prev, next, blocked, dt);
  if (!blocked(resolved.x, resolved.height, resolved.z)) return resolved;
  const free = landOnFreePoint(resolved.x, resolved.z, blocked, ground);
  return placeOnGround(resolved, free.x, free.z, ground);
}
