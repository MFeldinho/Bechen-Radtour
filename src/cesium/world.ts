import * as Cesium from "cesium";
import { I3S_LAYER_URL, I3S_SCENE_SERVER } from "../game/constants";
import { CHECKPOINTS } from "../game/checkpoints";
import { POIS } from "../game/pois";

export interface WorldStatus {
  meshReady: boolean;
  meshError: string | null;
}

function createOsmProvider(): Cesium.UrlTemplateImageryProvider {
  return new Cesium.UrlTemplateImageryProvider({
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    credit: "© OpenStreetMap-Mitwirkende",
    maximumLevel: 19,
  });
}

async function probeDop(): Promise<boolean> {
  const url =
    "https://www.wms.nrw.de/geobasis/wms_nw_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap" +
    "&LAYERS=nw_dop_rgb&STYLES=&CRS=EPSG:4326&BBOX=51.03,7.20,51.05,7.22" +
    "&WIDTH=64&HEIGHT=64&FORMAT=image/jpeg";
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal, mode: "cors" });
    const type = response.headers.get("content-type") ?? "";
    return response.ok && type.startsWith("image/");
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function createViewer(container: HTMLElement): Cesium.Viewer {
  Cesium.Ion.defaultAccessToken = "";

  const viewer = new Cesium.Viewer(container, {
    animation: false,
    timeline: false,
    geocoder: false,
    baseLayerPicker: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    baseLayer: new Cesium.ImageryLayer(createOsmProvider()),
    terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    skyBox: false,
    contextOptions: {
      webgl: { alpha: false },
    },
  });

  viewer.scene.globe.enableLighting = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;
  viewer.scene.fog.enabled = false;
  if (viewer.scene.skyAtmosphere) {
    viewer.scene.skyAtmosphere.show = true;
  }
  viewer.clock.currentTime = Cesium.JulianDate.fromIso8601("2026-06-21T11:00:00Z");
  viewer.clock.shouldAnimate = false;
  viewer.scene.screenSpaceCameraController.enableInputs = false;
  if (viewer.cesiumWidget.creditContainer instanceof HTMLElement) {
    viewer.cesiumWidget.creditContainer.style.display = "none";
  }

  return viewer;
}

export async function enableDopImagery(viewer: Cesium.Viewer): Promise<boolean> {
  const dopOk = await probeDop();
  if (!dopOk) {
    return false;
  }
  viewer.imageryLayers.addImageryProvider(
    new Cesium.WebMapServiceImageryProvider({
      url: "https://www.wms.nrw.de/geobasis/wms_nw_dop",
      layers: "nw_dop_rgb",
      parameters: {
        transparent: true,
        format: "image/jpeg",
      },
      credit: "Geobasis NRW DOP",
      enablePickFeatures: false,
    }),
  );
  return true;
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

export async function loadBechenMesh(viewer: Cesium.Viewer): Promise<WorldStatus> {
  try {
    const i3s = await withTimeout(
      Cesium.I3SDataProvider.fromUrl(I3S_SCENE_SERVER, {
        cesium3dTilesetOptions: {
          maximumScreenSpaceError: 8,
          skipLevelOfDetail: false,
        },
      }),
      20000,
      "SceneServer",
    );
    viewer.scene.primitives.add(i3s);
    return { meshReady: true, meshError: null };
  } catch (error) {
    try {
      const i3s = await withTimeout(
        Cesium.I3SDataProvider.fromUrl(I3S_LAYER_URL, {}),
        20000,
        "Layer 0",
      );
      viewer.scene.primitives.add(i3s);
      return { meshReady: true, meshError: null };
    } catch (inner) {
      const message = inner instanceof Error ? inner.message : String(inner);
      const first = error instanceof Error ? error.message : String(error);
      return {
        meshReady: false,
        meshError: `3D-Mesh konnte nicht geladen werden (${first}; ${message}). OSM-Untergrund bleibt aktiv.`,
      };
    }
  }
}

export function addPoiEntities(viewer: Cesium.Viewer): Cesium.Entity[] {
  return POIS.map((poi) =>
    viewer.entities.add({
      id: `poi-${poi.id}`,
      name: poi.name,
      position: Cesium.Cartesian3.fromDegrees(poi.lon, poi.lat, 210),
      label: {
        text: poi.name,
        font: "14px Segoe UI, sans-serif",
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -18),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString("#123524").withAlpha(0.72),
      },
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString("#f4d35e"),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    }),
  );
}

export function addCheckpointEntities(viewer: Cesium.Viewer): Cesium.Entity[] {
  return CHECKPOINTS.map((checkpoint) =>
    viewer.entities.add({
      id: checkpoint.id,
      name: checkpoint.name,
      position: Cesium.Cartesian3.fromDegrees(
        checkpoint.lon,
        checkpoint.lat,
        180 + checkpoint.heightOffsetM,
      ),
      ellipse: {
        semiMajorAxis: checkpoint.radiusM,
        semiMinorAxis: checkpoint.radiusM,
        height: 180 + checkpoint.heightOffsetM,
        material: Cesium.Color.fromCssColorString(checkpoint.aerial ? "#7bdff2" : "#80ed99").withAlpha(0.35),
        outline: true,
        outlineColor: Cesium.Color.WHITE,
      },
    }),
  );
}

export function setPoiVisibility(entities: Cesium.Entity[], visible: boolean): void {
  for (const entity of entities) {
    entity.show = visible;
  }
}

export function markCheckpointCollected(entities: Cesium.Entity[], id: string): void {
  const entity = entities.find((item) => item.id === id);
  if (entity) {
    entity.show = false;
  }
}

export async function sampleGroundHeight(
  viewer: Cesium.Viewer,
  lon: number,
  lat: number,
  exclude: Cesium.Entity[],
): Promise<number | undefined> {
  const carto = Cesium.Cartographic.fromDegrees(lon, lat);
  try {
    const height = viewer.scene.sampleHeight(carto, exclude);
    if (typeof height === "number" && Number.isFinite(height) && height > 20) {
      return height;
    }
  } catch {
    // Mesh tiles may still be loading.
  }
  try {
    const clamped = await viewer.scene.clampToHeightMostDetailed(
      [Cesium.Cartesian3.fromDegrees(lon, lat, 400)],
      exclude,
    );
    const first = clamped[0];
    if (first) {
      const height = Cesium.Cartographic.fromCartesian(first).height;
      // Cesium gibt bei Fehlschlag die unveränderte Anfragehöhe (~400 m) zurück.
      if (Number.isFinite(height) && height > 20 && Math.abs(height - 400) > 2) {
        return height;
      }
    }
  } catch {
    // Keep fallback.
  }
  return undefined;
}
