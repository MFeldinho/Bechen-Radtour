import { describe, expect, it } from "vitest";
import { START_HEADING_DEG, START_LAT, START_LON } from "../../src/game/constants";
import { createRideState, emptyInput, speedKmh, stepRide } from "../../src/game/physics";
import { JUMP_RAMPS } from "../../src/game/ramps";

describe("Fahrphysik", () => {
  it("fährt vorwärts nach Norden, wenn der Kurs 0° ist", () => {
    let state = createRideState(228);
    const startZ = state.z;
    const startX = state.x;
    state.headingDeg = 0;
    const input = emptyInput();
    input.throttle = 1;
    for (let i = 0; i < 40; i++) {
      state = stepRide(state, input, 0.05, 228);
    }
    expect(state.speedMps).toBeGreaterThan(4);
    expect(state.z).toBeLessThan(startZ);
    expect(state.x).toBeCloseTo(startX, 0);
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

  it("bewegt sich bei Linkskurve nach Westen", () => {
    let state = createRideState(228);
    state.headingDeg = 0;
    const input = emptyInput();
    input.throttle = 1;
    input.steer = -1;
    let west = state.x;
    for (let i = 0; i < 40; i++) {
      state = stepRide(state, input, 0.05, 228);
      west = Math.min(west, state.x);
    }
    expect(state.headingDeg).toBeGreaterThan(180);
    expect(state.headingDeg).toBeLessThan(350);
    expect(west).toBeLessThan(-1);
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
    expect(speedKmh(normal)).toBeLessThanOrEqual(36);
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

  it("hebt an einer Sprungrampe ab und landet wieder", () => {
    const ramp = JUMP_RAMPS[0]!;
    let state = createRideState(228);
    state.x = ramp.x;
    state.z = ramp.z;
    state.headingDeg = ramp.headingDeg;
    state.speedMps = 9;
    const input = emptyInput();
    input.throttle = 1;
    let launched = false;
    for (let i = 0; i < 40; i++) {
      state = stepRide(state, input, 0.05, { groundHeight: 228, ramps: JUMP_RAMPS });
      if (state.airborne) launched = true;
    }
    expect(launched).toBe(true);
    let landed = false;
    for (let i = 0; i < 80; i++) {
      state = stepRide(state, emptyInput(), 0.05, { groundHeight: 228, ramps: JUMP_RAMPS });
      if (!state.airborne) {
        landed = true;
        break;
      }
    }
    expect(landed).toBe(true);
    expect(state.airborne).toBe(false);
    expect(state.height).toBeLessThan(232);
  });

  it("springt mit Bunny-Hop vom Boden und landet wieder auf der Höhe", () => {
    let state = createRideState(228);
    const go = emptyInput();
    go.throttle = 1;
    for (let i = 0; i < 24; i++) {
      state = stepRide(state, go, 0.05, 228);
    }
    expect(state.speedMps).toBeGreaterThan(2);
    const hop = emptyInput();
    hop.hop = true;
    hop.throttle = 1;
    state = stepRide(state, hop, 0.05, 228);
    expect(state.airborne).toBe(true);
    expect(state.verticalSpeedMps).toBeGreaterThan(3);
    expect(state.mode).toBe("ground");
    for (let i = 0; i < 50; i++) {
      state = stepRide(state, emptyInput(), 0.05, 228);
    }
    expect(state.airborne).toBe(false);
    expect(state.height).toBeGreaterThanOrEqual(228 + 1.04);
    expect(state.height).toBeLessThan(230.2);
  });

  it("wechselt mit toggleFly in den Flugmodus, ohne den Hop zu brauchen", () => {
    let state = createRideState(228);
    const input = emptyInput();
    input.toggleFly = true;
    state = stepRide(state, input, 0.05, 228);
    expect(state.mode).toBe("fly");
    expect(state.airborne).toBe(false);
  });

  it("nimmt bergab Schwung auf und rollt mit wenig Widerstand aus", () => {
    let downhill = createRideState(228);
    downhill.speedMps = 6;
    const coast = emptyInput();
    for (let i = 0; i < 20; i++) {
      downhill = stepRide(downhill, coast, 0.05, { groundHeight: 228, slope: -0.12 });
    }
    expect(downhill.speedMps).toBeGreaterThan(6);

    let rolling = createRideState(228);
    rolling.speedMps = 8;
    for (let i = 0; i < 16; i++) {
      rolling = stepRide(rolling, coast, 0.05, 228);
    }
    expect(rolling.speedMps).toBeGreaterThan(6.2);
    expect(rolling.speedMps).toBeLessThan(8);
  });

  it("legt das Rad in der Kurve und dreht die Kurbel beim Treten", () => {
    let state = createRideState(228);
    const input = emptyInput();
    input.throttle = 1;
    input.steer = 1;
    for (let i = 0; i < 30; i++) {
      state = stepRide(state, input, 0.05, 228);
    }
    expect(state.leanDeg).toBeLessThan(-6);
    expect(state.crankAngle).toBeGreaterThan(0.4);
  });

  it("setzt mit R auf den Start am Bechener Esel zurück", () => {
    let state = createRideState(228);
    const input = emptyInput();
    input.throttle = 1;
    state = stepRide(state, input, 0.05, 228);
    input.reset = true;
    state = stepRide(state, input, 0.05, 228);
    expect(state.lon).toBeCloseTo(START_LON, 3);
    expect(state.lat).toBeCloseTo(START_LAT, 3);
    expect(state.x).toBeCloseTo(5, 5);
    expect(state.z).toBeCloseTo(24, 5);
    expect(state.headingDeg).toBeCloseTo(START_HEADING_DEG, 5);
    expect(state.speedMps).toBe(0);
  });
});
