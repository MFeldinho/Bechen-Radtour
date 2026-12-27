import Map from "@arcgis/core/Map.js";
import Ground from "@arcgis/core/Ground.js";
import SceneView from "@arcgis/core/views/SceneView.js";
import Camera from "@arcgis/core/Camera.js";
import IntegratedMeshLayer from "@arcgis/core/layers/IntegratedMeshLayer.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import WMSLayer from "@arcgis/core/layers/WMSLayer.js";
import Extent from "@arcgis/core/geometry/Extent.js";
import Point from "@arcgis/core/geometry/Point.js";
import Mesh from "@arcgis/core/geometry/Mesh.js";
import Graphic from "@arcgis/core/Graphic.js";
import MeshSymbol3D from "@arcgis/core/symbols/MeshSymbol3D.js";
import FillSymbol3DLayer from "@arcgis/core/symbols/FillSymbol3DLayer.js";
import {
  BECHEN_CLIP_CENTER,
  BECHEN_CLIP_HALF_M,
  FALLBACK_GROUND_M,
  I3S_SCENE_SERVER,
  SCENE_WKID,
  START_HEADING_DEG,
  START_LAT,
  START_LON,
  WMS_DOP_LAYER,
  WMS_DOP_URL,
} from "../game/constants";
import { lonLatToUtm32 } from "../geo/utm32";


export const SR = { wkid: SCENE_WKID };

export interface WorldHandles {
  view: SceneView;
  map: Map;
  meshLayer: IntegratedMeshLayer;
  graphicsLayer: GraphicsLayer;
  fallbackLayer: GraphicsLayer;
}

export interface MeshStatus {
  meshReady: boolean;
  meshError: string | null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`${label} Zeitüberschreitung`)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function disableSceneNavigation(view: SceneView): void {
  const stop = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
  };
  view.on("drag", stop);
  view.on("mouse-wheel", stop);
  view.on("key-down", stop);
  view.on("double-click", stop);
  view.on("hold", stop);
  view.popupEnabled = false;
  view.ui.components = [];
}

function createFallbackRoad(): Graphic {
  const start = lonLatToUtm32(START_LON, START_LAT);
  const headingRad = (START_HEADING_DEG * Math.PI) / 180;
  const length = 420;
  const width = 7;
  const dx = Math.sin(headingRad);
  const dy = Math.cos(headingRad);
  const px = Math.cos(headingRad) * (width / 2);
  const py = -Math.sin(headingRad) * (width / 2);
  const z = FALLBACK_GROUND_M + 0.04;
  const x0 = start.easting - dx * 40;
  const y0 = start.northing - dy * 40;
  const x1 = start.easting + dx * length;
  const y1 = start.northing + dy * length;
  const mesh = new Mesh({
    spatialReference: SR,
    vertexSpace: { type: "georeferenced" },
    vertexAttributes: {
      position: new Float64Array([
        x0 - px, y0 - py, z,
        x0 + px, y0 + py, z,
        x1 + px, y1 + py, z,
        x0 - px, y0 - py, z,
        x1 + px, y1 + py, z,
        x1 - px, y1 - py, z,
      ]),
    },
    components: [
      {
        faces: new Uint32Array([0, 1, 2, 3, 4, 5]),
        material: { color: [72, 74, 78, 1] },
      },
    ],
  });
  return new Graphic({
    geometry: mesh,
    symbol: new MeshSymbol3D({
      symbolLayers: [new FillSymbol3DLayer({ material: { color: [72, 74, 78, 1] } })],
    }),
  });
}

function createFallbackGround(): Graphic {
  const xmin = BECHEN_CLIP_CENTER.easting - BECHEN_CLIP_HALF_M;
  const xmax = BECHEN_CLIP_CENTER.easting + BECHEN_CLIP_HALF_M;
  const ymin = BECHEN_CLIP_CENTER.northing - BECHEN_CLIP_HALF_M;
  const ymax = BECHEN_CLIP_CENTER.northing + BECHEN_CLIP_HALF_M;
  const z = FALLBACK_GROUND_M;
  const mesh = new Mesh({
    spatialReference: SR,
    vertexSpace: { type: "georeferenced" },
    vertexAttributes: {
      position: new Float64Array([xmin, ymin, z, xmax, ymin, z, xmax, ymax, z, xmin, ymin, z, xmax, ymax, z, xmin, ymax, z]),
    },
    components: [
      {
        faces: new Uint32Array([0, 1, 2, 3, 4, 5]),
        material: { color: [86, 132, 74, 1] },
      },
    ],
  });
  return new Graphic({
    geometry: mesh,
    symbol: new MeshSymbol3D({
      symbolLayers: [new FillSymbol3DLayer({ material: { color: [86, 132, 74, 1] } })],
    }),
  });
}

export function createWorld(container: HTMLDivElement): WorldHandles {
  const ground = new Ground({ layers: [] });
  ground.surfaceColor = "#6f9a62";
  ground.opacity = 1;

  const meshLayer = new IntegratedMeshLayer({
    url: I3S_SCENE_SERVER,
    title: "Geobasis NRW 3D-Mesh",
  });

  const graphicsLayer = new GraphicsLayer({
    elevationInfo: { mode: "absolute-height" },
    title: "Spielobjekte",
  });
  const fallbackLayer = new GraphicsLayer({
    elevationInfo: { mode: "absolute-height" },
    title: "Fallback-Boden",
  });
  fallbackLayer.add(createFallbackGround());
  fallbackLayer.add(createFallbackRoad());

  const map = new Map({
    basemap: null,
    ground,
    layers: [fallbackLayer, graphicsLayer],
  });

  const start = lonLatToUtm32(START_LON, START_LAT);
  const headingRad = (START_HEADING_DEG * Math.PI) / 180;
  const view = new SceneView({
    container,
    map,
    viewingMode: "local",
    spatialReference: SR,
    qualityProfile: window.innerWidth < 768 ? "low" : "medium",
    alphaCompositingEnabled: false,
    camera: new Camera({
      position: new Point({
        x: start.easting - Math.sin(headingRad) * 7.2,
        y: start.northing - Math.cos(headingRad) * 7.2,
        z: FALLBACK_GROUND_M + 4.5,
        spatialReference: SR,
      }),
      heading: START_HEADING_DEG,
      tilt: 81,
      fov: 55,
    }),
    environment: {
      atmosphereEnabled: true,
      lighting: {
        type: "sun",
        date: new Date("2026-06-21T11:00:00+02:00"),
        directShadowsEnabled: false,
      },
    },
  });

  view.clippingArea = new Extent({
    xmin: BECHEN_CLIP_CENTER.easting - BECHEN_CLIP_HALF_M,
    ymin: BECHEN_CLIP_CENTER.northing - BECHEN_CLIP_HALF_M,
    xmax: BECHEN_CLIP_CENTER.easting + BECHEN_CLIP_HALF_M,
    ymax: BECHEN_CLIP_CENTER.northing + BECHEN_CLIP_HALF_M,
    spatialReference: SR,
  });

  disableSceneNavigation(view);
  return { view, map, meshLayer, graphicsLayer, fallbackLayer };
}

async function probeUrl(url: string, ms: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal, mode: "cors" });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadOptionalDop(map: Map): Promise<boolean> {
  const reachable = await probeUrl(`${WMS_DOP_URL}?SERVICE=WMS&REQUEST=GetCapabilities`, 6000);
  if (!reachable) {
    return false;
  }
  const layer = new WMSLayer({
    url: WMS_DOP_URL,
    sublayers: [{ name: WMS_DOP_LAYER }],
    title: "NRW-Luftbilder",
  });
  try {
    await withTimeout(layer.load(), 8000, "WMS");
    map.add(layer, 0);
    return true;
  } catch {
    layer.destroy();
    return false;
  }
}

export async function loadBechenMesh(world: WorldHandles): Promise<MeshStatus> {
  const reachable = await probeUrl(`${I3S_SCENE_SERVER}?f=json`, 8000);
  if (!reachable) {
    world.fallbackLayer.visible = true;
    return {
      meshReady: false,
      meshError: "NRW-3D-Mesh nicht erreichbar. Fallback-Boden, Fahrrad und Checkpoints bleiben spielbar.",
    };
  }
  try {
    world.map.add(world.meshLayer, 1);
    await withTimeout(world.meshLayer.load(), 18000, "NRW-3D-Mesh");
    world.fallbackLayer.visible = false;
    return { meshReady: true, meshError: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    world.meshLayer.visible = false;
    world.fallbackLayer.visible = true;
    return {
      meshReady: false,
      meshError: `NRW-3D-Mesh nicht geladen (${message}). Fallback-Boden, Fahrrad und Checkpoints bleiben spielbar.`,
    };
  }
}

export async function sampleGroundHeight(
  world: WorldHandles,
  easting: number,
  northing: number,
  meshReady: boolean,
): Promise<number | undefined> {
  const point = new Point({
    x: easting,
    y: northing,
    z: FALLBACK_GROUND_M,
    spatialReference: SR,
  });

  if (meshReady) {
    try {
      const result = await world.meshLayer.queryElevation(world.view, point);
      const z = result.geometry?.z;
      if (typeof z === "number" && Number.isFinite(z) && z > 80 && z < 500) {
        return z;
      }
    } catch {
      // Mesh tiles may still be loading.
    }
  }

  return undefined;
}
