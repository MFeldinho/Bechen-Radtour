import { describe, expect, it } from "vitest";
import { MAX_GROUND_KMH } from "../../src/game/constants";
import { createRideState, emptyInput, speedKmh, stepRide, type RideState } from "../../src/game/physics";

const DT = 1 / 60;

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
  input.turbo = speedKmhValue > 36;
  const before = state.headingDeg;
  const steps = Math.round(0.5 / DT);
  for (let i = 0; i < steps; i++) {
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

  it("lenkt bei 15, 30, 35 und 60 km/h mit den neuen Raten und bleibt bei 30 km/h eng", () => {
    const slow = turnRate(15);
    const mid = turnRate(30);
    const cruise = turnRate(35);
    const fast = turnRate(60);
    expect(slow).toBeGreaterThan(80);
    expect(slow).toBeLessThan(90);
    expect(mid).toBeGreaterThan(68);
    expect(mid).toBeLessThan(76);
    expect(cruise).toBeGreaterThan(62);
    expect(cruise).toBeLessThan(70);
    expect(fast).toBeGreaterThan(44);
    expect(fast).toBeLessThan(52);
    expect(fast).toBeLessThan(slow * 0.75);
    expect(turnRate(22)).toBeLessThan(slow);
    expect(turnRate(22)).toBeGreaterThan(mid);

    const speed = 30 / 3.6;
    let state = createRideState(228);
    state.speedMps = speed;
    state.headingDeg = 0;
    state.x = 0;
    state.z = 0;
    const input = emptyInput();
    input.throttle = 1;
    input.steer = 1;
    const radius = speed / ((mid * Math.PI) / 180);
    expect(radius).toBeLessThanOrEqual(7);

    let turned = false;
    for (let i = 0; i < 240; i++) {
      state = stepRide(state, input, DT, 228);
      state.speedMps = speed;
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
    for (let i = 0; i < 120; i++) {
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

  it("dreht im Stand weiter mit der bisherigen Rate", () => {
    let state = createRideState(228);
    state.headingDeg = 0;
    state.speedMps = 0;
    const input = emptyInput();
    input.steer = 1;
    state = stepRide(state, input, DT, 228);
    expect(state.headingDeg).toBeGreaterThan(1.3);
    expect(state.headingDeg).toBeLessThan(1.6);
  });
});
