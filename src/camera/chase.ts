import * as THREE from "three";
import { CAMERA_BACK_M, CAMERA_HEIGHT_M } from "../game/constants";
import { headingToVector } from "../game/coords";
import type { RideState } from "../game/physics";

export class ChaseCamera {
  private current = new THREE.Vector3();
  private look = new THREE.Vector3();
  private velocity = new THREE.Vector3();
  private lookVel = new THREE.Vector3();
  private initialized = false;
  fov = 56;
  lookLift = 0;
  close = false;

  snap(): void {
    this.initialized = false;
    this.velocity.set(0, 0, 0);
    this.lookVel.set(0, 0, 0);
  }

  update(
    camera: THREE.PerspectiveCamera,
    state: RideState,
    dt: number,
    sample?: (x: number, z: number) => number,
  ): void {
    const dir = headingToVector(state.headingDeg);
    const portrait = camera.aspect < 0.85;
    const speed = Math.abs(state.speedMps);
    const speedZoom = Math.min(1.8, speed * 0.07);
    const back = this.close ? 2.55 : (state.mode === "fly" ? 8.2 : portrait ? 6.6 : CAMERA_BACK_M) + (state.mode === "fly" ? 0 : speedZoom);
    const up = this.close ? 1.42 : state.mode === "fly" ? 3.6 : portrait ? 2.35 : CAMERA_HEIGHT_M;
    const side = this.close ? 1.55 : state.mode === "fly" ? 1.35 : 1.15;
    const desired = new THREE.Vector3(
      state.x - dir.x * back + dir.z * side,
      state.height + up,
      state.z - dir.z * back - dir.x * side,
    );
    const lookAhead = this.close ? 2.4 : state.mode === "fly" ? 3.4 : 6.4;
    const lookY = (state.mode === "fly" ? state.height + 0.35 : state.height + 1.05) + this.lookLift;
    const lookTarget = new THREE.Vector3(state.x + dir.x * lookAhead, lookY, state.z + dir.z * lookAhead);
    const step = Math.min(0.05, Math.max(0.008, dt));
    if (!this.initialized) {
      this.current.copy(desired);
      this.look.copy(lookTarget);
      this.initialized = true;
    } else {
      const stiffness = state.mode === "fly" ? 18 : 11.5;
      const damping = state.mode === "fly" ? 8.5 : 6.4;
      this.velocity.addScaledVector(desired.clone().sub(this.current), stiffness * step);
      this.velocity.multiplyScalar(Math.exp(-damping * step));
      this.current.addScaledVector(this.velocity, step);
      this.lookVel.addScaledVector(lookTarget.clone().sub(this.look), (stiffness + 2) * step);
      this.lookVel.multiplyScalar(Math.exp(-(damping + 0.6) * step));
      this.look.addScaledVector(this.lookVel, step);
      const offset = this.current.clone().sub(new THREE.Vector3(state.x, state.height, state.z));
      const maxBack = state.mode === "fly" ? 11.2 : 7.4;
      if (offset.length() > maxBack + 1.8) {
        offset.setLength(maxBack);
        this.current.copy(new THREE.Vector3(state.x, state.height, state.z).add(offset));
        this.velocity.set(0, 0, 0);
      }
    }
    if (sample) {
      const ground = sample(this.current.x, this.current.z);
      const minY = ground + (state.mode === "fly" ? 1.6 : 1.15);
      if (this.current.y < minY) {
        this.current.y = minY;
        this.velocity.y = Math.max(0, this.velocity.y);
      }
    }
    camera.position.copy(this.current);
    camera.lookAt(this.look);
    const cruise = 56 + Math.min(10, speed * 0.42);
    const targetFov = state.turbo ? Math.min(66, cruise + 3.5) : state.mode === "fly" ? 62 : cruise;
    this.fov += (targetFov - this.fov) * Math.min(1, 3.2 * step);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
