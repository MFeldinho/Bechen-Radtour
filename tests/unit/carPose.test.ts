import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { carBodyMatrix, carWheelMatrix } from "../../src/world/carPose";
import { carSpec } from "../../src/world/carSize";

function axis(matrix: THREE.Matrix4, index: 0 | 1 | 2): THREE.Vector3 {
  const e = matrix.elements;
  return new THREE.Vector3(e[index * 4]!, e[index * 4 + 1]!, e[index * 4 + 2]!).normalize();
}

describe("Auto-Pose", () => {
  it("hält die Radachse quer zur Karosserie und rollt vorwärts", () => {
    const spec = carSpec(1);
    for (const yaw of [0, 0.7, 1.48, -2.2, Math.PI]) {
      const pitch = 0.12;
      const roll = -0.05;
      const spin = 0.8;
      const body = carBodyMatrix(0, 1, 0, yaw, pitch, roll);
      const wheel = carWheelMatrix(body, spec, 0, spin);
      const bodyRight = axis(body, 0);
      const wheelAxle = axis(wheel, 0);
      expect(Math.abs(bodyRight.dot(wheelAxle))).toBeGreaterThan(0.98);

      const front = new THREE.Vector3(0, 0.4, -1).applyMatrix4(body);
      const rear = new THREE.Vector3(0, 0.4, 1).applyMatrix4(body);
      expect(front.y).toBeGreaterThan(rear.y);

      const spun = carWheelMatrix(body, spec, 0, spin + 0.4);
      const before = new THREE.Vector3(0, -spec.wheelRadius, 0).applyMatrix4(wheel);
      const after = new THREE.Vector3(0, -spec.wheelRadius, 0).applyMatrix4(spun);
      const forward = new THREE.Vector3(0, 0, -1).applyMatrix4(body).sub(new THREE.Vector3().setFromMatrixPosition(body));
      expect(after.clone().sub(before).dot(forward)).toBeLessThan(-0.01);
    }
  });

  it("rollt alle vier Räder vorwärts, der obere Punkt wandert nach -z", () => {
    const spec = carSpec(1);
    const body = carBodyMatrix(0, 1, 0, 0, 0, 0);
    for (let wheel = 0; wheel < 4; wheel++) {
      const before = new THREE.Vector3(0, spec.wheelRadius, 0).applyMatrix4(carWheelMatrix(body, spec, wheel, 0.2));
      const after = new THREE.Vector3(0, spec.wheelRadius, 0).applyMatrix4(carWheelMatrix(body, spec, wheel, 0.7));
      expect(after.z).toBeLessThan(before.z - 0.01);
    }
  });
});
