import * as Cesium from "cesium";
import type { RideState } from "../game/physics";

export class ChaseCamera {
  private current = new Cesium.Cartesian3();
  private ready = false;

  update(viewer: Cesium.Viewer, state: RideState, dt: number): void {
    const heading = Cesium.Math.toRadians(state.headingDeg);
    const back = state.mode === "fly" ? 18 : 13;
    const up = state.mode === "fly" ? 7.2 : 5.4;
    const target = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height + 1.2);
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(target);
    const offset = new Cesium.Cartesian3(-Math.sin(heading) * back, -Math.cos(heading) * back, up);
    const desired = Cesium.Matrix4.multiplyByPoint(enu, offset, new Cesium.Cartesian3());

    if (!this.ready) {
      Cesium.Cartesian3.clone(desired, this.current);
      this.ready = true;
    } else {
      const alpha = 1 - Math.exp(-5 * Math.max(dt, 0.001));
      Cesium.Cartesian3.lerp(this.current, desired, alpha, this.current);
    }

    viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    viewer.camera.setView({
      destination: this.current,
      orientation: {
        heading,
        pitch: Cesium.Math.toRadians(state.mode === "fly" ? -18 : -16),
        roll: 0,
      },
    });
  }
}
