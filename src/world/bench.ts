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

/** Pfostenmitte auf dem Gehweg, klar innerhalb von Bordstein und Gehwegrand. */
export function binSidewalkOffset(halfWidth: number): number {
  return halfWidth + SIDEWALK_INNER_M + SIDEWALK_WIDTH_M * 0.58;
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
const metal = new THREE.MeshStandardMaterial({ color: 0x6d767e, metalness: 0.42, roughness: 0.4 });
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
export const BIN_RIM_Y = 0.78;
export const BIN_SIDEWALK_LIFT = 0.36;
export const BIN_CAN_OFFSET = 0.3;
export const BIN_BRACKET_Y = 0.62;
export const BIN_CAN_RADIUS = 0.155;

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
  lowerArm: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
} {
  const post = new THREE.CylinderGeometry(0.055, 0.062, BIN_POST_H, 12);
  post.translate(0, BIN_POST_H * 0.5, 0);
  const can = new THREE.CylinderGeometry(BIN_CAN_RADIUS, 0.136, BIN_CAN_H, 16);
  can.translate(BIN_CAN_OFFSET, BIN_CAN_Y, 0);
  const rim = new THREE.TorusGeometry(BIN_CAN_RADIUS, 0.016, 6, 18);
  rim.rotateX(Math.PI / 2);
  rim.translate(BIN_CAN_OFFSET, BIN_RIM_Y, 0);
  const reach = BIN_CAN_OFFSET - BIN_CAN_RADIUS + 0.1;
  const bracket = new THREE.BoxGeometry(reach + 0.08, 0.07, 0.14);
  bracket.translate(reach * 0.5, BIN_BRACKET_Y, 0);
  const lowerArm = new THREE.BoxGeometry(reach + 0.04, 0.045, 0.08);
  lowerArm.translate(reach * 0.5, BIN_CAN_Y - 0.08, 0);
  const collar = new THREE.CylinderGeometry(0.08, 0.08, 0.055, 12);
  collar.translate(0, BIN_POST_H - 0.03, 0);
  const strap = new THREE.BoxGeometry(0.08, 0.26, 0.12);
  strap.translate(BIN_CAN_OFFSET - BIN_CAN_RADIUS + 0.015, BIN_CAN_Y + 0.02, 0);
  return { post, can, rim, bracket, lowerArm, collar, strap };
}

export function litterBinGeometry(): THREE.BufferGeometry {
  const parts = litterBinParts();
  const merged = mergeGeometries(
    [
      paintGeometry(parts.post, 0xb7c0c6),
      paintGeometry(parts.bracket, 0x4e585f),
      paintGeometry(parts.lowerArm, 0x4e585f),
      paintGeometry(parts.collar, 0x4e585f),
      paintGeometry(parts.strap, 0x4e585f),
      paintGeometry(parts.can, 0x2f6a45),
      paintGeometry(parts.rim, 0xe4eaee),
    ],
    false,
  );
  parts.post.dispose();
  parts.can.dispose();
  parts.rim.dispose();
  parts.bracket.dispose();
  parts.lowerArm.dispose();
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
  const lowerArm = new THREE.Mesh(parts.lowerArm, metal);
  const collar = new THREE.Mesh(parts.collar, metal);
  const strap = new THREE.Mesh(parts.strap, metal);
  const can = new THREE.Mesh(parts.can, binMat);
  const rim = new THREE.Mesh(parts.rim, metal);
  bin.add(post, bracket, lowerArm, collar, strap, can, rim);
  mergeMeshesByMaterial(bin);
  bin.userData.keepBatch = true;
  return bin;
}

/** Dieselben Tonnen wie createLitterBin, aber ein Draw pro Material statt zwei pro Tonne. */
export function instanceLitterBins(root: THREE.Object3D): void {
  const bins: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node.name === "litter-bin") bins.push(node);
  });
  if (bins.length === 0) return;

  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<THREE.Material, { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[] }>();
  for (const bin of bins) {
    bin.updateMatrixWorld(true);
    const local = new THREE.Matrix4().multiplyMatrices(inverse, bin.matrixWorld);
    bin.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
      const material = node.material;
      let bucket = buckets.get(material);
      if (!bucket) {
        bucket = { geometry: node.geometry, matrices: [] };
        buckets.set(material, bucket);
      }
      bucket.matrices.push(local.clone());
    });
  }

  for (const bin of bins) bin.parent?.remove(bin);

  for (const [material, bucket] of buckets) {
    const mesh = new THREE.InstancedMesh(bucket.geometry, material, bucket.matrices.length);
    bucket.matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.keepBatch = true;
    mesh.name = "litter-bins";
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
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
