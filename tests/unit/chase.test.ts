import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ChaseCamera } from "../../src/camera/chase";
import { createRideState } from "../../src/game/physics";

function wrapDeg(delta: number): number {
  let value = delta;
  while (value > 180) value -= 360;
  while (value < -180) value += 360;
  return value;
}

function cameraLagDeg(camera: THREE.PerspectiveCamera, x: number, z: number, headingDeg: number): number {
  const heading = (Math.atan2(x - camera.position.x, -(z - camera.position.z)) * 180) / Math.PI;
  return wrapDeg(headingDeg - heading);
}

describe("Verfolgerkamera", () => {
  it("schwenkt in engen Kurven weich nach und hält den Fahrer im Bild", () => {
    const camera = new THREE.PerspectiveCamera(56, 844 / 390, 0.1, 200);
    const rig = new ChaseCamera();
    const state = createRideState(10);
    state.x = 0;
    state.z = 0;
    state.height = 11;
    state.headingDeg = 0;
    state.speedMps = 9;
    for (let i = 0; i < 24; i++) rig.update(camera, state, 0.016, () => 10);

    let maxLag = 0;
    for (let i = 0; i < 20; i++) {
      state.headingDeg += 12;
      const rad = (state.headingDeg * Math.PI) / 180;
      state.x += Math.sin(rad) * 0.45;
      state.z += -Math.cos(rad) * 0.45;
      rig.update(camera, state, 0.016, () => 10);
      maxLag = Math.max(maxLag, Math.abs(cameraLagDeg(camera, state.x, state.z, state.headingDeg)));
      const ndc = new THREE.Vector3(state.x, state.height + 0.7, state.z).project(camera);
      expect(Math.abs(ndc.x)).toBeLessThan(0.62);
      expect(ndc.z).toBeLessThan(1);
    }
    expect(maxLag).toBeLessThan(32);

    const settled: number[] = [];
    for (let i = 0; i < 24; i++) {
      rig.update(camera, state, 0.016, () => 10);
      settled.push(cameraLagDeg(camera, state.x, state.z, state.headingDeg));
    }
    let flips = 0;
    for (let i = 2; i < settled.length; i++) {
      const a = settled[i - 1]! - settled[i - 2]!;
      const b = settled[i]! - settled[i - 1]!;
      if (a * b < 0 && Math.abs(a) > 0.08 && Math.abs(b) > 0.08) flips += 1;
    }
    expect(flips).toBe(0);
    // Die Kamera sitzt leicht seitlich hinter dem Fahrer, deshalb bleibt ein kleiner Restwinkel.
    expect(Math.abs(settled[settled.length - 1]!)).toBeLessThan(8);
  });

  it("zieht die Kamera mit dem Tempo weiter zurück", () => {
    const camera = new THREE.PerspectiveCamera(56, 1.6, 0.1, 200);
    const rig = new ChaseCamera();
    const state = createRideState(10);
    state.x = 0;
    state.z = 0;
    state.height = 11;
    state.headingDeg = 0;
    state.speedMps = 0;
    for (let i = 0; i < 24; i++) rig.update(camera, state, 0.05, () => 10);
    const slow = Math.hypot(camera.position.x - state.x, camera.position.z - state.z);
    state.speedMps = 9;
    for (let i = 0; i < 30; i++) rig.update(camera, state, 0.05, () => 10);
    const fast = Math.hypot(camera.position.x - state.x, camera.position.z - state.z);
    expect(fast).toBeGreaterThan(slow + 0.6);
  });
});
