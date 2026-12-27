import { describe, expect, it } from "vitest";
import { createRideState, emptyInput, speedKmh, stepRide } from "../../src/game/physics";

describe("Fahrphysik", () => {
  it("beschleunigt vorwärts und rollt aus", () => {
    let state = createRideState(180);
    const input = emptyInput();
    input.throttle = 1;
    for (let i = 0; i < 40; i++) {
      state = stepRide(state, input, 0.05, 180);
    }
    expect(state.speedMps).toBeGreaterThan(4);
    expect(state.lat).toBeGreaterThan(51.0402);
    input.throttle = 0;
    const fast = state.speedMps;
    for (let i = 0; i < 30; i++) {
      state = stepRide(state, input, 0.05, 180);
    }
    expect(state.speedMps).toBeLessThan(fast);
  });

  it("macht Turbo schneller als Normalfahrt", () => {
    const base = emptyInput();
    base.throttle = 1;
    let normal = createRideState(180);
    let turbo = createRideState(180);
    const boosted = { ...base, turbo: true };
    for (let i = 0; i < 50; i++) {
      normal = stepRide(normal, base, 0.05, 180);
      turbo = stepRide(turbo, boosted, 0.05, 180);
    }
    expect(turbo.speedMps).toBeGreaterThan(normal.speedMps);
    expect(speedKmh(turbo)).toBeGreaterThan(speedKmh(normal));
  });

  it("wechselt in den Flugmodus und steigt", () => {
    let state = createRideState(180);
    const input = emptyInput();
    input.toggleFly = true;
    state = stepRide(state, input, 0.05, 180);
    expect(state.mode).toBe("fly");
    input.toggleFly = false;
    input.climb = 1;
    input.throttle = 1;
    const startHeight = state.height;
    for (let i = 0; i < 30; i++) {
      state = stepRide(state, input, 0.05, 180);
    }
    expect(state.height).toBeGreaterThan(startHeight + 5);
  });

  it("setzt mit R auf den Start zurück", () => {
    let state = createRideState(180);
    const input = emptyInput();
    input.throttle = 1;
    state = stepRide(state, input, 0.05, 180);
    input.reset = true;
    state = stepRide(state, input, 0.05, 190);
    expect(state.lon).toBeCloseTo(7.2099, 4);
    expect(state.lat).toBeCloseTo(51.0402, 4);
    expect(state.speedMps).toBe(0);
  });
});
