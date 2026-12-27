import Camera from "@arcgis/core/Camera.js";
import Point from "@arcgis/core/geometry/Point.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import type { RideState } from "../game/physics";
import { SR } from "./world";

export class ChaseCamera {
  private x = 0;
  private y = 0;
  private z = 0;
  private heading = 0;
  private fov = 55;
  private ready = false;

  update(view: SceneView, state: RideState, dt: number): void {
    const back = state.mode === "fly" ? 14 : state.turbo ? 10 : 9.5;
    const up = state.mode === "fly" ? 5.4 : 4.2;
    const headingRad = (state.headingDeg * Math.PI) / 180;
    const desiredX = state.easting - Math.sin(headingRad) * back;
    const desiredY = state.northing - Math.cos(headingRad) * back;
    const desiredZ = state.height + up;
    const desiredFov = state.turbo ? 68 : 55;

    if (!this.ready) {
      this.x = desiredX;
      this.y = desiredY;
      this.z = desiredZ;
      this.heading = state.headingDeg;
      this.fov = desiredFov;
      this.ready = true;
    } else {
      const alpha = 1 - Math.exp(-7 * Math.max(dt, 0.001));
      this.x += (desiredX - this.x) * alpha;
      this.y += (desiredY - this.y) * alpha;
      this.z += (desiredZ - this.z) * alpha;
      this.fov += (desiredFov - this.fov) * alpha;
      let delta = state.headingDeg - this.heading;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      this.heading = (this.heading + delta * alpha + 360) % 360;
    }

    view.camera = new Camera({
      position: new Point({
        x: this.x,
        y: this.y,
        z: this.z,
        spatialReference: SR,
      }),
      heading: this.heading,
      tilt: state.mode === "fly" ? 72 : 70,
      fov: this.fov,
    });
  }
}
