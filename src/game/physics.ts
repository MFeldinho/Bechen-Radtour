import {
  FALLBACK_GROUND_M,
  FLY_CLEARANCE_M,
  GROUND_CLEARANCE_M,
  MAX_GROUND_KMH,
  MAX_TURBO_KMH,
  START_HEADING_DEG,
  START_OFFSET_X,
  START_OFFSET_Z,
} from "./constants";
import { localToLonLat, wrapHeading } from "./coords";
import { findRampAt, JUMP_RAMPS, launchFromRamp, rampSurfaceHeight, type JumpRamp } from "./ramps";

export type RideMode = "ground" | "fly";

export interface RideInput {
  throttle: number;
  steer: number;
  turbo: boolean;
  climb: number;
  toggleFly: boolean;
  hop: boolean;
  reset: boolean;
}

export interface RideState {
  lon: number;
  lat: number;
  x: number;
  z: number;
  height: number;
  headingDeg: number;
  pitchDeg: number;
  speedMps: number;
  verticalSpeedMps: number;
  mode: RideMode;
  turbo: boolean;
  turboCharge: number;
  wheelAngle: number;
  crankAngle: number;
  leanDeg: number;
  flyBlend: number;
  airborne: boolean;
  airTime: number;
  suspension: number;
  lastRampId: string | null;
  hopBlend: number;
  sprintBlend: number;
}

export interface StepContext {
  groundHeight: number;
  slope?: number;
  ramps?: readonly JumpRamp[];
}

const MAX_GROUND = MAX_GROUND_KMH / 3.6;
const MAX_GROUND_TURBO = MAX_TURBO_KMH / 3.6;
const MAX_REVERSE = -4.2;
const MAX_FLY = 24;
const MAX_FLY_TURBO = 36;
const ACCEL = 9.4;
const BRAKE = 15.2;
const DRAG = 0.92;
const COAST_DRAG = 0.38;
const STEER_RATE = 86;
const GRADE_FORCE = 46;
const FLY_CLIMB = 16;
const CLIMB_ASSIST = 34;
const TURBO_DRAIN = 0.28;
const TURBO_RECHARGE = 0.16;
const GRAVITY = 18.5;
const LAUNCH_SPEED = 5.4;

export function createRideState(groundHeight = FALLBACK_GROUND_M): RideState {
  const x = START_OFFSET_X;
  const z = START_OFFSET_Z;
  const geo = localToLonLat(x, z);
  return {
    lon: geo.lon,
    lat: geo.lat,
    x,
    z,
    height: groundHeight + GROUND_CLEARANCE_M,
    headingDeg: START_HEADING_DEG,
    pitchDeg: 0,
    speedMps: 0,
    verticalSpeedMps: 0,
    mode: "ground",
    turbo: false,
    turboCharge: 1,
    wheelAngle: 0,
    crankAngle: 0,
    leanDeg: 0,
    flyBlend: 0,
    airborne: false,
    airTime: 0,
    suspension: 0,
    lastRampId: null,
    hopBlend: 0,
    sprintBlend: 0,
  };
}

export function emptyInput(): RideInput {
  return {
    throttle: 0,
    steer: 0,
    turbo: false,
    climb: 0,
    toggleFly: false,
    hop: false,
    reset: false,
  };
}

function syncGeo(state: RideState): void {
  const geo = localToLonLat(state.x, state.z);
  state.lon = geo.lon;
  state.lat = geo.lat;
}

function moveHorizontal(state: RideState, dt: number): void {
  const rad = (state.headingDeg * Math.PI) / 180;
  const meters = state.speedMps * dt;
  state.x += Math.sin(rad) * meters;
  state.z += -Math.cos(rad) * meters;
  syncGeo(state);
}

function applyTurbo(state: RideState, input: RideInput, dt: number): void {
  const wantsTurbo = input.turbo && state.turboCharge > 0.02;
  state.turbo = wantsTurbo;
  if (wantsTurbo && input.throttle > 0) {
    state.turboCharge = Math.max(0, state.turboCharge - TURBO_DRAIN * dt);
  } else {
    state.turboCharge = Math.min(1, state.turboCharge + TURBO_RECHARGE * dt);
  }
}

function driveAccel(speedMps: number, maxSpeed: number, turbo: boolean): number {
  const ratio = Math.min(1, Math.max(0, speedMps) / Math.max(maxSpeed, 0.1));
  const accel = 11.6 * (1 - ratio) ** 1.55 + 0.55;
  return turbo ? accel * 1.72 : accel;
}

function steerRateDeg(speedMps: number): number {
  if (Math.abs(speedMps) < 0.2) return STEER_RATE;
  const kmh = Math.abs(speedMps) * 3.6;
  const knots: [number, number][] = [
    [0, STEER_RATE],
    [15, 85],
    [30, 72],
    [35, 66],
    [60, 48],
    [90, 40],
  ];
  for (let i = 1; i < knots.length; i++) {
    const [leftKmh, leftRate] = knots[i - 1]!;
    const [rightKmh, rightRate] = knots[i]!;
    if (kmh <= rightKmh) {
      const t = (kmh - leftKmh) / Math.max(1e-6, rightKmh - leftKmh);
      return leftRate + (rightRate - leftRate) * t;
    }
  }
  return knots[knots.length - 1]![1];
}

function stepGroundDrive(state: RideState, throttle: number, steer: number, dt: number, slope = 0): void {
  const maxSpeed = state.turbo ? MAX_GROUND_TURBO : MAX_GROUND;
  if (throttle > 0) {
    state.speedMps += driveAccel(state.speedMps, maxSpeed, state.turbo) * throttle * dt;
  } else if (throttle < 0) {
    if (state.speedMps > 0.4) {
      state.speedMps -= BRAKE * dt;
    } else {
      state.speedMps += ACCEL * throttle * 0.55 * dt;
    }
  } else {
    const dragRate = Math.abs(state.speedMps) > 2.4 ? COAST_DRAG : DRAG;
    const drag = dragRate * dt * Math.sign(state.speedMps || 1);
    if (Math.abs(state.speedMps) <= Math.abs(drag) || Math.abs(state.speedMps) < 0.2) {
      state.speedMps = 0;
    } else {
      state.speedMps -= drag;
    }
  }
  if (throttle === 0 && Math.abs(state.speedMps) < 0.2) {
    state.speedMps = 0;
  } else {
    state.speedMps -= slope * GRADE_FORCE * dt;
    if (throttle > 0 && slope > 0) {
      const crawl = throttle * (2.2 + slope * 6);
      if (state.speedMps < crawl) {
        state.speedMps += throttle * slope * CLIMB_ASSIST * dt;
      }
      if (state.speedMps < 0) state.speedMps = 0;
    }
  }
  const downhillCap = slope < -0.04 ? Math.min(MAX_GROUND_TURBO, maxSpeed + Math.min(8, -slope * 28)) : maxSpeed;
  state.speedMps = Math.max(MAX_REVERSE, Math.min(downhillCap, state.speedMps));
  const standing = Math.abs(state.speedMps) < 0.2;
  const speedFactor = standing ? 1 : Math.min(1, Math.abs(state.speedMps) / 3.2);
  const direction = standing ? 1 : Math.sign(state.speedMps || 1);
  state.headingDeg = wrapHeading(state.headingDeg + steer * steerRateDeg(state.speedMps) * speedFactor * direction * dt);
  const leanTarget = -steer * (8 + Math.min(28, Math.abs(state.speedMps) * 1.85)) * speedFactor;
  state.leanDeg += (leanTarget - state.leanDeg) * Math.min(1, 6.4 * dt);
}

export function stepRide(
  prev: RideState,
  input: RideInput,
  dt: number,
  groundHeightOrCtx: number | StepContext,
): RideState {
  const ctx: StepContext =
    typeof groundHeightOrCtx === "number" ? { groundHeight: groundHeightOrCtx } : groundHeightOrCtx;
  const groundHeight = ctx.groundHeight;
  const slope = ctx.slope ?? 0;
  const ramps = ctx.ramps ?? JUMP_RAMPS;
  const state: RideState = { ...prev };
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);

  if (input.reset) {
    return createRideState(groundHeight);
  }

  if (input.toggleFly) {
    if (state.mode === "ground") {
      state.mode = "fly";
      state.airborne = false;
      state.verticalSpeedMps = 7;
    } else {
      state.mode = "ground";
    }
  }

  applyTurbo(state, input, clampedDt);
  const throttle = Math.max(-1, Math.min(1, input.throttle));
  const steer = Math.max(-1, Math.min(1, input.steer));
  state.suspension = Math.max(0, state.suspension - clampedDt * 3.4);
  const sprinting = state.turbo && throttle > 0.2 && state.mode === "ground";
  state.sprintBlend += ((sprinting ? 1 : 0) - state.sprintBlend) * Math.min(1, 8 * clampedDt);
  state.hopBlend = Math.max(0, state.hopBlend - clampedDt * 2.4);

  if (state.mode === "fly") {
    const maxSpeed = state.turbo ? MAX_FLY_TURBO : MAX_FLY;
    if (throttle > 0) {
      state.speedMps += ACCEL * 1.8 * throttle * (state.turbo ? 1.7 : 1) * clampedDt;
    } else if (throttle < 0) {
      state.speedMps -= BRAKE * 0.8 * clampedDt;
    } else {
      state.speedMps -= DRAG * 0.45 * clampedDt;
    }
    state.speedMps = Math.max(0, Math.min(maxSpeed, state.speedMps));
    state.headingDeg = wrapHeading(state.headingDeg + steer * 70 * clampedDt);
    state.leanDeg += (-steer * 22 - state.leanDeg) * Math.min(1, 6 * clampedDt);
    const climb = Math.max(-1, Math.min(1, input.climb));
    state.verticalSpeedMps += (climb * FLY_CLIMB - state.verticalSpeedMps) * Math.min(1, 4 * clampedDt);
    state.height += state.verticalSpeedMps * clampedDt;
    state.pitchDeg += (-climb * 12 - state.pitchDeg) * Math.min(1, 5 * clampedDt);
    state.flyBlend += (1 - state.flyBlend) * Math.min(1, 4 * clampedDt);
    state.airborne = false;
    state.airTime = 0;

    const landHeight = groundHeight + FLY_CLEARANCE_M;
    if (state.height <= landHeight && climb <= 0 && state.verticalSpeedMps <= 1) {
      state.mode = "ground";
      state.height = groundHeight + GROUND_CLEARANCE_M;
      state.verticalSpeedMps = 0;
      state.suspension = 0.7;
    } else if (state.height < landHeight) {
      state.height = landHeight;
      state.verticalSpeedMps = Math.max(0, state.verticalSpeedMps);
    }
  } else if (state.airborne) {
    stepGroundDrive(state, throttle, steer * 0.55, clampedDt, slope);
    state.verticalSpeedMps -= GRAVITY * clampedDt;
    state.height += state.verticalSpeedMps * clampedDt;
    state.airTime += clampedDt;
    state.pitchDeg += ((-state.verticalSpeedMps * 1.6) - state.pitchDeg) * Math.min(1, 6 * clampedDt);
    state.flyBlend += (0 - state.flyBlend) * Math.min(1, 5 * clampedDt);
    const landHeight = groundHeight + GROUND_CLEARANCE_M;
    if (state.height <= landHeight && state.verticalSpeedMps <= 0) {
      state.airborne = false;
      state.height = landHeight;
      state.verticalSpeedMps = 0;
      state.suspension = Math.min(1, 0.35 + state.airTime * 0.55);
      state.pitchDeg = 0;
      state.hopBlend = 0;
    } else if (state.height < landHeight) {
      state.height = landHeight;
    }
  } else {
    stepGroundDrive(state, throttle, steer, clampedDt, slope);
    state.pitchDeg += (0 - state.pitchDeg) * Math.min(1, 6 * clampedDt);
    state.flyBlend += (0 - state.flyBlend) * Math.min(1, 5 * clampedDt);

    if (input.hop && !state.airborne) {
      state.airborne = true;
      state.airTime = 0;
      state.verticalSpeedMps = 4.8 + Math.min(2.4, Math.max(0, state.speedMps) * 0.14);
      state.pitchDeg = -16;
      state.hopBlend = 1;
      state.height = groundHeight + GROUND_CLEARANCE_M + 0.04;
    }

    const ramp = findRampAt(state.x, state.z, ramps);
    if (!state.airborne && ramp && state.speedMps >= LAUNCH_SPEED && state.lastRampId !== ramp.id) {
      const lip = rampSurfaceHeight(ramp, state.x, state.z, groundHeight);
      if (lip >= groundHeight + ramp.heightM * 0.72) {
        state.airborne = true;
        state.airTime = 0;
        state.verticalSpeedMps = launchFromRamp(state.speedMps, ramp);
        state.height = lip + GROUND_CLEARANCE_M;
        state.lastRampId = ramp.id;
        state.pitchDeg = -10;
      } else {
        const target = lip + GROUND_CLEARANCE_M;
        state.height += (target - state.height) * Math.min(1, 12 * clampedDt);
        state.verticalSpeedMps = 0;
      }
    } else if (!state.airborne) {
      if (!ramp) {
        state.lastRampId = null;
      }
      const surface = ramp ? rampSurfaceHeight(ramp, state.x, state.z, groundHeight) : groundHeight;
      const targetHeight = surface + GROUND_CLEARANCE_M;
      state.height = targetHeight;
      state.verticalSpeedMps = 0;
      state.airTime = 0;
    }
  }

  moveHorizontal(state, clampedDt);
  state.wheelAngle += state.speedMps * clampedDt * 2.6;
  state.crankAngle += state.speedMps * clampedDt * (state.sprintBlend > 0.4 ? 2.35 : 1.7);
  return state;
}

export function speedKmh(state: RideState): number {
  return Math.abs(state.speedMps) * 3.6;
}
