import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  BENCH_DEPTH_M,
  BENCH_WALK_CLEAR_M,
  BIN_BRACKET_Y,
  BIN_CAN_H,
  BIN_CAN_OFFSET,
  BIN_CAN_RADIUS,
  BIN_CAN_Y,
  BIN_POST_H,
  BIN_RIM_Y,
  SIDEWALK_INNER_M,
  SIDEWALK_WIDTH_M,
  benchOffsetFromRoad,
  benchYawAlongRoad,
  binSidewalkOffset,
  furnitureOuterEdge,
  roadYawFromDelta,
  sidewalkWalkLane,
  createLitterBin,
  instanceLitterBins,
} from "../../src/world/bench";
import { STREET_SIGN_BOTTOM_M, streetSignPoleHeight } from "../../src/world/signs";
import { MAILBOX_BOX_H, MAILBOX_BOX_Y, MAILBOX_POST_H } from "../../src/world/village";

describe("Parkbänke und Straßenschilder", () => {
  it("hält Bänke mindestens einen Meter vom Passanten-Laufweg frei", () => {
    for (const half of [2.55, 2.8, 3.2, 3.6]) {
      for (const hasParking of [false, true]) {
        const walk = sidewalkWalkLane(half);
        const offset = benchOffsetFromRoad(half, hasParking);
        const gap = offset - BENCH_DEPTH_M * 0.5 - walk;
        expect(gap).toBeGreaterThanOrEqual(BENCH_WALK_CLEAR_M);
        expect(gap).toBeGreaterThanOrEqual(1);
        expect(offset - BENCH_DEPTH_M * 0.5).toBeGreaterThan(furnitureOuterEdge(half, hasParking));
      }
    }
  });

  it("hält den Passanten-Laufweg auf dem Gehweg", () => {
    for (const half of [2.55, 2.8, 3.2, 3.6]) {
      const walk = sidewalkWalkLane(half);
      expect(walk).toBeGreaterThan(half + SIDEWALK_INNER_M + 0.2);
      expect(walk).toBeLessThan(half + SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.2);
    }
  });

  it("legt die Bank parallel zum Gehwegrand", () => {
    const roadYaw = roadYawFromDelta(0, 1);
    const benchYaw = benchYawAlongRoad(roadYaw);
    const lengthX = Math.cos(benchYaw);
    const lengthZ = -Math.sin(benchYaw);
    const tangentX = -Math.sin(roadYaw);
    const tangentZ = -Math.cos(roadYaw);
    expect(Math.abs(lengthX * tangentX + lengthZ * tangentZ)).toBeGreaterThan(0.98);
  });

  it("setzt die Unterkante von Straßennamen auf etwa 2,2 m", () => {
    expect(STREET_SIGN_BOTTOM_M).toBeCloseTo(2.2, 5);
    expect(streetSignPoleHeight(0.36)).toBeCloseTo(2.2 + 0.36, 5);
  });

  it("führt den Mülleimerpfosten bis zum Gehweg und nicht über den Rand hinaus", () => {
    expect(BIN_POST_H).toBeGreaterThan(0.6);
    expect(BIN_POST_H).toBeLessThan(BIN_RIM_Y);
    expect(BIN_RIM_Y - BIN_POST_H).toBeGreaterThan(0.03);
    expect(BIN_CAN_Y - 0.18).toBeGreaterThan(0.28);
    expect(BIN_BRACKET_Y).toBeLessThan(BIN_RIM_Y);
    expect(BIN_BRACKET_Y).toBeGreaterThan(BIN_CAN_Y);
    expect(BIN_CAN_OFFSET).toBeGreaterThan(0.24);
    expect(BIN_CAN_OFFSET).toBeLessThan(0.4);
    expect(BIN_CAN_OFFSET - BIN_CAN_RADIUS).toBeLessThan(0.2);
    expect(BIN_BRACKET_Y).toBeGreaterThan(BIN_CAN_Y - BIN_CAN_H * 0.5);
  });

  it("stellt jeden Mülleimerpfosten auf den Gehweg", () => {
    for (const half of [2.55, 2.8, 3.2, 3.6]) {
      const offset = binSidewalkOffset(half);
      expect(offset).toBeGreaterThan(half + SIDEWALK_INNER_M + 0.2);
      expect(offset).toBeLessThan(half + SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.15);
    }
  });

  it("zeichnet mehrere Tonnen mit einem Instanz-Mesh je Material", () => {
    const root = new THREE.Group();
    for (const [x, z] of [
      [1, 2],
      [4, -3],
      [-2, 5],
    ] as const) {
      const bin = createLitterBin();
      bin.position.set(x, 8.2, z);
      root.add(bin);
    }
    instanceLitterBins(root);
    const meshes: THREE.InstancedMesh[] = [];
    root.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) meshes.push(node);
    });
    expect(meshes).toHaveLength(2);
    expect(meshes.every((mesh) => mesh.count === 3)).toBe(true);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    meshes[0]!.getMatrixAt(1, matrix);
    position.setFromMatrixPosition(matrix);
    expect(position.x).toBeCloseTo(4);
    expect(position.y).toBeCloseTo(8.2);
    expect(position.z).toBeCloseTo(-3);
  });

  it("stellt Briefkästen auf einen Pfosten statt frei in die Luft", () => {
    expect(MAILBOX_POST_H).toBeGreaterThan(0.9);
    expect(MAILBOX_BOX_Y - MAILBOX_BOX_H * 0.5).toBeGreaterThan(0.9);
    expect(MAILBOX_BOX_Y - MAILBOX_BOX_H * 0.5).toBeLessThan(MAILBOX_POST_H + 0.08);
  });
});
