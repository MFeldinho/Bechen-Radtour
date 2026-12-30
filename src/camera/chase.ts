import * as THREE from "three";
import { CAMERA_BACK_M, CAMERA_HEIGHT_M } from "../game/constants";
import type { RideState } from "../game/physics";
import { segmentBlocked } from "./obstacles";

const desired = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const offset = new THREE.Vector3();
const origin = new THREE.Vector3();
const dir = { x: 0, z: 0 };

export class ChaseCamera {
  private current = new THREE.Vector3();
  private look = new THREE.Vector3();
  private followHeading = 0;
  private initialized = false;
  fov = 56;
  lookLift = 0;
  close = false;
  wheels = false;
  inspect: { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number } | null = null;
  blocked: ((x: number, y: number, z: number) => boolean) | null = null;

  snap(): void {
    this.initialized = false;
    this.followHeading = 0;
  }

  update(
    camera: THREE.PerspectiveCamera,
    state: RideState,
    dt: number,
    sample?: (x: number, z: number) => number,
  ): void {
    if (this.inspect) {
      camera.position.set(this.inspect.x, this.inspect.y, this.inspect.z);
      camera.lookAt(this.inspect.lookX, this.inspect.lookY, this.inspect.lookZ);
      camera.fov = 48;
      camera.updateProjectionMatrix();
      return;
    }
    const stepHint = Math.min(0.05, Math.max(0.008, dt));
    if (!this.initialized) this.followHeading = state.headingDeg;
    else {
      let delta = state.headingDeg - this.followHeading;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      const turn = state.mode === "fly" ? 22 : 48;
      this.followHeading += delta * (1 - Math.exp(-turn * stepHint));
    }
    const rad = (this.followHeading * Math.PI) / 180;
    dir.x = Math.sin(rad);
    dir.z = -Math.cos(rad);
    const portrait = camera.aspect < 0.85;
    const speed = Math.abs(state.speedMps);
    const speedZoom = Math.min(2.8, speed * 0.11);
    const back = this.wheels
      ? 3.7
      : this.close
        ? 2.55
        : (state.mode === "fly" ? 6.8 : portrait ? 6.6 : CAMERA_BACK_M) + (state.mode === "fly" ? 0 : speedZoom);
    const up = this.wheels ? 1.18 : this.close ? 1.55 : state.mode === "fly" ? 3.5 : portrait ? 2.45 : CAMERA_HEIGHT_M + 0.38;
    const side = this.wheels ? 2.05 : this.close ? 1.55 : state.mode === "fly" ? 0.55 : 0.62;
    desired.set(
      state.x - dir.x * back + dir.z * side,
      state.height - (this.wheels ? 0.22 : 0) + up,
      state.z - dir.z * back - dir.x * side,
    );
    const lookAhead = this.wheels ? 0.85 : this.close ? 2.1 : state.mode === "fly" ? 2.6 : 4.4;
    const lookY = (this.wheels ? state.height - 0.55 : state.mode === "fly" ? state.height + 0.05 : state.height + 0.62) + this.lookLift;
    lookTarget.set(state.x + dir.x * lookAhead, lookY, state.z + dir.z * lookAhead);
    const step = Math.min(0.05, Math.max(0.008, dt));
    if (!this.initialized) {
      this.current.copy(desired);
      this.look.copy(lookTarget);
      this.initialized = true;
    } else {
      const stiffness = this.wheels ? 18 : state.mode === "fly" ? 11 : 6.4;
      const alpha = 1 - Math.exp(-stiffness * step);
      this.current.lerp(desired, alpha);
      this.look.lerp(lookTarget, 1 - Math.exp(-(stiffness + 2) * step));
      const ox = this.current.x - state.x;
      const oz = this.current.z - state.z;
      const dist = Math.hypot(ox, oz) || 1;
      const wantX = -dir.x * dist + dir.z * side;
      const wantZ = -dir.z * dist - dir.x * side;
      const yawAlpha = 1 - Math.exp(-(state.mode === "fly" ? 16 : 28) * step);
      this.current.x = state.x + ox + (wantX - ox) * yawAlpha;
      this.current.z = state.z + oz + (wantZ - oz) * yawAlpha;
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
    if (this.blocked) {
      origin.set(state.x, state.height + 0.7, state.z);
      const blocked = this.blocked;
      if (segmentBlocked(origin.x, origin.y, origin.z, this.current.x, this.current.y, this.current.z, blocked)) {
        let clear = 0;
        let hit = 1;
        for (let i = 0; i < 12; i++) {
          const mid = (clear + hit) * 0.5;
          const x = origin.x + (this.current.x - origin.x) * mid;
          const y = origin.y + (this.current.y - origin.y) * mid;
          const z = origin.z + (this.current.z - origin.z) * mid;
          if (segmentBlocked(origin.x, origin.y, origin.z, x, y, z, blocked)) hit = mid;
          else clear = mid;
        }
        const span = this.current.distanceTo(origin) || 1;
        const minT = Math.min(1, 1.15 / span);
        const t = Math.max(minT, clear * 0.96);
        this.current.set(
          origin.x + (this.current.x - origin.x) * t,
          origin.y + (this.current.y - origin.y) * t,
          origin.z + (this.current.z - origin.z) * t,
        );
      }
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
