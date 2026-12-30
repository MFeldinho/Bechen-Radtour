import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AreaFeature, BuildingFeature, RoadFeature } from "../game/worldData";
import { hashString, pointInPolygon, polygonCentroid } from "./geom";
import { mergeMeshesByMaterial } from "./merge";
import {
  benchOffsetFromRoad,
  benchYawAlongRoad,
  createParkBench,
  registerBenchSpot,
  roadHasParkingFurniture,
  roadYawFromDelta,
} from "./bench";
import { collectRoadSamples, onCarriageway, roadHalfWidth } from "./roadside";
import { buildBuildingIndex, buildRoadIndex, insideBuilding, nearRoad, plantableAreas } from "./spatial";

interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  kind: "leaf" | "pine" | "bush";
  tint: number;
}

export interface VegetationRig {
  group: THREE.Group;
  update: (time: number) => void;
}

const LEAF_COLORS = [0x3f5130, 0x354628, 0x4a5836, 0x2f4026];
const ISLAND_X = 19.68;
const ISLAND_Z = -13.03;

function blocksLandmarkView(x: number, z: number): boolean {
  if (Math.hypot(x - ISLAND_X, z - ISLAND_Z) < 8.4) return true;
  if (Math.hypot(x + 136.14, z + 16.08) < 24) return true;
  if (Math.hypot(x + 117.98, z + 26.57) < 22) return true;
  if (Math.hypot(x + 80, z + 0.4) < 14) return true;
  // Krone hinter dem Kirchwegweiser wirkt in der Fassadenansicht wie schwebend.
  if (Math.hypot(x + 131.5, z - 12.1) < 7.5) return true;
  if (Math.hypot(x + 155.8, z - 17.3) < 6.5) return true;
  const ax = -80;
  const az = -0.4;
  const bx = -128;
  const bz = -16;
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
  const px = ax + dx * t;
  const pz = az + dz * t;
  return t > 0.02 && Math.hypot(x - px, z - pz) < 22;
}

function areaBounds(pts: [number, number][]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of pts) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

export function scatterTrees(
  areas: AreaFeature[],
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  sample: (x: number, z: number) => number,
): TreeInstance[] {
  const road = buildRoadIndex(roads);
  const house = buildBuildingIndex(buildings);
  const trees: TreeInstance[] = [];
  const plantable = plantableAreas(areas);

  for (const area of plantable) {
    const bounds = areaBounds(area.pts);
    const dense = area.kind === "forest" || area.kind === "wood" || area.kind === "scrub";
    const step = dense ? 6.4 : 12.5;
    for (let z = bounds.minZ; z <= bounds.maxZ; z += step) {
      for (let x = bounds.minX; x <= bounds.maxX; x += step) {
        const jx = x + (hashString(`${x}:${z}:x`) - 0.5) * step * 0.85;
        const jz = z + (hashString(`${x}:${z}:z`) - 0.5) * step * 0.85;
        if (!pointInPolygon(jx, jz, area.pts)) continue;
        if (nearRoad(jx, jz, road.index, road.samples)) continue;
        if (insideBuilding(jx, jz, house.index, house.buildings)) continue;
        if (Math.hypot(jx, jz) < 9) continue;
        if (blocksLandmarkView(jx, jz)) continue;
        const chance = dense ? 0.94 : 0.42;
        if (hashString(`${jx.toFixed(1)}:${jz.toFixed(1)}`) > chance) continue;
        const pine = dense && hashString(`${jz}:${jx}`) > 0.52;
        const bush = !dense && hashString(`${jx}:bush`) > 0.78;
        trees.push({
          x: jx,
          y: sample(jx, jz),
          z: jz,
          scale: bush ? 0.85 + hashString(`${jx}:s`) * 0.45 : 1.35 + hashString(`${jx}:s`) * (dense ? 0.95 : 0.55),
          yaw: hashString(`${jx}:yaw`) * Math.PI * 2,
          kind: bush ? "bush" : pine ? "pine" : "leaf",
          tint: Math.min(3, Math.floor(hashString(`${jz}:tint`) * 4)),
        });
      }
    }
  }

  for (const feature of roads) {
    if (!["primary", "secondary", "tertiary", "residential", "unclassified"].includes(feature.type)) continue;
    let traveled = 0;
    for (let i = 1; i < feature.pts.length; i++) {
      const a = feature.pts[i - 1]!;
      const b = feature.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      traveled += len;
      const villageRoad = Math.hypot(b[0], b[1]) < 320;
      if (traveled < (villageRoad ? 11 : 16)) continue;
      traveled = 0;
      const nx = -dz / len;
      const nz = dx / len;
      for (const side of [-1, 1] as const) {
        const jx = b[0] + nx * 8.4 * side;
        const jz = b[1] + nz * 8.4 * side;
        if (nearRoad(jx, jz, road.index, road.samples)) continue;
        if (insideBuilding(jx, jz, house.index, house.buildings)) continue;
        if (blocksLandmarkView(jx, jz)) continue;
        if (hashString(`${jx.toFixed(1)}:${jz.toFixed(1)}:lane`) > (villageRoad ? 0.72 : 0.48)) continue;
        const hedge = hashString(`${jx}:hedge`) > 0.62;
        trees.push({
          x: jx,
          y: sample(jx, jz),
          z: jz,
          scale: hedge ? 0.7 : 0.85 + hashString(`${jx}:lane`) * 0.4,
          yaw: hashString(`${jz}:yaw`) * Math.PI * 2,
          kind: hedge ? "bush" : hashString(`${jx}:pine`) > 0.78 ? "pine" : "leaf",
          tint: Math.min(3, Math.floor(hashString(`${jz}:tint`) * 4)),
        });
      }
    }
  }
  const showcase: Array<[number, number, "leaf" | "pine"]> = [
    [-11, 16, "leaf"],
    [14, 18, "leaf"],
    [-16, 4, "pine"],
    [28, -4, "leaf"],
    [-8, -14, "leaf"],
    [22, 28, "pine"],
    [-22, 30, "leaf"],
    [9, 46, "leaf"],
    [-66, -12, "leaf"],
    [-70, 4, "leaf"],
    [-82, -8, "pine"],
    [-74, -16, "leaf"],
    [-86, -8, "leaf"],
    [-108, 8, "leaf"],
    [-58, -4, "leaf"],
    [-74, 8, "pine"],
  ];
  for (const [x, z, kind] of showcase) {
    if (nearRoad(x, z, road.index, road.samples)) continue;
    if (insideBuilding(x, z, house.index, house.buildings)) continue;
    if (blocksLandmarkView(x, z)) continue;
    trees.push({
      x,
      y: sample(x, z),
      z,
      scale: 1.55,
      yaw: hashString(`${x}:${z}:show`) * Math.PI * 2,
      kind,
      tint: 1,
    });
  }
  if (trees.length > 5800) {
    const near = trees.filter((tree) => Math.hypot(tree.x, tree.z) < 420);
    const far = trees.filter((tree) => Math.hypot(tree.x, tree.z) >= 420);
    const kept = near.slice(0, 2800);
    const room = Math.max(0, 5600 - kept.length);
    const stride = far.length / Math.max(1, room);
    for (let i = 0; i < room && far.length > 0; i++) {
      const tree = far[Math.min(far.length - 1, Math.floor(i * stride))];
      if (tree) kept.push(tree);
    }
    return kept;
  }
  return trees;
}

function setInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  scale: number,
  yaw: number,
): void {
  const dummy = new THREE.Object3D();
  dummy.position.set(x, y, z);
  dummy.rotation.y = yaw;
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function enableSway(
  material: THREE.MeshStandardMaterial,
  amount: number,
): { material: THREE.MeshStandardMaterial; uniforms: { uTime: { value: number } } } {
  const uniforms = { uTime: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSway = { value: amount };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uSway;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float sway = sin(uTime * 1.3 + transformed.x * 0.4 + transformed.z * 0.3) * uSway * max(transformed.y, 0.0);
transformed.x += sway;
transformed.z += sway * 0.45;`,
      );
  };
  material.customProgramCacheKey = () => `sway-${amount}`;
  return { material, uniforms };
}

function foliageMaterial(color: number, sway: number) {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  return enableSway(material, sway);
}

function organicBlob(radius: number, detail: number, seed: number, squashY: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const wobble =
        1 +
        0.12 * Math.sin(x * 2.4 + seed) * Math.cos(z * 2.1 + seed * 0.6) +
        0.08 * Math.sin(y * 3.3 + seed * 1.4);
      pos.setXYZ(i, x * wobble, y * wobble * squashY, z * wobble);
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

function mergeParts(parts: THREE.BufferGeometry[], label: string): THREE.BufferGeometry {
  const ready = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of parts) part.dispose();
  for (const part of ready) {
    if (!parts.includes(part)) part.dispose();
  }
  if (!merged) {
    throw new Error(`${label} konnte nicht zusammengeführt werden.`);
  }
  merged.computeVertexNormals();
  return merged;
}

function makeLeafCanopy(): THREE.BufferGeometry {
  const clusters: Array<[number, number, number, number, number]> = [
    [0, 4.15, 0, 1.55, 0.2],
    [0.95, 3.55, 0.35, 1.22, 1.1],
    [-0.88, 3.62, -0.28, 1.18, 2.0],
    [0.28, 3.35, -0.92, 1.12, 2.8],
    [-0.22, 4.85, 0.42, 1.05, 3.6],
    [0.55, 4.55, -0.48, 0.92, 4.4],
    [-0.62, 2.95, 0.7, 0.86, 5.2],
    [0.78, 3.05, -0.62, 0.8, 6.1],
  ];
  const parts = clusters.map(([x, y, z, radius, seed]) => {
    const blob = organicBlob(radius, 1, seed, 0.86);
    blob.translate(x, y, z);
    return blob;
  });
  return mergeParts(parts, "Laubkrone");
}

export function leafCanopyFaceCount(): number {
  const geometry = makeLeafCanopy();
  const faces = geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3;
  geometry.dispose();
  return faces;
}

function makeBushCanopy(): THREE.BufferGeometry {
  const clusters: Array<[number, number, number, number, number]> = [
    [0, 0.72, 0, 0.62, 0.4],
    [0.38, 0.58, 0.16, 0.46, 1.3],
    [-0.34, 0.55, -0.12, 0.44, 2.2],
    [0.05, 0.95, -0.22, 0.38, 3.1],
  ];
  const parts = clusters.map(([x, y, z, radius, seed]) => {
    const blob = organicBlob(radius, 0, seed, 0.78);
    blob.translate(x, y, z);
    return blob;
  });
  return mergeParts(parts, "Strauchkrone");
}

function makePineCrown(): THREE.BufferGeometry {
  const layers: Array<[number, number, number]> = [
    [1.28, 2.05, 2.15],
    [2.45, 1.72, 2.05],
    [3.55, 1.38, 1.9],
    [4.55, 1.02, 1.7],
    [5.45, 0.62, 1.45],
  ];
  const parts = layers.map(([y, radius, height], index) => {
    const cone = new THREE.ConeGeometry(radius, height, 9, 1);
    cone.translate(0, y + height * 0.42, 0);
    const pos = cone.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const wobble = 1 + 0.04 * Math.sin(x * 3.2 + index) * Math.cos(z * 2.6);
        pos.setX(i, x * wobble);
        pos.setZ(i, z * wobble);
      }
      pos.needsUpdate = true;
    }
    cone.computeVertexNormals();
    return cone;
  });
  return mergeParts(parts, "Tannenkrone");
}

export function leafTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.15, 0.3, 3.35, 10, 6);
  geo.translate(0, 1.68, 0);
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setX(i, pos.getX(i) + Math.sin(y * 0.55) * 0.1);
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

export function pineTrunkGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.09, 0.16, 1.35, 8).translate(0, 0.68, 0);
}

function branchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (yaw: number, y: number, len: number, rise: number) => {
    const geo = new THREE.CylinderGeometry(0.035, 0.07, len, 6, 1);
    geo.translate(0, len * 0.5, 0);
    geo.rotateZ(Math.PI / 2 - rise);
    geo.rotateY(yaw);
    geo.translate(0, y, 0);
    parts.push(geo);
  };
  add(0.3, 2.15, 1.25, 0.42);
  add(2.05, 2.4, 1.15, 0.5);
  add(3.75, 2.62, 1.05, 0.38);
  add(5.15, 2.25, 1.2, 0.46);
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) {
    throw new Error("Astgeometrie konnte nicht zusammengeführt werden.");
  }
  merged.computeVertexNormals();
  return merged;
}

function finishInstanced(mesh: THREE.InstancedMesh, group: THREE.Group): void {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.computeBoundingBox();
  mesh.frustumCulled = false;
  group.add(mesh);
}

export function createVegetation(
  areas: AreaFeature[],
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  sample: (x: number, z: number) => number,
): VegetationRig {
  const trees = scatterTrees(areas, roads, buildings, sample);
  const leaves = trees.filter((tree) => tree.kind === "leaf");
  const pines = trees.filter((tree) => tree.kind === "pine");
  const bushes = trees.filter((tree) => tree.kind === "bush");
  const group = new THREE.Group();
  group.userData.treeTotal = trees.length;
  group.userData.firstTree = trees[0] ?? null;
  group.userData.trees = trees.map((tree) => ({ x: tree.x, y: tree.y, z: tree.z, scale: tree.scale, kind: tree.kind }));
  const swayUniforms: { uTime: { value: number } }[] = [];

  const bark = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9, metalness: 0.02 });
  const leafTrunks = new THREE.InstancedMesh(leafTrunkGeometry(), bark, Math.max(1, leaves.length));
  const pineTrunks = new THREE.InstancedMesh(pineTrunkGeometry(), bark, Math.max(1, pines.length));
  const branches = new THREE.InstancedMesh(branchGeometry(), bark, Math.max(1, leaves.length));

  const leafMats = LEAF_COLORS.map((tint) => foliageMaterial(tint, 0.04));
  leafMats.forEach((entry) => swayUniforms.push(entry.uniforms));
  const canopyGeo = makeLeafCanopy();
  const canopies = leafMats.map((entry, index) => {
    const subset = leaves.filter((tree) => tree.tint === index);
    const mesh = new THREE.InstancedMesh(canopyGeo, entry.material, Math.max(1, subset.length));
    subset.forEach((tree, i) => setInstance(mesh, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw));
    mesh.count = subset.length;
    mesh.name = "tree";
    finishInstanced(mesh, group);
    return mesh;
  });

  const needle = foliageMaterial(0x2c4a38, 0.028);
  swayUniforms.push(needle.uniforms);
  const pineTops = new THREE.InstancedMesh(makePineCrown(), needle.material, Math.max(1, pines.length));

  const hedge = foliageMaterial(0x5d9a4e, 0.018);
  swayUniforms.push(hedge.uniforms);
  const bushMesh = new THREE.InstancedMesh(makeBushCanopy(), hedge.material, Math.max(1, bushes.length));

  leaves.forEach((tree, i) => {
    setInstance(leafTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(branches, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });
  pines.forEach((tree, i) => {
    setInstance(pineTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(pineTops, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });
  bushes.forEach((tree, i) => setInstance(bushMesh, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw));

  for (const mesh of [leafTrunks, pineTrunks, branches, pineTops]) {
    mesh.name = "tree";
    finishInstanced(mesh, group);
  }
  bushMesh.name = "bush";
  finishInstanced(bushMesh, group);
  leafTrunks.count = leaves.length;
  branches.count = leaves.length;
  pineTrunks.count = pines.length;
  pineTops.count = pines.length;
  bushMesh.count = bushes.length;
  void canopies;

  return {
    group,
    update(time: number) {
      for (const uniform of swayUniforms) {
        uniform.uTime.value = time;
      }
    },
  };
}

export function createStreetFurniture(roads: RoadFeature[], sample: (x: number, z: number) => number): THREE.Group {
  const lamps: { x: number; y: number; z: number }[] = [];
  const posts: { x: number; y: number; z: number; yaw: number }[] = [];
  const benches: { x: number; y: number; z: number; yaw: number }[] = [];
  const walkSamples = collectRoadSamples(roads, 280);
  for (const road of roads) {
    const named = (road.name ?? "").includes("Kölner");
    const village = Math.abs(polygonCentroid(road.pts).x) < 280 && Math.abs(polygonCentroid(road.pts).z) < 280;
    if (!(named || (village && (road.type === "residential" || road.type === "primary")))) {
      continue;
    }
    let traveled = 0;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      traveled += len;
      if (traveled < 26) continue;
      traveled = 0;
      const nx = -dz / (len || 1);
      const nz = dx / (len || 1);
      const x = b[0] + nx * 3.6;
      const z = b[1] + nz * 3.6;
      lamps.push({ x, y: sample(x, z), z });
      if (road.type === "primary" || road.type === "secondary") {
        posts.push({
          x: b[0] - nx * 3.4,
          y: sample(b[0] - nx * 3.4, b[1] - nz * 3.4),
          z: b[1] - nz * 3.4,
          yaw: Math.atan2(dx, dz),
        });
      }
      if (village && hashString(`${x}:${z}:bench`) > 0.82) {
        const offset = benchOffsetFromRoad(roadHalfWidth(road.type), roadHasParkingFurniture(road.type, road.name ?? ""));
        const bx = b[0] + nx * offset;
        const bz = b[1] + nz * offset;
        if (onCarriageway(walkSamples, bx, bz, 0.4)) continue;
        benches.push({
          x: bx,
          y: sample(bx, bz),
          z: bz,
          yaw: roadYawFromDelta(dx, dz),
        });
      }
    }
  }

  const root = new THREE.Group();
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.08, 4.6, 8);
  poleGeo.translate(0, 2.3, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f44, metalness: 0.55, roughness: 0.38 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, lamps.length));
  const armGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6);
  armGeo.rotateZ(Math.PI / 2);
  armGeo.translate(0.28, 4.45, 0);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, Math.max(1, lamps.length));
  const headGeo = new THREE.SphereGeometry(0.13, 10, 8);
  headGeo.translate(0.58, 4.38, 0);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c2,
    emissive: 0xffe2a0,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const heads = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, lamps.length));
  lamps.forEach((lamp, i) => {
    setInstance(poles, i, lamp.x, lamp.y, lamp.z, 1, 0);
    setInstance(arms, i, lamp.x, lamp.y, lamp.z, 1, 0);
    setInstance(heads, i, lamp.x, lamp.y, lamp.z, 1, 0);
  });
  poles.count = lamps.length;
  arms.count = lamps.length;
  heads.count = lamps.length;
  poles.computeBoundingSphere();
  arms.computeBoundingSphere();
  heads.computeBoundingSphere();
  poles.frustumCulled = false;
  arms.frustumCulled = false;
  heads.frustumCulled = false;
  poles.castShadow = false;
  root.add(poles, arms, heads);

  const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.95, 6);
  postGeo.translate(0, 0.48, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.45 });
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, posts.length));
  const capGeo = new THREE.BoxGeometry(0.08, 0.18, 0.04);
  capGeo.translate(0, 0.92, 0);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.4 });
  const caps = new THREE.InstancedMesh(capGeo, capMat, Math.max(1, posts.length));
  posts.forEach((post, i) => {
    setInstance(postMesh, i, post.x, post.y, post.z, 1, post.yaw);
    setInstance(caps, i, post.x, post.y, post.z, 1, post.yaw);
  });
  postMesh.count = posts.length;
  caps.count = posts.length;
  postMesh.computeBoundingSphere();
  caps.computeBoundingSphere();
  postMesh.frustumCulled = false;
  caps.frustumCulled = false;
  root.add(postMesh, caps);

  const benchRoot = new THREE.Group();
  for (const spot of benches) {
    const bench = createParkBench();
    bench.position.set(spot.x, spot.y, spot.z);
    bench.rotation.y = benchYawAlongRoad(spot.yaw);
    benchRoot.add(bench);
    registerBenchSpot(spot.x, spot.z);
  }
  mergeMeshesByMaterial(benchRoot);
  root.add(benchRoot);
  root.userData.benches = benches.map((spot) => ({ x: spot.x, y: spot.y, z: spot.z }));
  root.userData.posts = posts.map((post) => ({ x: post.x, y: post.y, z: post.z }));
  return root;
}
