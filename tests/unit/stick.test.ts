import { describe, expect, it } from "vitest";
import { createRideState, emptyInput, stepRide } from "../../src/game/physics";
import { mapStick } from "../../src/game/stick";

function rideFor(throttle: number, steer: number, steps: number): { speed: number; heading: number } {
  let state = createRideState(228);
  state.headingDeg = 0;
  const input = emptyInput();
  input.throttle = throttle;
  input.steer = steer;
  for (let i = 0; i < steps; i++) state = stepRide(state, input, 0.05, 228);
  return { speed: state.speedMps, heading: state.headingDeg };
}

describe("Joystick", () => {
  it("gibt schon bei 70 % Ausschlag volles Gas", () => {
    const mapped = mapStick(0, -0.7);
    expect(mapped.throttle).toBeGreaterThanOrEqual(0.99);
    expect(mapped.steer).toBeCloseTo(0, 5);
  });

  it("dosiert kleine Ausschläge fein", () => {
    const small = mapStick(0, -0.25);
    const mid = mapStick(0, -0.45);
    expect(small.throttle).toBeGreaterThan(0.05);
    expect(small.throttle).toBeLessThan(0.55);
    expect(mid.throttle).toBeGreaterThan(small.throttle);
    expect(mid.throttle).toBeLessThan(0.99);
  });

  it("lässt in der Diagonale genug Gas und Lenkung", () => {
    const diagonal = mapStick(Math.SQRT1_2, -Math.SQRT1_2);
    expect(diagonal.throttle).toBeGreaterThanOrEqual(0.9);
    expect(diagonal.steer).toBeGreaterThanOrEqual(0.9);
  });

  it("erreicht bei 70 % Ausschlag während der Beschleunigung mindestens 90 % des Tastaturtempos", () => {
    const stick = mapStick(0, -0.7);
    for (const steps of [8, 16, 24, 40]) {
      const keyboard = rideFor(1, 0, steps);
      const ridden = rideFor(stick.throttle, stick.steer, steps);
      expect(ridden.speed, `nach ${steps} Schritten`).toBeGreaterThanOrEqual(keyboard.speed * 0.9);
      expect(keyboard.speed).toBeLessThan(35 / 3.6);
    }
  });

  it("lenkt und gibt gleichzeitig Gas", () => {
    const mapped = mapStick(0.55, -0.55);
    const ridden = rideFor(mapped.throttle, mapped.steer, 30);
    expect(ridden.speed).toBeGreaterThan(2);
    expect(ridden.heading).toBeGreaterThan(8);
  });

  it("setzt Gas und Lenkung beim Loslassen auf null", () => {
    const released = mapStick(0, 0);
    expect(released.steer).toBe(0);
    expect(released.throttle).toBe(0);
  });
});
