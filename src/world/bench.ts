import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mergeMeshesByMaterial } from "./merge";

export const BENCH_LENGTH_M = 1.62;
export const BENCH_DEPTH_M = 0.52;
export const SIDEWALK_INNER_M = 0.08;
export const SIDEWALK_WIDTH_M = 1.55;
export const PARKING_INNER_M = 1.78;
export const PARKING_WIDTH_M = 2.28;
export const BENCH_WALK_CLEAR_M = 1.2;
export const BENCH_BODY_CLEAR_M = 1.15;

export function sidewalkWalkLane(halfWidth: number): number {
  return halfWidth + SIDEWALK_INNER_M + SIDEWALK_WIDTH_M * 0.38;
}

export function furnitureOuterEdge(halfWidth: number, hasParking: boolean): number {
  if (hasParking) return halfWidth + PARKING_INNER_M + PARKING_WIDTH_M;
  return halfWidth + SIDEWALK_INNER_M + SIDEWALK_WIDTH_M;
}

export function roadHasParkingFurniture(type: string, name = ""): boolean {
  return type === "primary" || type === "primary_link" || type === "secondary" || name.includes("Kölner");
}

const benchSpots: { x: number; z: number }[] = [];

export function clearBenchSpots(): void {
  benchSpots.length = 0;
}

const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.74 });
const metal = new THREE.MeshStandardMaterial({ color: 0x9aa3aa, metalness: 0.48, roughness: 0.36 });
const binMat = new THREE.MeshStandardMaterial({ color: 0x2f6a45, roughness: 0.52 });

export function createParkBench(): THREE.Group {
  const bench = new THREE.Group();
  bench.name = "park-bench";
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(BENCH_LENGTH_M, 0.035, 0.09), wood);
    slat.position.set(0, 0.44, -0.16 + i * 0.11);
    bench.add(slat);
  }
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(BENCH_LENGTH_M, 0.07, 0.035), wood);
    slat.position.set(0, 0.62 + i * 0.12, -0.24);
    slat.rotation.x = -0.12;
    bench.add(slat);
  }
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.46), metal);
    foot.position.set(side * 0.68, 0.21, -0.02);
    const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.05), metal);
    backPost.position.set(side * 0.68, 0.68, -0.24);
    bench.add(foot, backPost);
  }
  mergeMeshesByMaterial(bench);
  return bench;
}

export const BIN_POST_H = 0.7;
export const BIN_CAN_H = 0.36;
export const BIN_CAN_Y = 0.56;
export const BIN_RIM_Y = 0.76;
export const BIN_SIDEWALK_LIFT = 0.36;
export const BIN_CAN_OFFSET = 0.38;
export const BIN_BRACKET_Y = 0.66;

function paintGeometry(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geo.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function litterBinParts(): {
  post: THREE.BufferGeometry;
  can: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  bracket: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
} {
  const post = new THREE.CylinderGeometry(0.055, 0.062, BIN_POST_H, 12);
  post.translate(0, BIN_POST_H * 0.5, 0);
  const can = new THREE.CylinderGeometry(0.155, 0.136, BIN_CAN_H, 16);
  can.translate(BIN_CAN_OFFSET, BIN_CAN_Y, 0);
  const rim = new THREE.TorusGeometry(0.155, 0.014, 6, 18);
  rim.rotateX(Math.PI / 2);
  rim.translate(BIN_CAN_OFFSET, BIN_RIM_Y, 0);
  const bracket = new THREE.BoxGeometry(BIN_CAN_OFFSET + 0.1, 0.07, 0.09);
  bracket.translate(BIN_CAN_OFFSET * 0.5, BIN_BRACKET_Y, 0);
  const collar = new THREE.CylinderGeometry(0.078, 0.078, 0.05, 12);
  collar.translate(0, BIN_POST_H - 0.025, 0);
  const strap = new THREE.BoxGeometry(0.05, 0.2, 0.08);
  strap.translate(BIN_CAN_OFFSET - 0.14, BIN_CAN_Y + 0.04, 0);
  return { post, can, rim, bracket, collar, strap };
}

export function litterBinGeometry(): THREE.BufferGeometry {
  const parts = litterBinParts();
  const merged = mergeGeometries(
    [
      paintGeometry(parts.post, 0xb7c0c6),
      paintGeometry(parts.bracket, 0xb7c0c6),
      paintGeometry(parts.collar, 0xb7c0c6),
      paintGeometry(parts.strap, 0xb7c0c6),
      paintGeometry(parts.can, 0x2f6a45),
      paintGeometry(parts.rim, 0xe4eaee),
    ],
    false,
  );
  parts.post.dispose();
  parts.can.dispose();
  parts.rim.dispose();
  parts.bracket.dispose();
  parts.collar.dispose();
  parts.strap.dispose();
  if (!merged) throw new Error("Mülleimer-Geometrie fehlt.");
  merged.computeVertexNormals();
  return merged;
}

export function createLitterBin(): THREE.Group {
  const bin = new THREE.Group();
  bin.name = "litter-bin";
  const parts = litterBinParts();
  const post = new THREE.Mesh(parts.post, metal);
  const bracket = new THREE.Mesh(parts.bracket, metal);
  const collar = new THREE.Mesh(parts.collar, metal);
  const strap = new THREE.Mesh(parts.strap, metal);
  const can = new THREE.Mesh(parts.can, binMat);
  const rim = new THREE.Mesh(parts.rim, metal);
  bin.add(post, bracket, collar, strap, can, rim);
  mergeMeshesByMaterial(bin);
  bin.userData.keepBatch = true;
  return bin;
}

export function benchOffsetFromRoad(halfWidth: number, hasParking = true): number {
  const walk = sidewalkWalkLane(halfWidth);
  const behindFurniture = furnitureOuterEdge(halfWidth, hasParking) + 0.42 + BENCH_DEPTH_M * 0.5;
  const clearOfWalk = walk + BENCH_WALK_CLEAR_M + BENCH_DEPTH_M * 0.5;
  return Math.max(behindFurniture, clearOfWalk) + 0.02;
}

/** Long axis along the sidewalk; local +Z points away from the carriageway on the right-hand side. */
export function benchYawAlongRoad(roadYaw: number): number {
  return roadYaw + Math.PI / 2;
}

export function roadYawFromDelta(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

export function registerBenchSpot(x: number, z: number): void {
  benchSpots.push({ x, z });
}

export function listBenchSpots(): readonly { x: number; z: number }[] {
  return benchSpots;
}

export function nearBenchSpot(x: number, z: number, radius = BENCH_BODY_CLEAR_M): boolean {
  return benchSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < radius);
}
