import * as Cesium from "cesium";
import type { RideState } from "../game/physics";

export interface BicycleRig {
  body: Cesium.Entity;
  flyBody: Cesium.Entity;
  wheels: Cesium.Entity[];
}

function model(uri: string): Cesium.ModelGraphics.ConstructorOptions {
  return {
    uri,
    scale: 2.1,
    minimumPixelSize: 42,
    maximumScale: 10,
  };
}

export function createBicycle(viewer: Cesium.Viewer): BicycleRig {
  const start = Cesium.Cartesian3.fromDegrees(7.2099, 51.0402, 228);
  const body = viewer.entities.add({
    name: "Fahrrad",
    position: start,
    model: model("./models/fahrrad.glb"),
  });
  const flyBody = viewer.entities.add({
    name: "Flugfahrrad",
    position: start,
    show: false,
    model: model("./models/fahrrad-flug.glb"),
  });
  const wheels = [0, 1].map(() =>
    viewer.entities.add({
      name: "Rad",
      position: start,
      model: model("./models/rad.glb"),
    }),
  );
  return { body, flyBody, wheels };
}

export function bicycleEntities(rig: BicycleRig): Cesium.Entity[] {
  return [rig.body, rig.flyBody, ...rig.wheels];
}

export function updateBicycle(rig: BicycleRig, state: RideState): void {
  const origin = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height);
  const hpr = new Cesium.HeadingPitchRoll(
    Cesium.Math.toRadians(state.headingDeg),
    Cesium.Math.toRadians(state.pitchDeg),
    Cesium.Math.toRadians(state.leanDeg),
  );
  const orientation = Cesium.Transforms.headingPitchRollQuaternion(origin, hpr);
  const flying = state.flyBlend > 0.35;
  rig.body.show = !flying;
  rig.flyBody.show = flying;
  const active = flying ? rig.flyBody : rig.body;
  active.position = new Cesium.ConstantPositionProperty(origin);
  active.orientation = new Cesium.ConstantProperty(orientation);

  const heading = Cesium.Math.toRadians(state.headingDeg);
  const wheelOrientation = Cesium.Transforms.headingPitchRollQuaternion(
    origin,
    new Cesium.HeadingPitchRoll(
      heading + Cesium.Math.PI_OVER_TWO,
      state.wheelAngle,
      Cesium.Math.toRadians(state.leanDeg),
    ),
  );
  const enu = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
  const forward = 1.15;
  const offsets = [-forward, forward];
  rig.wheels.forEach((wheel, index) => {
    const local = new Cesium.Cartesian3(
      Math.sin(heading) * offsets[index],
      Math.cos(heading) * offsets[index],
      0.76,
    );
    const world = Cesium.Matrix4.multiplyByPoint(enu, local, new Cesium.Cartesian3());
    wheel.position = new Cesium.ConstantPositionProperty(world);
    wheel.orientation = new Cesium.ConstantProperty(wheelOrientation);
  });
}
