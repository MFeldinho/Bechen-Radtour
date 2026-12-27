import { START_HEADING_DEG, START_LAT, START_LON } from "./constants";

export type RideMode = "ground" | "fly";

export interface RideInput {
  throttle: number;
  steer: number;
  turbo: boolean;
  climb: number;
  toggleFly: boolean;
  reset: boolean;
}

export interface RideState {
  lon: number;
  lat: number;
  height: number;
  headingDeg: number;
  pitchDeg: number;
  speedMps: number;
  verticalSpeedMps: number;
  mode: RideMode;
  turbo: boolean;
  wheelAngle: number;
  leanDeg: number;
  flyBlend: number;
}

const MAX_GROUND = 11.5;
const MAX_GROUND_TURBO = 21;
const MAX_REVERSE = -4.2;
const MAX_FLY = 38;
const MAX_FLY_TURBO = 62;
const ACCEL = 9.5;
const BRAKE = 14;
const DRAG = 1.6;
const STEER_RATE = 78;
const FLY_CLIMB = 16;

export function createRideState(groundHeight = 180): RideState {
  return {
    lon: START_LON,
    lat: START_LAT,
    height: groundHeight + 1.15,
    headingDeg: START_HEADING_DEG,
    pitchDeg: 0,
    speedMps: 0,
    verticalSpeedMps: 0,
    mode: "ground",
    turbo: false,
    wheelAngle: 0,
    leanDeg: 0,
    flyBlend: 0,
  };
}

export function emptyInput(): RideInput {
  return {
    throttle: 0,
    steer: 0,
    turbo: false,
    climb: 0,
    toggleFly: false,
    reset: false,
  };
}

function wrapHeading(deg: number): number {
  let value = deg % 360;
  if (value < 0) value += 360;
  return value;
}

function moveHorizontal(state: RideState, dt: number): void {
  const heading = (state.headingDeg * Math.PI) / 180;
  const meters = state.speedMps * dt;
  const dNorth = Math.cos(heading) * meters;
  const dEast = Math.sin(heading) * meters;
  state.lat += dNorth / 111320;
  state.lon += dEast / (111320 * Math.cos((state.lat * Math.PI) / 180));
}

export function stepRide(
  prev: RideState,
  input: RideInput,
  dt: number,
  groundHeight: number,
): RideState {
  const state: RideState = { ...prev };
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);

  if (input.reset) {
    return createRideState(groundHeight);
  }

  if (input.toggleFly) {
    if (state.mode === "ground") {
      state.mode = "fly";
      state.verticalSpeedMps = 7;
    } else {
      state.mode = "ground";
    }
  }

  state.turbo = input.turbo;
  const throttle = Math.max(-1, Math.min(1, input.throttle));
  const steer = Math.max(-1, Math.min(1, input.steer));

  if (state.mode === "ground") {
    const maxSpeed = state.turbo ? MAX_GROUND_TURBO : MAX_GROUND;
    if (throttle > 0) {
      state.speedMps += ACCEL * throttle * (state.turbo ? 1.55 : 1) * clampedDt;
    } else if (throttle < 0) {
      if (state.speedMps > 0.4) {
        state.speedMps -= BRAKE * clampedDt;
      } else {
        state.speedMps += ACCEL * throttle * 0.55 * clampedDt;
      }
    } else {
      const drag = DRAG * clampedDt * Math.sign(state.speedMps || 1);
      if (Math.abs(state.speedMps) <= Math.abs(drag)) {
        state.speedMps = 0;
      } else {
        state.speedMps -= drag;
      }
    }
    state.speedMps = Math.max(MAX_REVERSE, Math.min(maxSpeed, state.speedMps));
    const steerFactor = Math.min(1, Math.abs(state.speedMps) / 3.2);
    state.headingDeg = wrapHeading(
      state.headingDeg + steer * STEER_RATE * steerFactor * Math.sign(state.speedMps || 1) * clampedDt,
    );
    state.leanDeg += ((-steer * 18 * steerFactor) - state.leanDeg) * Math.min(1, 8 * clampedDt);
    state.pitchDeg += (0 - state.pitchDeg) * Math.min(1, 6 * clampedDt);
    const targetHeight = groundHeight + 1.15;
    state.height += (targetHeight - state.height) * Math.min(1, 10 * clampedDt);
    state.verticalSpeedMps = 0;
    state.flyBlend += (0 - state.flyBlend) * Math.min(1, 5 * clampedDt);
  } else {
    const maxSpeed = state.turbo ? MAX_FLY_TURBO : MAX_FLY;
    if (throttle > 0) {
      state.speedMps += ACCEL * 1.8 * throttle * (state.turbo ? 1.7 : 1) * clampedDt;
    } else if (throttle < 0) {
      state.speedMps -= BRAKE * 0.8 * clampedDt;
    } else {
      state.speedMps -= DRAG * 0.45 * clampedDt;
    }
    state.speedMps = Math.max(0, Math.min(maxSpeed, state.speedMps));
    state.headingDeg = wrapHeading(state.headingDeg + steer * 62 * clampedDt);
    state.leanDeg += ((-steer * 22) - state.leanDeg) * Math.min(1, 6 * clampedDt);
    const climb = Math.max(-1, Math.min(1, input.climb));
    state.verticalSpeedMps += (climb * FLY_CLIMB - state.verticalSpeedMps) * Math.min(1, 4 * clampedDt);
    state.height += state.verticalSpeedMps * clampedDt;
    state.pitchDeg += ((-climb * 12) - state.pitchDeg) * Math.min(1, 5 * clampedDt);
    state.flyBlend += (1 - state.flyBlend) * Math.min(1, 4 * clampedDt);

    const landHeight = groundHeight + 1.4;
    if (state.height <= landHeight && climb <= 0 && state.verticalSpeedMps <= 1) {
      state.mode = "ground";
      state.height = groundHeight + 1.15;
      state.verticalSpeedMps = 0;
    } else if (state.height < landHeight) {
      state.height = landHeight;
      state.verticalSpeedMps = Math.max(0, state.verticalSpeedMps);
    }
  }

  moveHorizontal(state, clampedDt);
  state.wheelAngle += state.speedMps * clampedDt * 2.4;
  return state;
}

export function speedKmh(state: RideState): number {
  return Math.abs(state.speedMps) * 3.6;
}
