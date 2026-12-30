import * as THREE from "three";
import type { CarSpec } from "./carSize";

const bodyDummy = new THREE.Object3D();
const local = new THREE.Matrix4();
const spinM = new THREE.Matrix4();
const flipM = new THREE.Matrix4();

export function carBodyMatrix(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll: number,
): THREE.Matrix4 {
  bodyDummy.position.set(x, y, z);
  bodyDummy.rotation.order = "YXZ";
  bodyDummy.rotation.set(pitch, yaw, roll);
  bodyDummy.scale.setScalar(1);
  bodyDummy.updateMatrix();
  return bodyDummy.matrix.clone();
}

export function carPitch(frontY: number, rearY: number, wheelbase: number): number {
  return Math.atan2(frontY - rearY, wheelbase);
}

function axleOf(spec: CarSpec, front: boolean): number {
  if (front) return spec.axleFront ?? spec.axle;
  return spec.axleRear ?? spec.axle;
}

export function carWheelMatrix(body: THREE.Matrix4, spec: CarSpec, wheel: number, spin: number): THREE.Matrix4 {
  const front = wheel % 2 === 0;
  const right = wheel >= 2;
  const side = right ? spec.halfTrack : -spec.halfTrack;
  const along = front ? -axleOf(spec, true) : axleOf(spec, false);
  local.makeTranslation(side, spec.wheelRadius, along);
  spinM.makeRotationX(-spin);
  local.multiply(spinM);
  // Die gebackene Felge zeigt nach -x. Rechts um 180° drehen, damit beide Felgen außen liegen.
  if (right) {
    flipM.makeRotationY(Math.PI);
    local.multiply(flipM);
  }
  return body.clone().multiply(local);
}

export function carPlateMatrix(body: THREE.Matrix4, spec: CarSpec, rear: boolean): THREE.Matrix4 {
  const plate = rear ? spec.plateRear : spec.plateFront;
  const outward = rear ? 0.01 : -0.01;
  local.makeTranslation(0, plate.y, plate.z + outward);
  if (rear) {
    flipM.makeRotationY(Math.PI);
    local.multiply(flipM);
  }
  return body.clone().multiply(local);
}
