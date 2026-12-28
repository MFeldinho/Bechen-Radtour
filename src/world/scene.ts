import * as THREE from "three";
import { fetchBuffer, fetchJson } from "../game/assets";
import { applyChurchHill } from "../game/churchHill";
import { decodeDgm1, sampleDgm1, type Dgm1Grid, type Dgm1Meta } from "../game/dgm1";
import { loadWorldData, type WorldData } from "../game/worldData";
import { createAreas } from "./areas";
import { loadLod2Buildings } from "./buildings";
import { createLandmarks } from "./landmarks";
import { createCheckpoints, createRamps, type CheckpointView } from "./props";
import { createRoads } from "./roads";
import { createSky, type SkyRig } from "./sky";
import { createTerrain } from "./terrain";
import { loadWorldTextures } from "./textures";
import { createTraffic, type TrafficRig } from "./traffic";
import { createVegetation, type VegetationRig } from "./vegetation";
import { createVillageLife } from "./village";

export interface GameWorld {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  sample: (x: number, z: number) => number;
  checkpoints: CheckpointView;
  sky: SkyRig;
  vegetation: VegetationRig;
  traffic: TrafficRig;
  data: WorldData;
}

function mobileLike(): boolean {
  return window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 768;
}

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobileLike() ? 1.5 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    fetchJson<{ buildings: { center: [number, number]; topElevationM: number }[] }>("bechen-lod2-meta.json").catch(() => ({
      buildings: [],
    })),
  ]);
  const hill = applyChurchHill((x, z) => sampleDgm1(dgm, x, z), data.roads);
  const scene = new THREE.Scene();
  const renderer = createRenderer(container);
  const camera = new THREE.PerspectiveCamera(62, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 5000);
  const terrain = createTerrain(dgm, textures, data.areas, hill.sample);
  scene.add(terrain.mesh);
  scene.add(createAreas(data.areas, terrain.sample));
  scene.add(createRoads(data.roads, terrain.sample, textures));
  const buildings = await loadLod2Buildings(hill.liftAt);
  scene.add(buildings);
  const vegetation = createVegetation(data.areas, data.roads, data.buildings, terrain.sample);
  scene.add(vegetation.group);
  const leafCount = vegetation.group.children.reduce(
    (sum, child) => sum + (child instanceof THREE.InstancedMesh ? child.count : 0),
    0,
  );
  container.dataset.treeCount = String(leafCount);
  container.dataset.treeTotal = String(vegetation.group.userData.treeTotal ?? 0);
  scene.add(createVillageLife(data.roads, terrain.sample, lod2Meta.buildings));
  scene.add(createLandmarks(terrain.sample));
  const traffic = createTraffic(data.roads, terrain.sample);
  scene.add(traffic.group);
  scene.add(createRamps(terrain.sample));
  const checkpoints = createCheckpoints(terrain.sample);
  scene.add(checkpoints.group);
  const sky = createSky(scene, renderer, textures);

  const onResize = () => {
    const width = container.clientWidth;
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", onResize);

  return { scene, renderer, camera, sample: terrain.sample, checkpoints, sky, vegetation, traffic, data };
}
