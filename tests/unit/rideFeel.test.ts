import { describe, expect, it } from "vitest";
import { MAX_GROUND_KMH } from "../../src/game/constants";
import { createRideState, emptyInput, speedKmh, stepRide, type RideState } from "../../src/game/physics";

const DT = 0.05;

function ride(seconds: number, patch: Partial<ReturnType<typeof emptyInput>>, start?: Partial<RideState>, slope = 0): RideState {
  let state = createRideState(228);
  state.headingDeg = 0;
  if (start) state = { ...state, ...start };
  const input = { ...emptyInput(), ...patch };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) state = stepRide(state, input, DT, { groundHeight: 228, slope });
  return state;
}

function timeToKmh(target: number, limitS: number): number {
  let state = createRideState(228);
  const input = emptyInput();
  input.throttle = 1;
  for (let t = DT; t <= limitS + 1e-9; t += DT) {
    state = stepRide(state, input, DT, 228);
    if (speedKmh(state) >= target) return t;
  }
  return Number.POSITIVE_INFINITY;
}

function turnRate(speedKmhValue: number): number {
  const speed = speedKmhValue / 3.6;
  let state = createRideState(228);
  state.headingDeg = 0;
  state.speedMps = speed;
  const input = emptyInput();
  input.throttle = 1;
  input.steer = 1;
  const before = state.headingDeg;
  for (let i = 0; i < 10; i++) {
    state = stepRide(state, input, DT, 228);
    state.speedMps = speed;
  }
  return Math.abs(state.headingDeg - before) / 0.5;
}

describe("Fahrgefühl", () => {
  it("erreicht 20 km/h in höchstens 1,5 s und 35 km/h in 3 bis 5 s", () => {
    expect(timeToKmh(20, 1.5)).toBeLessThanOrEqual(1.5);
    const to35 = timeToKmh(35, 5);
    expect(to35).toBeGreaterThanOrEqual(3);
    expect(to35).toBeLessThanOrEqual(5);
  });

  it("dreht bei 60 km/h langsamer als bei 15 km/h und schafft 90 Grad bei 30 km/h ohne Bremsen", () => {
    const slow = turnRate(15);
    const fast = turnRate(60);
    expect(fast).toBeLessThan(slow * 0.75);
    let state = createRideState(228);
    state.speedMps = 30 / 3.6;
    state.headingDeg = 0;
    const input = emptyInput();
    input.throttle = 1;
    input.steer = 1;
    let turned = false;
    for (let i = 0; i < 80; i++) {
      state = stepRide(state, input, DT, 228);
      expect(state.speedMps).toBeGreaterThan(30 / 3.6 - 1.2);
      if (state.headingDeg >= 90) {
        turned = true;
        break;
      }
    }
    expect(turned).toBe(true);
  });

  it("hält auf 10 % Steigung 15 bis 25 km/h und wird bergab schneller als 35 km/h", () => {
    const up = ride(8, { throttle: 1 }, undefined, 0.1);
    expect(speedKmh(up)).toBeGreaterThanOrEqual(15);
    expect(speedKmh(up)).toBeLessThanOrEqual(25);
    const down = ride(6, { throttle: 1 }, { speedMps: MAX_GROUND_KMH / 3.6 }, -0.1);
    expect(speedKmh(down)).toBeGreaterThan(35);
  });

  it("hüpft im Stand mindestens 20 cm und stapelt den Sprung in der Luft nicht", () => {
    let state = createRideState(228);
    const hop = emptyInput();
    hop.hop = true;
    state = stepRide(state, hop, DT, 228);
    expect(state.airborne).toBe(true);
    let peak = state.height;
    const airHop = emptyInput();
    airHop.hop = true;
    let leftGround = false;
    for (let i = 0; i < 40; i++) {
      const before = state.verticalSpeedMps;
      state = stepRide(state, airHop, DT, 228);
      if (state.airborne) {
        leftGround = true;
        expect(state.verticalSpeedMps).toBeLessThanOrEqual(before + 0.01);
      } else if (leftGround) {
        break;
      }
      peak = Math.max(peak, state.height);
    }
    expect(peak - (228 + 1.05)).toBeGreaterThanOrEqual(0.2);
  });
});
