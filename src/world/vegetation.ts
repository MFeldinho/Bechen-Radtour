import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AreaFeature, BuildingFeature, RoadFeature } from "../game/worldData";
import { hashString, pointInPolygon, polygonCentroid } from "./geom";
import { buildBuildingIndex, buildRoadIndex, insideBuilding, nearRoad, plantableAreas } from "./spatial";
import { pbrMaterial, type WorldTextures } from "./textures";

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

const LEAF_TINTS = [0xd5e6c4, 0xc5d8b0, 0xdce8c8, 0xb7cfa4];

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
    [18, -8, "leaf"],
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

function leafMaterial(map: THREE.Texture, color: number, sway: number) {
  const material = new THREE.MeshStandardMaterial({
    map,
    color,
    alphaTest: 0.45,
    alphaToCoverage: true,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });
  return enableSway(material, sway);
}

function makeLeafCards(count: number, radius: number, y0: number, y1: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const addCard = (
    ox: number,
    y: number,
    oz: number,
    cx: number,
    cz: number,
    upx: number,
    upy: number,
    upz: number,
    w: number,
    h: number,
  ) => {
    const base = positions.length / 3;
    const corners: Array<[number, number]> = [
      [-w, -h * 0.46],
      [w, -h * 0.46],
      [w, h * 0.54],
      [-w, h * 0.54],
    ];
    for (const [lx, ly] of corners) {
      positions.push(ox + cx * lx + upx * ly, y + upy * ly, oz + cz * lx + upz * ly);
      normals.push(cz * 0.55, 0.72, -cx * 0.55);
      uvs.push(lx > 0 ? 1 : 0, ly > 0 ? 1 : 0);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (i % 3) * 0.27;
    const tilt = ((i % 5) - 2) * 0.16;
    const y = y0 + ((i * 0.41) % 1) * (y1 - y0);
    const ox = Math.cos(yaw * 1.7) * radius * 0.34;
    const oz = Math.sin(yaw * 1.3) * radius * 0.34;
    const w = radius * (0.78 + (i % 4) * 0.06);
    const h = radius * (0.82 + (i % 3) * 0.08);
    const cx = Math.cos(yaw);
    const cz = Math.sin(yaw);
    addCard(ox, y, oz, cx, cz, -cz * Math.sin(tilt), Math.cos(tilt), cx * Math.sin(tilt), w, h);
  }
  for (let i = 0; i < 6; i++) {
    const y = y0 + 0.28 + (i / 5) * (y1 - y0 - 0.4);
    const w = radius * (0.98 - i * 0.05);
    addCard(0, y, 0, 1, 0, 0, 0, 1, w, w * 0.78);
    addCard(0, y + 0.08, 0, 0, 1, 0, 0, 1, w * 0.92, w * 0.7);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeNeedleLayers(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let layer = 0; layer < 8; layer++) {
    const y = 1.15 + layer * 0.62;
    const radius = 1.88 - layer * 0.2;
    for (let k = 0; k < 6; k++) {
      const yaw = (k / 6) * Math.PI * 2 + layer * 0.18;
      const cx = Math.cos(yaw);
      const cz = Math.sin(yaw);
      const droop = 0.18 + layer * 0.02;
      const base = positions.length / 3;
      const corners: Array<[number, number]> = [
        [-radius, -0.08],
        [radius, -0.08],
        [radius * 0.12, 1.05],
        [-radius * 0.12, 1.05],
      ];
      for (const [lx, ly] of corners) {
        positions.push(cx * lx, y + ly - Math.abs(lx) * droop, cz * lx);
        normals.push(cz, 0.55, -cx);
        uvs.push(lx > 0 ? 1 : 0, ly > 0 ? 1 : 0);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function curvedTrunk(): THREE.BufferGeometry {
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
  textures: WorldTextures,
): VegetationRig {
  const trees = scatterTrees(areas, roads, buildings, sample);
  const leaves = trees.filter((tree) => tree.kind === "leaf");
  const pines = trees.filter((tree) => tree.kind === "pine");
  const bushes = trees.filter((tree) => tree.kind === "bush");
  const group = new THREE.Group();
  group.userData.treeTotal = trees.length;
  group.userData.firstTree = trees[0] ?? null;
  const swayUniforms: { uTime: { value: number } }[] = [];

  const bark = pbrMaterial(textures.bark, { roughness: 0.92 });
  const leafTrunks = new THREE.InstancedMesh(curvedTrunk(), bark, Math.max(1, leaves.length));
  const pineTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.17, 2.6, 8).translate(0, 1.3, 0),
    bark,
    Math.max(1, pines.length),
  );
  const branches = new THREE.InstancedMesh(branchGeometry(), bark, Math.max(1, leaves.length));

  const leafMats = LEAF_TINTS.map((tint) => leafMaterial(textures.leaf, tint, 0.045));
  leafMats.forEach((entry) => swayUniforms.push(entry.uniforms));
  const canopyGeo = makeLeafCards(16, 2.4, 2.4, 5.7);
  const canopies = leafMats.map((entry, index) => {
    const subset = leaves.filter((tree) => tree.tint === index);
    const mesh = new THREE.InstancedMesh(canopyGeo, entry.material, Math.max(1, subset.length));
    subset.forEach((tree, i) => setInstance(mesh, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw));
    mesh.count = subset.length;
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: textures.leaf,
      alphaTest: 0.45,
    });
    finishInstanced(mesh, group);
    return mesh;
  });

  const needle = leafMaterial(textures.needle, 0xb7d0a8, 0.03);
  swayUniforms.push(needle.uniforms);
  const pineTops = new THREE.InstancedMesh(makeNeedleLayers(), needle.material, Math.max(1, pines.length));
  pineTops.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.needle,
    alphaTest: 0.45,
  });

  const hedge = leafMaterial(textures.hedge, 0xc5d8b0, 0.02);
  swayUniforms.push(hedge.uniforms);
  const bushMesh = new THREE.InstancedMesh(makeLeafCards(10, 1.05, 0.22, 1.35), hedge.material, Math.max(1, bushes.length));
  bushMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.hedge,
    alphaTest: 0.45,
  });

  leaves.forEach((tree, i) => {
    setInstance(leafTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(branches, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });
  pines.forEach((tree, i) => {
    setInstance(pineTrunks, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
    setInstance(pineTops, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw);
  });
  bushes.forEach((tree, i) => setInstance(bushMesh, i, tree.x, tree.y, tree.z, tree.scale, tree.yaw));

  for (const mesh of [leafTrunks, pineTrunks, branches, pineTops, bushMesh]) {
    finishInstanced(mesh, group);
  }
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
        benches.push({
          x: b[0] + nx * 4.4,
          y: sample(b[0] + nx * 4.4, b[1] + nz * 4.4),
          z: b[1] + nz * 4.4,
          yaw: Math.atan2(dx, dz),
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
  poles.castShadow = true;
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

  const seatGeo = new THREE.BoxGeometry(1.4, 0.08, 0.42);
  seatGeo.translate(0, 0.46, 0);
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.78 });
  const seats = new THREE.InstancedMesh(seatGeo, wood, Math.max(1, benches.length));
  const backGeo = new THREE.BoxGeometry(1.4, 0.38, 0.06);
  backGeo.translate(0, 0.7, -0.2);
  const backs = new THREE.InstancedMesh(backGeo, wood, Math.max(1, benches.length));
  const legGeo = new THREE.BoxGeometry(0.08, 0.42, 0.08);
  legGeo.translate(0, 0.21, 0);
  const legs = new THREE.InstancedMesh(legGeo, wood, Math.max(1, benches.length * 2));
  benches.forEach((bench, i) => {
    setInstance(seats, i, bench.x, bench.y, bench.z, 1, bench.yaw);
    setInstance(backs, i, bench.x, bench.y, bench.z, 1, bench.yaw);
    setInstance(legs, i * 2, bench.x, bench.y, bench.z, 1, bench.yaw);
    setInstance(legs, i * 2 + 1, bench.x, bench.y, bench.z, 1, bench.yaw);
  });
  seats.count = benches.length;
  backs.count = benches.length;
  legs.count = benches.length * 2;
  seats.computeBoundingSphere();
  backs.computeBoundingSphere();
  legs.computeBoundingSphere();
  seats.frustumCulled = false;
  backs.frustumCulled = false;
  legs.frustumCulled = false;
  seats.castShadow = true;
  backs.castShadow = true;
  root.add(seats, backs, legs);
  return root;
}
