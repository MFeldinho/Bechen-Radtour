import * as THREE from "three";
import { CAMERA_BACK_M, CAMERA_HEIGHT_M } from "../game/constants";
import { headingToVector } from "../game/coords";
import type { RideState } from "../game/physics";

export class ChaseCamera {
  private current = new THREE.Vector3();
  private look = new THREE.Vector3();
  private initialized = false;
  fov = 62;

  update(camera: THREE.PerspectiveCamera, state: RideState, dt: number): void {
    const dir = headingToVector(state.headingDeg);
    const back = state.mode === "fly" ? 7.4 : CAMERA_BACK_M;
    const up = state.mode === "fly" ? 3.1 : CAMERA_HEIGHT_M;
    const desired = new THREE.Vector3(state.x - dir.x * back, state.height + up, state.z - dir.z * back);
    const lookAhead = state.mode === "fly" ? 9 : 5.2;
    const lookTarget = new THREE.Vector3(state.x + dir.x * lookAhead, state.height + 1.2, state.z + dir.z * lookAhead);
    if (!this.initialized) {
      this.current.copy(desired);
      this.look.copy(lookTarget);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-7.5 * dt);
      this.current.lerp(desired, alpha);
      this.look.lerp(lookTarget, alpha);
    }
    camera.position.copy(this.current);
    camera.lookAt(this.look);
    const targetFov = state.turbo ? 74 : state.mode === "fly" ? 68 : 62;
    this.fov += (targetFov - this.fov) * Math.min(1, 4 * dt);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
