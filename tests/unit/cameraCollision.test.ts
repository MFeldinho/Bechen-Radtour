import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ChaseCamera } from "../../src/camera/chase";
import { createRideState } from "../../src/game/physics";

function rideAt(mode: "ground" | "fly" = "ground") {
  const state = createRideState(10);
  state.x = 0;
  state.z = 0;
  state.height = 10;
  state.headingDeg = 0;
  state.mode = mode;
  state.speedMps = 4;
  return state;
}

function segmentHits(
  from: THREE.Vector3,
  to: THREE.Vector3,
  blocked: (x: number, y: number, z: number) => boolean,
): boolean {
  for (let i = 0; i <= 20; i++) {
    const point = new THREE.Vector3().lerpVectors(from, to, i / 20);
    if (blocked(point.x, point.y, point.z)) return true;
  }
  return false;
}

describe("Kamerakollision", () => {
  it("prüft die Strecke zwischen Fahrer und Kamera, nicht nur den Endpunkt", () => {
    const camera = new THREE.PerspectiveCamera(56, 1.6, 0.1, 200);
    const rig = new ChaseCamera();
    // Fahrtrichtung Norden: die Kamera steht bei +Z hinter dem Fahrer.
    rig.blocked = (_x, _y, z) => z > 1.6 && z < 2.4;
    const state = rideAt("ground");
    for (let i = 0; i < 8; i++) rig.update(camera, state, 0.05, () => 10);
    const rider = new THREE.Vector3(state.x, state.height + 0.7, state.z);
    expect(rig.blocked!(camera.position.x, camera.position.y, camera.position.z)).toBe(false);
    expect(segmentHits(rider, camera.position, rig.blocked!)).toBe(false);
  });

  it("hält die Kamera im Flug aus einem Hindernis", () => {
    const camera = new THREE.PerspectiveCamera(56, 1.6, 0.1, 200);
    const rig = new ChaseCamera();
    rig.blocked = (x, y, z) => Math.hypot(x + 0.55, z - 6.8) < 1.4 && y < 19;
    const state = rideAt("fly");
    state.height = 14;
    for (let i = 0; i < 10; i++) rig.update(camera, state, 0.05, () => 10);
    expect(rig.blocked!(camera.position.x, camera.position.y, camera.position.z)).toBe(false);
  });

  it("lässt die Bodenkamera über einem niedrigen Dach, statt sie wie bei 12 m zurückzuziehen", () => {
    const camera = new THREE.PerspectiveCamera(56, 1.6, 0.1, 200);
    const rig = new ChaseCamera();
    const roof = 11.05;
    rig.blocked = (_x, y, z) => z > 2.2 && z < 7 && y < roof;
    const state = rideAt("ground");
    for (let i = 0; i < 10; i++) rig.update(camera, state, 0.05, () => 10);
    expect(camera.position.y).toBeGreaterThan(roof);
    expect(camera.position.z).toBeGreaterThan(3.2);
    expect(rig.blocked!(camera.position.x, camera.position.y, camera.position.z)).toBe(false);
  });
});
