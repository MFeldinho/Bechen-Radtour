import * as THREE from "three";
import type { WorldData } from "../game/worldData";
import { createAreas } from "./areas";
import { createBuildings } from "./buildings";
import { createLandmarks } from "./landmarks";
import { createCheckpoints, createRamps, type CheckpointView } from "./props";
import { createRoads } from "./roads";
import { createSky, type SkyRig } from "./sky";
import { createTerrain } from "./terrain";
import { createWorldTextures } from "./textures";
import { createStreetFurniture, createVegetation } from "./vegetation";

export interface GameWorld {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  sample: (x: number, z: number) => number;
  checkpoints: CheckpointView;
  sky: SkyRig;
  data: WorldData;
}

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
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

export function buildWorld(container: HTMLElement, data: WorldData): GameWorld {
  const scene = new THREE.Scene();
  const renderer = createRenderer(container);
  const camera = new THREE.PerspectiveCamera(62, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 4000);
  const textures = createWorldTextures();
  const terrain = createTerrain(data.elevation, textures, data.areas);
  scene.add(terrain.mesh);
  scene.add(createAreas(data.areas, terrain.sample, textures));
  scene.add(createRoads(data.roads, terrain.sample, textures));
  scene.add(createBuildings(data.buildings, terrain.sample, textures));
  scene.add(createVegetation(data.areas, data.roads, data.buildings, terrain.sample));
  scene.add(createStreetFurniture(data.roads, terrain.sample));
  scene.add(createLandmarks(terrain.sample, textures));
  scene.add(createRamps(terrain.sample));
  const checkpoints = createCheckpoints(terrain.sample);
  scene.add(checkpoints.group);
  const sky = createSky(scene, terrain.sample);

  const onResize = () => {
    const width = container.clientWidth;
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", onResize);

  return { scene, renderer, camera, sample: terrain.sample, checkpoints, sky, data };
}
