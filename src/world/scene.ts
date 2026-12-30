import * as THREE from "three";
import { fetchBuffer, fetchJson } from "../game/assets";
import { applyChurchHill } from "../game/churchHill";
import { decodeDgm1, sampleDgm1, type Dgm1Grid, type Dgm1Meta } from "../game/dgm1";
import { loadWorldData, type WorldData } from "../game/worldData";
import { createAreas } from "./areas";
import { loadLod2Buildings } from "./buildings";
import { createLandmarks } from "./landmarks";
import { createCheckpoints, createRamps, type CheckpointView } from "./props";
import { createRoads, liftZebraAboveAsphalt } from "./roads";
import { createSky, type SkyRig } from "./sky";
import { createTerrain } from "./terrain";
import { loadWorldTextures } from "./textures";
import { parkedSurfaceSampler } from "./parkedSurface";
import { buildBuildingIndex, insideBuilding } from "./spatial";
import { createSurfaceSampler } from "./surface";
import { createTraffic, type TrafficRig } from "./traffic";
import { createVegetation, type VegetationRig } from "./vegetation";
import { createVillageLife } from "./village";
import { batchStaticRoot } from "./batch";
import { clearBenchSpots } from "./bench";

export interface GameWorld {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  sample: (x: number, z: number) => number;
  terrainSample: (x: number, z: number) => number;
  checkpoints: CheckpointView;
  sky: SkyRig;
  vegetation: VegetationRig;
  traffic: TrafficRig;
  data: WorldData;
  lod2: { center: [number, number]; topElevationM: number; measuredHeight?: number; osmIndices?: number[] }[];
  liftAt: (x: number, z: number) => number;
}

function mobileLike(): boolean {
  return window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 768;
}

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: new URLSearchParams(window.location.search).get("qa") === "1",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobileLike() ? 1.5 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  container.appendChild(renderer.domElement);
  renderer.domElement.dataset.testid = "game-canvas";
  return renderer;
}

async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).arrayBuffer();
}

async function loadTerrainGrid(): Promise<Dgm1Grid> {
  try {
    const [meta, packed] = await Promise.all([
      fetchJson<Dgm1Meta>("bechen-dgm1-grid-513.json"),
      fetchBuffer("bechen-dgm1-grid-513.bin.gz"),
    ]);
    return decodeDgm1(meta, await gunzip(packed));
  } catch {
    const [meta, bin] = await Promise.all([
      fetchJson<Dgm1Meta>("bechen-dgm1-grid.json"),
      fetchBuffer("bechen-dgm1-grid.bin"),
    ]);
    return decodeDgm1(meta, bin);
  }
}

export async function buildWorld(container: HTMLElement): Promise<GameWorld> {
  const [data, textures, dgm, lod2Meta] = await Promise.all([
    loadWorldData(),
    loadWorldTextures(),
    loadTerrainGrid(),
    fetchJson<{
      buildings: { center: [number, number]; topElevationM: number; measuredHeight?: number; osmIndices?: number[] }[];
    }>("bechen-lod2-meta.json").catch(() => ({
      buildings: [],
    })),
  ]);
  const hill = applyChurchHill((x, z) => sampleDgm1(dgm, x, z), data.roads);
  const scene = new THREE.Scene();
  const renderer = createRenderer(container);
  const camera = new THREE.PerspectiveCamera(62, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 5000);
  const terrain = createTerrain(dgm, textures, data.areas, hill.sample);
  const surface = createSurfaceSampler(data.roads, terrain.sample);
  terrain.mesh.name = "terrain";
  scene.add(terrain.mesh);
  const areas = createAreas(data.areas, terrain.sample);
  areas.name = "areas";
  scene.add(areas);
  const roads = createRoads(data.roads, terrain.sample, textures);
  roads.name = "roads";
  scene.add(roads);
  const buildings = await loadLod2Buildings(hill.liftAt);
  scene.add(buildings);
  clearBenchSpots();
  const vegetation = await createVegetation(data.areas, data.roads, data.buildings, terrain.sample);
  vegetation.group.name = "vegetation";
  scene.add(vegetation.group);
  const leafCount = vegetation.group.children.reduce(
    (sum, child) => sum + (child instanceof THREE.InstancedMesh && child.name === "tree" ? child.count : 0),
    0,
  );
  container.dataset.treeCount = String(leafCount);
  container.dataset.treeTotal = String(vegetation.group.userData.treeTotal ?? 0);
  const village = createVillageLife(data.roads, terrain.sample, lod2Meta.buildings, surface);
  village.name = "village";
  scene.add(village);
  vegetation.addGardenTrees((village.userData.coreTrees as { x: number; y: number; z: number; s: number }[] | undefined) ?? []);
  container.dataset.treeCount = String(
    vegetation.group.children.reduce(
      (sum, child) => sum + (child instanceof THREE.InstancedMesh && child.name === "tree" ? child.count : 0),
      0,
    ),
  );
  const zebra = village.getObjectByName("zebra");
  if (zebra instanceof THREE.Mesh) liftZebraAboveAsphalt(zebra, roads);
  const landmarks = createLandmarks(terrain.sample, surface);
  landmarks.name = "landmarks";
  scene.add(landmarks);
  const furniture = [
    ...((village.userData.posts as { x: number; z: number }[] | undefined) ?? []),
    ...(((village.userData.litterBins as { x: number; z: number }[] | undefined) ?? []).map((bin) => ({ x: bin.x, z: bin.z }))),
  ];
  const houses = buildBuildingIndex(data.buildings);
  const trees = (vegetation.group.userData.trees as { x: number; z: number; scale: number; kind?: "leaf" | "pine" | "bush" }[] | undefined) ?? [];
  const hedges = [
    ...(((village.userData.hedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
    ...(((village.userData.coreHedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
  ];
  const spotFree = (x: number, z: number) => {
    if (insideBuilding(x, z, houses.index, houses.buildings)) return false;
    for (const id of houses.index.query(x, z, 8)) {
      const building = houses.buildings[id];
      if (!building) continue;
      const pts = building.pts;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
        if (Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) < 0.35) return false;
      }
    }
    for (const tree of trees) {
      const radius = (tree.kind === "bush" ? 0.28 : tree.kind === "pine" ? 0.2 : 0.22) * tree.scale;
      if (Math.hypot(tree.x - x, tree.z - z) < radius + 0.35) return false;
    }
    for (const hedge of hedges) {
      const c = Math.cos(hedge.yaw);
      const s = Math.sin(hedge.yaw);
      const lx = (x - hedge.x) * c - (z - hedge.z) * s;
      const lz = (x - hedge.x) * s + (z - hedge.z) * c;
      if (Math.abs(lx) <= hedge.width * 0.5 + 0.2 && Math.abs(lz) <= hedge.length * 0.5 + 0.2) return false;
    }
    return true;
  };
  const traffic = await createTraffic(data.roads, surface, furniture, {
    parkedSample: parkedSurfaceSampler(data.roads, terrain.sample, surface),
    spotFree,
  });
  traffic.group.name = "traffic";
  scene.add(traffic.group);
  const ramps = createRamps(terrain.sample);
  ramps.name = "ramps";
  scene.add(ramps);
  const checkpoints = createCheckpoints(surface);
  checkpoints.group.name = "checkpoints";
  scene.add(checkpoints.group);
  const sky = createSky(scene, renderer, textures);
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh) && !(node instanceof THREE.InstancedMesh)) return;
    if (!node.castShadow) return;
    let root: THREE.Object3D = node;
    while (root.parent && root.parent !== scene) root = root.parent;
    const keep =
      root.name === "bike" ||
      root.name === "traffic" ||
      root.name === "lod2" ||
      (root.name === "vegetation" && node instanceof THREE.InstancedMesh);
    if (!keep) node.castShadow = false;
  });
  batchStaticRoot(village);
  batchStaticRoot(landmarks);
  batchStaticRoot(ramps);

  const onResize = () => {
    const width = container.clientWidth;
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", onResize);

  return {
    scene,
    renderer,
    camera,
    sample: surface,
    terrainSample: terrain.sample,
    checkpoints,
    sky,
    vegetation,
    traffic,
    data,
    lod2: lod2Meta.buildings,
    liftAt: hill.liftAt,
  };
}
