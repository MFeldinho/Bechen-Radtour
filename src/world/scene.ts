import * as THREE from "three";
import { fetchBuffer, fetchJson } from "../game/assets";
import { decodeDgm1, type Dgm1Meta } from "../game/dgm1";
import { loadWorldData, type WorldData } from "../game/worldData";
import { createAreas } from "./areas";
import { loadLod2Buildings } from "./buildings";
import { createLandmarks } from "./landmarks";
import { createCheckpoints, createRamps, type CheckpointView } from "./props";
import { createRoads } from "./roads";
import { createSky, type SkyRig } from "./sky";
import { createTerrain } from "./terrain";
import { loadWorldTextures } from "./textures";
import { createStreetFurniture, createVegetation, type VegetationRig } from "./vegetation";

export interface GameWorld {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  sample: (x: number, z: number) => number;
  checkpoints: CheckpointView;
  sky: SkyRig;
  vegetation: VegetationRig;
  data: WorldData;
}

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  renderer.domElement.dataset.testid = "game-canvas";
  return renderer;
}

export async function buildWorld(container: HTMLElement): Promise<GameWorld> {
  const [data, textures, dgmMeta, dgmBin] = await Promise.all([
    loadWorldData(),
    loadWorldTextures(),
    fetchJson<Dgm1Meta>("bechen-dgm1-grid.json"),
    fetchBuffer("bechen-dgm1-grid.bin"),
  ]);
  const dgm = decodeDgm1(dgmMeta, dgmBin);
  const scene = new THREE.Scene();
  const renderer = createRenderer(container);
  const camera = new THREE.PerspectiveCamera(62, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 5000);
  const terrain = createTerrain(dgm, textures, data.areas);
  scene.add(terrain.mesh);
  scene.add(createAreas(data.areas, terrain.sample));
  scene.add(createRoads(data.roads, terrain.sample, textures));
  const buildings = await loadLod2Buildings(textures);
  scene.add(buildings);
  const vegetation = createVegetation(data.areas, data.roads, data.buildings, terrain.sample, textures);
  scene.add(vegetation.group);
  const leafCount = vegetation.group.children.reduce(
    (sum, child) => sum + (child instanceof THREE.InstancedMesh ? child.count : 0),
    0,
  );
  container.dataset.treeCount = String(leafCount);
  container.dataset.treeTotal = String(vegetation.group.userData.treeTotal ?? 0);
  scene.add(createStreetFurniture(data.roads, terrain.sample));
  scene.add(createLandmarks(terrain.sample, textures));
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

  return { scene, renderer, camera, sample: terrain.sample, checkpoints, sky, vegetation, data };
}
