import * as THREE from "three";
import { CAMERA_BACK_M, CAMERA_HEIGHT_M } from "../game/constants";
import { headingToVector } from "../game/coords";
import type { RideState } from "../game/physics";

export class ChaseCamera {
  private current = new THREE.Vector3();
  private look = new THREE.Vector3();
  private initialized = false;
  fov = 62;
  lookLift = 0;

  snap(): void {
    this.initialized = false;
  }

  update(camera: THREE.PerspectiveCamera, state: RideState, dt: number): void {
    const dir = headingToVector(state.headingDeg);
    const portrait = camera.aspect < 0.85;
    const back = state.mode === "fly" ? 8.2 : portrait ? 6.6 : CAMERA_BACK_M;
    const up = state.mode === "fly" ? 3.6 : portrait ? 2.35 : CAMERA_HEIGHT_M;
    const side = state.mode === "fly" ? 1.35 : 1.15;
    const desired = new THREE.Vector3(
      state.x - dir.x * back + dir.z * side,
      state.height + up,
      state.z - dir.z * back - dir.x * side,
    );
    const lookAhead = state.mode === "fly" ? 3.4 : 6.4;
    const lookY = (state.mode === "fly" ? state.height + 0.35 : state.height + 1.05) + this.lookLift;
    const lookTarget = new THREE.Vector3(state.x + dir.x * lookAhead, lookY, state.z + dir.z * lookAhead);
    if (!this.initialized) {
      this.current.copy(desired);
      this.look.copy(lookTarget);
      this.initialized = true;
    } else {
      const follow = state.mode === "fly" || Math.abs(state.speedMps) > 12 ? 16 : 8.5;
      const alpha = 1 - Math.exp(-follow * dt);
      this.current.lerp(desired, alpha);
      this.look.lerp(lookTarget, alpha);
      const offset = this.current.clone().sub(new THREE.Vector3(state.x, state.height, state.z));
      const maxBack = state.mode === "fly" ? 10.5 : 5.6;
      if (offset.length() > maxBack + 1.5) {
        offset.setLength(maxBack);
        this.current.copy(new THREE.Vector3(state.x, state.height, state.z).add(offset));
      }
    }
    camera.position.copy(this.current);
    camera.lookAt(this.look);
    const targetFov = state.turbo ? 72 : state.mode === "fly" ? 64 : 62;
    this.fov += (targetFov - this.fov) * Math.min(1, 4 * dt);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
