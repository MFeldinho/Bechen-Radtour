import * as THREE from "three";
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
const metal = new THREE.MeshStandardMaterial({ color: 0x4d555c, metalness: 0.42, roughness: 0.4 });
const binMat = new THREE.MeshStandardMaterial({ color: 0x3d4a42, roughness: 0.58 });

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

export function createLitterBin(): THREE.Group {
  const bin = new THREE.Group();
  bin.name = "litter-bin";
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.92, 8), metal);
  post.position.y = 0.46;
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.42, 12), binMat);
  can.position.y = 0.62;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 14), metal);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.84;
  bin.add(post, can, rim);
  mergeMeshesByMaterial(bin);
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
