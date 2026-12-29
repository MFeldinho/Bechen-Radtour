import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BIN_POST_H, createLitterBin, createParkBench } from "../../src/world/bench";

function footGap(root: THREE.Object3D, groundY: number): number {
  const box = new THREE.Box3().setFromObject(root);
  return Math.abs(box.min.y - groundY);
}

describe("Props am Boden", () => {
  it("setzt den Mülleimerpfosten auf den Gehweg und lässt ihn nicht über den Rand ragen", () => {
    const bin = createLitterBin();
    bin.position.set(4, 11.2, -3);
    bin.updateMatrixWorld(true);
    expect(footGap(bin, 11.2)).toBeLessThan(0.05);
    const box = new THREE.Box3().setFromObject(bin);
    expect(box.max.y - 11.2).toBeLessThan(BIN_POST_H + 0.2);
  });

  it("setzt die Parkbank mit den Füßen auf das Gelände", () => {
    const bench = createParkBench();
    bench.position.set(-2, 9.4, 6);
    bench.updateMatrixWorld(true);
    expect(footGap(bench, 9.4)).toBeLessThan(0.05);
  });
});
