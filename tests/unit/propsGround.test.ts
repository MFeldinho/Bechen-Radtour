import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { BIN_POST_H, createLitterBin, createParkBench } from "../../src/world/bench";
import { ROUNDABOUT_ISLAND_LIFT_M } from "../../src/world/landmarks";
import { PED_SHOE_LIFT_M, shoeGeometry } from "../../src/world/people";
import { streetSignPoleHeight } from "../../src/world/signs";
import { WHEEL_CLEARANCE_M } from "../../src/world/surface";
import { treeTrunkGeometry } from "../../src/world/vegetation";
import { loadTreeFixtures } from "./treeFixtures";

beforeAll(async () => {
  await loadTreeFixtures();
});

function footGap(root: THREE.Object3D, groundY: number): number {
  const box = new THREE.Box3().setFromObject(root);
  return Math.abs(box.min.y - groundY);
}

function geometryFootGap(geometry: THREE.BufferGeometry, standY: number, groundY: number): number {
  geometry.computeBoundingBox();
  const minY = geometry.boundingBox?.min.y ?? Number.POSITIVE_INFINITY;
  return Math.abs(standY + minY - groundY);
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

  it("setzt den Straßenschildpfosten auf die Standhöhe", () => {
    const poleH = streetSignPoleHeight(0.42);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, poleH, 8));
    pole.position.y = poleH * 0.5;
    const sign = new THREE.Group();
    sign.position.set(3, 12.1, -4);
    sign.add(pole);
    sign.updateMatrixWorld(true);
    expect(footGap(sign, 12.1)).toBeLessThan(0.05);
  });

  it("setzt Laub- und Nadelbaumstämme auf das Gelände", () => {
    expect(geometryFootGap(treeTrunkGeometry("leaf", "nah"), 8.4, 8.4)).toBeLessThan(0.05);
    expect(geometryFootGap(treeTrunkGeometry("pine", "nah"), 8.4, 8.4)).toBeLessThan(0.05);
    expect(geometryFootGap(treeTrunkGeometry("leaf", "fern"), 8.4, 8.4)).toBeLessThan(0.05);
    expect(geometryFootGap(treeTrunkGeometry("pine", "fern"), 8.4, 8.4)).toBeLessThan(0.05);
  });

  it("setzt Passantenschuhe auf die Gehweghöhe", () => {
    expect(geometryFootGap(shoeGeometry(), 10.5 + PED_SHOE_LIFT_M, 10.5)).toBeLessThan(0.05);
  });

  it("hält geparkte Autos mit dem Rad auf der Fahrbahn", () => {
    expect(WHEEL_CLEARANCE_M).toBeGreaterThanOrEqual(0);
    expect(WHEEL_CLEARANCE_M).toBeLessThan(0.05);
  });

  it("legt die Kreisel-Insel höchstens 5 cm über das Gelände", () => {
    expect(ROUNDABOUT_ISLAND_LIFT_M).toBeGreaterThanOrEqual(0);
    expect(ROUNDABOUT_ISLAND_LIFT_M).toBeLessThan(0.05);
  });
});
