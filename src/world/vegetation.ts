import * as THREE from "three";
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
import { loadTreeAtlas, loadTreeModels, sourceTreeGeometry, type LodName, type TreeKind } from "./treeModels";
import { lodLevel, packTreeInstances, TREE_LOD, treeRebuildNeeded } from "./treeLod";

export type { LodName, TreeKind };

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
  update: (time: number, view?: { x: number; z: number; phone: boolean }) => void;
  addGardenTrees: (trees: { x: number; y: number; z: number; s: number }[]) => void;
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
  material.customProgramCacheKey = () => `sway-bark-${amount}`;
  return { material, uniforms };
}

interface PlantedTree {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  scaleY: number;
  yaw: number;
  kind: TreeKind;
  color: THREE.Color;
  lod: LodName;
}

function foliageAttribute(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute("_foliage") ?? geometry.getAttribute("foliage");
  if (!attribute) throw new Error("Laubmarkierung fehlt");
  return attribute as THREE.BufferAttribute;
}

function crownMinY(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute("position");
  const foliage = foliageAttribute(geometry);
  let min = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (foliage.getX(i) > 0.5) min = Math.min(min, position.getY(i));
  }
  return Number.isFinite(min) ? min : 0;
}

function copyTriangles(source: THREE.BufferGeometry, keep: (index: number) => boolean): THREE.BufferGeometry {
  const position = source.getAttribute("position");
  const normal = source.getAttribute("normal");
  const uv = source.getAttribute("uv");
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const triangles = Math.floor(position.count / 3);
  for (let t = 0; t < triangles; t++) {
    const a = t * 3;
    if (!keep(a) || !keep(a + 1) || !keep(a + 2)) continue;
    for (let k = 0; k < 3; k++) {
      const i = a + k;
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      if (normal) normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  if (uvs.length) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingBox();
  return geometry;
}

function trunkStub(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.02, 0, -0.02, 0.02, 0, -0.02, 0, 0.02, 0], 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0.05, 0.5, 0.06, 0.5, 0.055, 0.51], 2));
  geometry.computeBoundingBox();
  return geometry;
}

export function treeTrunkGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const source = sourceTreeGeometry(kind, lod);
  const foliage = foliageAttribute(source);
  const position = source.getAttribute("position");
  const crown = crownMinY(source);
  const trunk = copyTriangles(source, (index) => foliage.getX(index) <= 0.5 && position.getY(index) <= crown + 1.15);
  if ((trunk.getAttribute("position")?.count ?? 0) === 0) {
    trunk.dispose();
    return trunkStub();
  }
  return trunk;
}

export function treeCrownGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const source = sourceTreeGeometry(kind, lod);
  const foliage = foliageAttribute(source);
  return copyTriangles(source, (index) => foliage.getX(index) > 0.5);
}

export function treeModelGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const geometry = sourceTreeGeometry(kind, lod).clone();
  geometry.computeBoundingBox();
  return geometry;
}

function geometrySize(geometry: THREE.BufferGeometry): { height: number; width: number } {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  return {
    height: box.max.y - Math.min(0, box.min.y),
    width: Math.max(box.max.x - box.min.x, box.max.z - box.min.z),
  };
}

export function treeModelSize(kind: TreeKind, lod: LodName): { height: number; width: number } {
  const geometry = treeModelGeometry(kind, lod);
  const size = geometrySize(geometry);
  geometry.dispose();
  return size;
}

const MAIN_GARDEN = { height: 2.1379, width: 1.3551 };
const PREVIOUS_SIZE = {
  leaf: { height: 6.434046268463135, width: 6.338085889816284 },
  pine: { height: 6.876120090484619, width: 3.8292853832244873 },
  bush: { height: 1.6779295265674592, width: 2.5064570903778076 },
};

export function treeFitScale(kind: TreeKind): number {
  const size = treeModelSize(kind, "nah");
  const previous = PREVIOUS_SIZE[kind];
  return Math.min(previous.height / size.height, previous.width / size.width);
}

export function gardenTreeScales(scale: number): { xz: number; y: number } {
  const size = treeModelSize("leaf", "nah");
  const uniform = (MAIN_GARDEN.height / size.height) * scale;
  return { xz: uniform, y: uniform };
}

export function gardenTreeSize(scale: number): { height: number; width: number } {
  const size = treeModelSize("leaf", "nah");
  const garden = gardenTreeScales(scale);
  return { height: size.height * garden.y, width: size.width * garden.xz };
}

export function trunkStandsOnGround(geometry: THREE.BufferGeometry): boolean {
  geometry.computeBoundingBox();
  return Math.abs(geometry.boundingBox?.min.y ?? 99) < 0.05;
}

export function crownSitsOnTrunk(crown: THREE.BufferGeometry, trunk: THREE.BufferGeometry): boolean {
  crown.computeBoundingBox();
  trunk.computeBoundingBox();
  const crownBottom = crown.boundingBox?.min.y ?? 99;
  const trunkTop = trunk.boundingBox?.max.y ?? 0;
  return crownBottom <= trunkTop + 0.02 && crownBottom >= trunkTop - 1.2;
}

export async function createVegetation(
  areas: AreaFeature[],
  roads: RoadFeature[],
  buildings: BuildingFeature[],
  sample: (x: number, z: number) => number,
): Promise<VegetationRig> {
  await loadTreeModels();
  const trees = scatterTrees(areas, roads, buildings, sample);
  const group = new THREE.Group();
  group.userData.treeTotal = trees.length;
  group.userData.firstTree = trees[0] ?? null;
  group.userData.trees = trees.map((tree) => ({ x: tree.x, y: tree.y, z: tree.z, scale: tree.scale, kind: tree.kind }));
  group.userData.lodNearM = TREE_LOD.nearM;
  group.userData.lodFarM = TREE_LOD.farM;
  group.userData.lodHysteresisM = TREE_LOD.farM - TREE_LOD.nearM;
  group.userData.phoneLimitM = 800;

  const atlas = await loadTreeAtlas();
  const sway = enableSway(
    new THREE.MeshStandardMaterial({
      map: atlas,
      alphaTest: 0.35,
      roughness: 0.82,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    0.035,
  );
  sway.material.onBeforeCompile = ((previous) => (shader, renderer) => {
    previous?.(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float _foliage;\nvarying float vFoliage;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFoliage = _foliage;");
    const fixedNormal = THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", "normal *= 1.0;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFoliage;")
      .replace("#include <normal_fragment_begin>", fixedNormal)
      .replace("normal *= faceDirection;", "normal *= 1.0;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
if (vFoliage < 0.5) diffuseColor.rgb /= max(vColor.rgb, vec3(0.001));
#endif`,
      );
  })(sway.material.onBeforeCompile);
  sway.material.customProgramCacheKey = () => "tree-atlas-a";
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: atlas,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });

  const planted: PlantedTree[] = trees.map((tree, index) => {
    const fit = treeFitScale(tree.kind);
    return {
      id: `t${index}`,
      x: tree.x,
      y: tree.y,
      z: tree.z,
      scale: tree.scale * fit,
      scaleY: tree.scale * fit,
      yaw: tree.yaw,
      kind: tree.kind,
      color: new THREE.Color(0xffffff).lerp(new THREE.Color(LEAF_COLORS[tree.tint] ?? LEAF_COLORS[0]!), 0.28),
      lod: "fern",
    };
  });

  const capacity = Math.max(1, planted.length + 1600);
  const kinds: TreeKind[] = ["leaf", "pine", "bush"];
  const lodMeshes = new Map<string, THREE.InstancedMesh>();
  const makeMesh = (kind: TreeKind, lod: LodName) => {
    const geometry = treeModelGeometry(kind, lod);
    const crown = treeCrownGeometry(kind, lod);
    const trunk = treeTrunkGeometry(kind, lod);
    crown.computeBoundingBox();
    trunk.computeBoundingBox();
    const mesh = new THREE.InstancedMesh(geometry, sway.material, capacity);
    mesh.name = "tree";
    mesh.userData.lod = lod;
    mesh.userData.crownMinY = crown.boundingBox?.min.y ?? 0;
    mesh.userData.trunkMaxY = trunk.boundingBox?.max.y ?? 0;
    mesh.customDepthMaterial = depth;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.castShadow = lod === "nah";
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    crown.dispose();
    trunk.dispose();
    group.add(mesh);
    return mesh;
  };
  for (const kind of kinds) {
    for (const lod of ["nah", "fern"] as const) lodMeshes.set(`${kind}:${lod}`, makeMesh(kind, lod));
  }

  const prepared = new Map<string, { matrix: THREE.Matrix4; color: THREE.Color; tree: PlantedTree }>();
  const prepare = () => {
    prepared.clear();
    const dummy = new THREE.Object3D();
    for (const tree of planted) {
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.set(0, tree.yaw, 0);
      dummy.scale.set(tree.scale, tree.scaleY, tree.scale);
      dummy.updateMatrix();
      prepared.set(tree.id, { matrix: dummy.matrix.clone(), color: tree.color, tree });
    }
  };
  prepare();

  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let lastPhone = false;
  group.userData.rebuildCount = 0;
  const rebuild = (cameraX: number, cameraZ: number, phone: boolean) => {
    if (Number.isFinite(lastX) && !treeRebuildNeeded(lastX, lastZ, cameraX, cameraZ) && phone === lastPhone) return;
    lastX = cameraX;
    lastZ = cameraZ;
    lastPhone = phone;
    group.userData.rebuildCount = (group.userData.rebuildCount as number) + 1;
    for (const tree of planted) {
      const distance = Math.hypot(tree.x - cameraX, tree.z - cameraZ);
      tree.lod = phone && distance > 800 ? tree.lod : lodLevel(distance, tree.lod);
    }
    for (const kind of kinds) {
      for (const lod of ["nah", "fern"] as const) {
        const mesh = lodMeshes.get(`${kind}:${lod}`)!;
        const visible = planted.filter((tree) => tree.kind === kind && !(phone && Math.hypot(tree.x - cameraX, tree.z - cameraZ) > 800));
        const packed = packTreeInstances(
          visible.map((tree) => ({ id: tree.id, color: [tree.color.r, tree.color.g, tree.color.b], lod: tree.lod, tree })),
          lod,
        );
        packed.forEach((item, index) => {
          const ready = prepared.get(item.id)!;
          mesh.setMatrixAt(index, ready.matrix);
          mesh.setColorAt(index, ready.color);
        });
        mesh.count = packed.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  };
  rebuild(0, 0, false);

  return {
    group,
    addGardenTrees(gardenTrees) {
      gardenTrees.forEach((tree, index) => {
        planted.push({
          id: `g${index}`,
          x: tree.x,
          y: tree.y,
          z: tree.z,
          scale: gardenTreeScales(tree.s).xz,
          scaleY: gardenTreeScales(tree.s).y,
          yaw: tree.x * 0.2,
          kind: "leaf",
          color: new THREE.Color(0xffffff).lerp(new THREE.Color(LEAF_COLORS[index % LEAF_COLORS.length]!), 0.28),
          lod: "fern",
        });
      });
      group.userData.treeTotal = planted.length;
      prepare();
      lastX = Number.NaN;
      rebuild(0, 0, false);
    },
    update(time: number, view?: { x: number; z: number; phone: boolean }) {
      sway.uniforms.uTime.value = time;
      if (view) rebuild(view.x, view.z, view.phone);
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
