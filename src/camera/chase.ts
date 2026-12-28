import * as THREE from "three";
import { CAMERA_BACK_M, CAMERA_HEIGHT_M } from "../game/constants";
import type { RideState } from "../game/physics";

const desired = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const offset = new THREE.Vector3();
const origin = new THREE.Vector3();
const dir = { x: 0, z: 0 };

export class ChaseCamera {
  private current = new THREE.Vector3();
  private look = new THREE.Vector3();
  private initialized = false;
  fov = 56;
  lookLift = 0;
  close = false;
  wheels = false;

  snap(): void {
    this.initialized = false;
  }

  update(
    camera: THREE.PerspectiveCamera,
    state: RideState,
    dt: number,
    sample?: (x: number, z: number) => number,
  ): void {
    const rad = (state.headingDeg * Math.PI) / 180;
    dir.x = Math.sin(rad);
    dir.z = -Math.cos(rad);
    const portrait = camera.aspect < 0.85;
    const speed = Math.abs(state.speedMps);
    const speedZoom = Math.min(1.8, speed * 0.07);
    const back = this.wheels
      ? 3.35
      : this.close
        ? 2.55
        : (state.mode === "fly" ? 8.2 : portrait ? 6.6 : CAMERA_BACK_M) + (state.mode === "fly" ? 0 : speedZoom);
    const up = this.wheels ? 0.28 : this.close ? 1.42 : state.mode === "fly" ? 3.6 : portrait ? 2.35 : CAMERA_HEIGHT_M;
    const side = this.wheels ? 2.25 : this.close ? 1.55 : state.mode === "fly" ? 1.35 : 1.15;
    desired.set(
      state.x - dir.x * back + dir.z * side,
      state.height - (this.wheels ? 0.78 : 0) + up,
      state.z - dir.z * back - dir.x * side,
    );
    const lookAhead = this.wheels ? 1.15 : this.close ? 2.4 : state.mode === "fly" ? 3.4 : 6.4;
    const lookY = (this.wheels ? state.height - 0.82 : state.mode === "fly" ? state.height + 0.35 : state.height + 1.05) + this.lookLift;
    lookTarget.set(state.x + dir.x * lookAhead, lookY, state.z + dir.z * lookAhead);
    const step = Math.min(0.05, Math.max(0.008, dt));
    if (!this.initialized) {
      this.current.copy(desired);
      this.look.copy(lookTarget);
      this.initialized = true;
    } else {
      const stiffness = this.wheels ? 18 : state.mode === "fly" ? 14 : 10.5;
      const alpha = 1 - Math.exp(-stiffness * step);
      this.current.lerp(desired, alpha);
      this.look.lerp(lookTarget, 1 - Math.exp(-(stiffness + 2) * step));
      origin.set(state.x, state.height, state.z);
      offset.copy(this.current).sub(origin);
      const maxBack = state.mode === "fly" ? 11.2 : 7.4;
      if (!this.wheels && offset.length() > maxBack + 1.8) {
        offset.setLength(maxBack);
        this.current.copy(origin).add(offset);
      }
    }
    if (sample) {
      const ground = sample(this.current.x, this.current.z);
      const minY = ground + (this.wheels ? 0.22 : state.mode === "fly" ? 1.6 : 1.15);
      if (this.current.y < minY) this.current.y = minY;
    }
    camera.position.copy(this.current);
    camera.lookAt(this.look);
    const cruise = 56 + Math.min(10, speed * 0.42);
    const targetFov = this.wheels ? 52 : state.turbo ? Math.min(66, cruise + 3.5) : state.mode === "fly" ? 62 : cruise;
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-3.2 * step));
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
