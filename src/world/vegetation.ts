import * as THREE from "three";
import type { AreaFeature, BuildingFeature, RoadFeature } from "../game/worldData";
import { hashString, pointInPolygon, polygonCentroid } from "./geom";
import {
  buildBuildingIndex,
  buildRoadIndex,
  insideBuilding,
  nearRoad,
  plantableAreas,
} from "./spatial";

interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  kind: "leaf" | "pine";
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
    const step = dense ? 7.2 : 13;
    const seed0 = hashString(`${area.kind}:${area.pts[0]?.[0] ?? 0}`);
    for (let z = bounds.minZ; z <= bounds.maxZ; z += step) {
      for (let x = bounds.minX; x <= bounds.maxX; x += step) {
        const jx = x + (hashString(`${x}:${z}:x`) - 0.5) * step * 0.8;
        const jz = z + (hashString(`${x}:${z}:z`) - 0.5) * step * 0.8;
        if (!pointInPolygon(jx, jz, area.pts)) continue;
        if (nearRoad(jx, jz, road.index, road.samples)) continue;
        if (insideBuilding(jx, jz, house.index, house.buildings)) continue;
        if (Math.hypot(jx, jz) < 14) continue;
        const chance = dense ? 0.92 : 0.48;
        if (hashString(`${jx.toFixed(1)}:${jz.toFixed(1)}`) > chance) continue;
        const pine = dense && hashString(`${jz}:${jx}`) > 0.55;
        trees.push({
          x: jx,
          y: sample(jx, jz),
          z: jz,
          scale: 0.85 + hashString(`${jx}:s`) * (dense ? 0.7 : 0.45),
          yaw: seed0 * Math.PI * 2,
          kind: pine ? "pine" : "leaf",
        });
        if (trees.length >= 4300) {
          return trees;
        }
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
      if (traveled < 16) continue;
      traveled = 0;
      const nx = -dz / len;
      const nz = dx / len;
      for (const side of [-1, 1] as const) {
        const jx = b[0] + nx * 8.2 * side;
        const jz = b[1] + nz * 8.2 * side;
        if (nearRoad(jx, jz, road.index, road.samples)) continue;
        if (insideBuilding(jx, jz, house.index, house.buildings)) continue;
        if (hashString(`${jx.toFixed(1)}:${jz.toFixed(1)}:lane`) > 0.55) continue;
        trees.push({
          x: jx,
          y: sample(jx, jz),
          z: jz,
          scale: 0.8 + hashString(`${jx}:lane`) * 0.4,
          yaw: hashString(`${jz}:yaw`) * Math.PI * 2,
          kind: hashString(`${jx}:pine`) > 0.7 ? "pine" : "leaf",
        });
        if (trees.length >= 4300) return trees;
      }
    }
  }
  return trees;
}

function setInstance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, scale: number, yaw: number): void {
  const dummy = new THREE.Object3D();
  dummy.position.set(x, y, z);
  dummy.rotation.y = yaw;
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

export function createVegetation(
  areas: AreaFeature[],
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  sample: (x: number, z: number) => number,
): THREE.Group {
  const trees = scatterTrees(areas, roads, buildings, sample);
  const leaves = trees.filter((tree) => tree.kind === "leaf");
  const pines = trees.filter((tree) => tree.kind === "pine");
  const root = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.4, 6);
  trunkGeo.translate(0, 1.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3b24, roughness: 0.92 });
  const leafTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, leaves.length));
  const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, pines.length));

  const canopyGeo = new THREE.IcosahedronGeometry(1.15, 1);
  canopyGeo.translate(0, 2.95, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x3f7a32, roughness: 0.86 });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, leaves.length));
  const canopyGeoB = new THREE.IcosahedronGeometry(1.05, 1);
  canopyGeoB.translate(0.85, 3.45, 0.25);
  const canopyMatB = new THREE.MeshStandardMaterial({ color: 0x4d8a38, roughness: 0.84 });
  const canopiesB = new THREE.InstancedMesh(canopyGeoB, canopyMatB, Math.max(1, leaves.length));
  const canopyGeoC = new THREE.IcosahedronGeometry(0.9, 1);
  canopyGeoC.translate(-0.8, 3.65, -0.3);
  const canopyMatC = new THREE.MeshStandardMaterial({ color: 0x356c2c, roughness: 0.86 });
  const canopiesC = new THREE.InstancedMesh(canopyGeoC, canopyMatC, Math.max(1, leaves.length));

  const pineGeo = new THREE.ConeGeometry(1.45, 3.2, 7);
  pineGeo.translate(0, 2.7, 0);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2b5a34, roughness: 0.88 });
  const pineTops = new THREE.InstancedMesh(pineGeo, pineMat, Math.max(1, pines.length));
  const pineGeoB = new THREE.ConeGeometry(1.05, 2.6, 7);
  pineGeoB.translate(0, 4.15, 0);
  const pineTopsB = new THREE.InstancedMesh(pineGeoB, pineMat, Math.max(1, pines.length));
  const pineGeoC = new THREE.ConeGeometry(0.7, 2.1, 7);
  pineGeoC.translate(0, 5.35, 0);
  const pineTopsC = new THREE.InstancedMesh(pineGeoC, pineMat, Math.max(1, pines.length));

  leaves.forEach((tree, i) => {
    setInstance(leafTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(canopies, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(canopiesB, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(canopiesC, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });
  pines.forEach((tree, i) => {
    setInstance(pineTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(pineTops, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(pineTopsB, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(pineTopsC, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });

  const leafMeshes = [leafTrunks, canopies, canopiesB, canopiesC];
  const pineMeshes = [pineTrunks, pineTops, pineTopsB, pineTopsC];
  for (const mesh of leafMeshes) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = leaves.length;
    root.add(mesh);
  }
  for (const mesh of pineMeshes) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = pines.length;
    root.add(mesh);
  }
  return root;
}

export function createStreetFurniture(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
): THREE.Group {
  const lamps: { x: number; y: number; z: number }[] = [];
  const posts: { x: number; y: number; z: number; yaw: number }[] = [];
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
        posts.push({ x: b[0] - nx * 3.4, y: sample(b[0] - nx * 3.4, b[1] - nz * 3.4), z: b[1] - nz * 3.4, yaw: Math.atan2(dx, dz) });
      }
    }
  }

  const root = new THREE.Group();
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6);
  poleGeo.translate(0, 2.2, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f44, metalness: 0.4, roughness: 0.45 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, lamps.length));
  const headGeo = new THREE.SphereGeometry(0.16, 8, 8);
  headGeo.translate(0, 4.45, 0);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0xffe2a0, emissiveIntensity: 0.55 });
  const heads = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, lamps.length));
  lamps.forEach((lamp, i) => {
    setInstance(poles, i, lamp.x, lamp.y, lamp.z, 1, 0);
    setInstance(heads, i, lamp.x, lamp.y, lamp.z, 1, 0);
  });
  poles.count = lamps.length;
  heads.count = lamps.length;
  poles.castShadow = true;
  root.add(poles, heads);

  const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5);
  postGeo.translate(0, 0.45, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, posts.length));
  posts.forEach((post, i) => setInstance(postMesh, i, post.x, post.y, post.z, 1, post.yaw));
  postMesh.count = posts.length;
  root.add(postMesh);
  return root;
}
