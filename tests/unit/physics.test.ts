import { describe, expect, it } from "vitest";
import { START_HEADING_DEG, START_LAT, START_LON } from "../../src/game/constants";
import { createRideState, emptyInput, speedKmh, stepRide } from "../../src/game/physics";

describe("Fahrphysik", () => {
  it("beschleunigt vorwärts und rollt aus", () => {
    let state = createRideState(228);
    const startNorthing = state.northing;
    const startEasting = state.easting;
    state.headingDeg = 0;
    const input = emptyInput();
    input.throttle = 1;
    for (let i = 0; i < 40; i++) {
      state = stepRide(state, input, 0.05, 228);
    }
    expect(state.speedMps).toBeGreaterThan(4);
    expect(state.northing).toBeGreaterThan(startNorthing);
    expect(state.easting).toBeCloseTo(startEasting, 0);
    input.throttle = 0;
    const fast = state.speedMps;
    for (let i = 0; i < 30; i++) {
      state = stepRide(state, input, 0.05, 228);
    }
    expect(state.speedMps).toBeLessThan(fast);
  });

  it("lenkt nach links und rechts, auch im Stand", () => {
    let left = createRideState(228);
    left.headingDeg = 0;
    left.speedMps = 0;
    const leftInput = emptyInput();
    leftInput.steer = -1;
    left = stepRide(left, leftInput, 0.05, 228);
    expect(left.headingDeg).toBeGreaterThan(350);

    let right = createRideState(228);
    right.headingDeg = 0;
    right.speedMps = 0;
    const rightInput = emptyInput();
    rightInput.steer = 1;
    right = stepRide(right, rightInput, 0.05, 228);
    expect(right.headingDeg).toBeGreaterThan(0);
    expect(right.headingDeg).toBeLessThan(20);
  });

  it("macht Turbo schneller als Normalfahrt und lädt die Leiste wieder auf", () => {
    const base = emptyInput();
    base.throttle = 1;
    let normal = createRideState(228);
    let turbo = createRideState(228);
    const boosted = { ...base, turbo: true };
    for (let i = 0; i < 50; i++) {
      normal = stepRide(normal, base, 0.05, 228);
      turbo = stepRide(turbo, boosted, 0.05, 228);
    }
    expect(turbo.speedMps).toBeGreaterThan(normal.speedMps);
    expect(speedKmh(turbo)).toBeGreaterThan(speedKmh(normal));
    expect(speedKmh(normal)).toBeLessThanOrEqual(31);
    expect(turbo.turboCharge).toBeLessThan(1);

    const coast = emptyInput();
    for (let i = 0; i < 40; i++) {
      turbo = stepRide(turbo, coast, 0.05, 228);
    }
    expect(turbo.turboCharge).toBeGreaterThan(0.3);
  });

  it("wechselt in den Flugmodus und steigt", () => {
    let state = createRideState(228);
    const input = emptyInput();
    input.toggleFly = true;
    state = stepRide(state, input, 0.05, 228);
    expect(state.mode).toBe("fly");
    input.toggleFly = false;
    input.climb = 1;
    input.throttle = 1;
    const startHeight = state.height;
    for (let i = 0; i < 30; i++) {
      state = stepRide(state, input, 0.05, 228);
    }
    expect(state.height).toBeGreaterThan(startHeight + 5);
  });

  it("setzt mit R auf den Start am Bechener Esel zurück", () => {
    let state = createRideState(228);
    const input = emptyInput();
    input.throttle = 1;
    state = stepRide(state, input, 0.05, 228);
    input.reset = true;
    state = stepRide(state, input, 0.05, 228);
    expect(state.lon).toBeCloseTo(START_LON, 5);
    expect(state.lat).toBeCloseTo(START_LAT, 5);
    expect(state.headingDeg).toBeCloseTo(START_HEADING_DEG, 5);
    expect(state.speedMps).toBe(0);
  });
});
